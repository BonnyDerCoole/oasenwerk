// Spielzustand: Erzeugung, abgeleitete Daten, Bewohner-Zuordnung, Speicherformat

import {
  GRID_W, GRID_H, SAVE_VERSION, BASE_GOODS_CAP, BASE_WATER_CAP, DAY_START_MIN,
  MINUTES_PER_DAY, SEASON_DAYS, RESOURCES, RESIDENT_NAMES, clamp, tileIndex, chebyshev,
} from './constants.js';
import { generateWorld } from './map.js';
import { BUILDINGS } from './buildings.js';
import { rand } from './rng.js';
import { pushFeed } from './feed.js';
import { rollWeatherPlan, initMarket, caravanInterval } from './economy.js';

export const PERSIST_KEYS = [
  'version', 'seed', 'mapName', 'map', 'rngState', 'nextId', 'time', 'weather', 'market',
  'economy', 'res', 'buildings', 'residents', 'caravan', 'population', 'happiness',
  'happinessParts', 'techs', 'goals', 'achievements', 'undoStack', 'tutorial', 'stats',
  'rates', 'flow', 'lastMods', 'objectives', 'settingsSnapshot',
];

export function makeBuilding(state, type, x, y, opts = {}) {
  const def = BUILDINGS[type];
  const complete = !!opts.complete;
  return {
    id: state.nextId++,
    type,
    x,
    y,
    w: def.size[0],
    h: def.size[1],
    complete,
    built: complete ? 1 : 0,
    starter: !!opts.starter,
    health: def.mode === 'plant' ? 100 : undefined,
    wateredNow: complete ? !!def.mode && def.mode === 'plant' : false,
    workers: [],
    staff: 0,
    efficiency: def.jobs > 0 ? 0 : 1,
    runtime: {
      status: complete ? 'Bereit' : 'Baustelle',
      tone: complete ? 'info' : 'building',
      working: false,
      out: {},
      inUsed: {},
    },
  };
}

export function recomputeDerived(state) {
  const W = state.map.w;
  const H = state.map.h;
  const occupied = new Map();
  const counts = {};
  const completed = [];
  const canals = [];
  const wells = [];
  const walls = [];
  let goodsCapBonus = 0;
  let waterCapBonus = 0;
  let housingCapacity = 0;
  let jobsTotal = 0;

  for (const b of state.buildings) {
    const def = BUILDINGS[b.type];
    for (let dy = 0; dy < b.h; dy++) {
      for (let dx = 0; dx < b.w; dx++) {
        const x = b.x + dx;
        const y = b.y + dy;
        if (x >= 0 && y >= 0 && x < W && y < H) occupied.set(y * W + x, b.id);
      }
    }
    if (!b.complete) continue;
    completed.push(b);
    counts[b.type] = (counts[b.type] ?? 0) + 1;
    if (b.type === 'wassergraben') canals.push(b);
    if (b.type === 'brunnen') wells.push(b);
    if (def.wall) walls.push(b);
    goodsCapBonus += def.goodsCapBonus ?? 0;
    waterCapBonus += def.waterCapBonus ?? 0;
    housingCapacity += def.housing ?? 0;
    jobsTotal += def.jobs ?? 0;
  }

  // Kanäle: BFS von Brunnen aus, maximal 6 (+3 mit Bewässerungstechnik) Felder
  const maxDist = 6 + (state.techs.includes('bewaesserung') ? 3 : 0);
  const canalByTile = new Map();
  for (const c of canals) canalByTile.set(c.y * W + c.x, c);
  const canalDist = new Map();
  const queue = [];
  for (const c of canals) {
    let adjacentWell = false;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = c.x + dx;
      const ny = c.y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const id = occupied.get(ny * W + nx);
      if (id == null) continue;
      const nb = state.buildings.find((b) => b.id === id);
      if (nb && nb.complete && nb.type === 'brunnen') { adjacentWell = true; break; }
    }
    if (adjacentWell) { canalDist.set(c.id, 1); queue.push(c); }
  }
  const activeCanalIds = [];
  const activeCanalSet = new Set();
  while (queue.length) {
    const c = queue.shift();
    const d = canalDist.get(c.id);
    if (!activeCanalSet.has(c.id)) {
      activeCanalSet.add(c.id);
      activeCanalIds.push(c.id);
    }
    if (d >= maxDist) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = c.x + dx;
      const ny = c.y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const next = canalByTile.get(ny * W + nx);
      if (next && !canalDist.has(next.id)) {
        canalDist.set(next.id, d + 1);
        queue.push(next);
      }
    }
  }
  // Kanäle mit falscher Anbindung als inaktiv markieren
  for (const c of canals) {
    c.runtime.activeCanal = activeCanalSet.has(c.id);
    c.runtime.canalDist = canalDist.get(c.id) ?? null;
  }

  // Bewässerte Felder: 8er-Ring um aktive Kanäle plus Chebyshev-Radius 2 um Brunnen
  const irrigatedSet = new Set();
  const addArea = (cx, cy, r) => {
    for (let y = cy - r; y <= cy + r; y++) {
      for (let x = cx - r; x <= cx + r; x++) {
        if (x >= 0 && y >= 0 && x < W && y < H) irrigatedSet.add(y * W + x);
      }
    }
  };
  for (const c of canals) {
    if (!activeCanalSet.has(c.id)) continue;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const x = c.x + dx;
        const y = c.y + dy;
        if (x >= 0 && y >= 0 && x < W && y < H) irrigatedSet.add(y * W + x);
      }
    }
  }
  for (const w of wells) addArea(w.x, w.y, 2);

  // Wasserturm-Bonus für Brunnen im Umkreis von 4 Feldern
  const towers = completed.filter((b) => b.type === 'wasserturm');
  const wellTowerBoost = new Map();
  for (const w of wells) {
    let boosted = false;
    for (const t of towers) {
      if (chebyshev(w.x, w.y, t.x, t.y) <= 4) { boosted = true; break; }
    }
    wellTowerBoost.set(w.id, boosted);
  }

  // Mauerschutz für Pflanzen und Ställe in den 8 Nachbarfeldern
  const wallProtected = new Set();
  for (const b of completed) {
    const def = BUILDINGS[b.type];
    if (def.mode !== 'plant' && def.mode !== 'farm') continue;
    let prot = false;
    for (let dy = 0; dy < b.h && !prot; dy++) {
      for (let dx = 0; dx < b.w && !prot; dx++) {
        for (const w of walls) {
          if (chebyshev(b.x + dx, b.y + dy, w.x, w.y) <= 1) { prot = true; break; }
        }
      }
    }
    if (prot) wallProtected.add(b.id);
  }

  let oasisValue = 0;
  let decoHappiness = 0;
  let lanternHappiness = 0;
  for (const b of completed) {
    const def = BUILDINGS[b.type];
    oasisValue += def.oasisValue ?? 0;
  }
  state.derived = {
    occupied,
    completed,
    counts,
    canals,
    wells,
    activeCanalIds,
    activeCanalSet,
    canalDist,
    canalByTile,
    maxCanalDist: maxDist,
    irrigatedSet,
    wellTowerBoost,
    wallProtected,
    goodsCap: BASE_GOODS_CAP + goodsCapBonus,
    waterCap: BASE_WATER_CAP + waterCapBonus,
    housingCapacity,
    jobsTotal,
    oasisValue,
  };
  state.dirty = false;
  return state.derived;
}

export function goodsCapFor(state, resource) {
  if (resource === 'water') return state.derived.waterCap;
  const meta = RESOURCES.find((r) => r.id === resource);
  if (meta && meta.cap === null) return Infinity;
  return state.derived.goodsCap;
}

export function capacityFor(state, resource) {
  return goodsCapFor(state, resource);
}

export function isBuildingWatered(state, b) {
  if (!state.derived) return false;
  if (BUILDINGS[b.type]?.mode !== 'plant') return false;
  for (let dy = 0; dy < b.h; dy++) {
    for (let dx = 0; dx < b.w; dx++) {
      if (state.derived.irrigatedSet.has((b.y + dy) * state.map.w + (b.x + dx))) return true;
    }
  }
  return false;
}

// Bewohner auf Wohnungen und Arbeitsplätze verteilen (bestehende Zuordnungen bleiben, wenn möglich)
export function reconcilePopulation(state) {
  const byId = new Map(state.buildings.map((b) => [b.id, b]));
  const completed = state.buildings.filter((b) => b.complete);
  for (const b of state.buildings) {
    b.workers = [];
    b.staff = 0;
    b.efficiency = (BUILDINGS[b.type].jobs ?? 0) > 0 ? 0 : 1;
  }

  // 1. Bestehende Arbeitsplätze behalten
  for (const r of state.residents) {
    r.jobId = r.jobId ?? null;
    if (r.jobId != null) {
      const b = byId.get(r.jobId);
      const jobs = b ? BUILDINGS[b.type].jobs ?? 0 : 0;
      if (b && b.complete && jobs > 0 && b.workers.length < jobs) b.workers.push(r.id);
      else r.jobId = null;
    }
  }
  // 2. Arbeitslose auffüllen
  for (const r of state.residents) {
    if (r.jobId != null) continue;
    for (const b of completed) {
      const jobs = BUILDINGS[b.type].jobs ?? 0;
      if (jobs > 0 && b.workers.length < jobs) {
        b.workers.push(r.id);
        r.jobId = b.id;
        break;
      }
    }
  }
  for (const b of completed) {
    const jobs = BUILDINGS[b.type].jobs ?? 0;
    b.staff = b.workers.length;
    b.efficiency = jobs > 0 ? b.staff / jobs : 1;
  }

  // 3. Wohnungen: bestehende behalten, dann auffüllen
  const occ = new Map();
  for (const r of state.residents) {
    r.homeId = r.homeId ?? null;
    if (r.homeId != null) {
      const b = byId.get(r.homeId);
      const cap = b ? BUILDINGS[b.type].housing ?? 0 : 0;
      if (b && b.complete && cap > 0 && (occ.get(b.id) ?? 0) < cap) occ.set(b.id, (occ.get(b.id) ?? 0) + 1);
      else r.homeId = null;
    }
  }
  for (const r of state.residents) {
    if (r.homeId != null) continue;
    for (const b of completed) {
      const cap = BUILDINGS[b.type].housing ?? 0;
      if (cap > 0 && (occ.get(b.id) ?? 0) < cap) {
        r.homeId = b.id;
        occ.set(b.id, (occ.get(b.id) ?? 0) + 1);
        break;
      }
    }
  }

  if (state.derived) {
    state.derived.housingCapacity = completed.reduce((s, b) => s + (BUILDINGS[b.type].housing ?? 0), 0);
    state.derived.jobsTotal = completed.reduce((s, b) => s + (BUILDINGS[b.type].jobs ?? 0), 0);
  }
}

export function homeOccupancy(state, b) {
  let n = 0;
  for (const r of state.residents) if (r.homeId === b.id) n++;
  return n;
}

export function createResident(state, name, home, opts = {}) {
  const id = state.nextId++;
  const pos = opts.pos ?? { x: home?.x ?? state.map.cx, y: home?.y ?? state.map.cy };
  return {
    id,
    name,
    homeId: home?.id ?? null,
    jobId: null,
    moodOffset: Math.round((rand(state) - 0.5) * 10),
    x: pos.x,
    y: pos.y,
    mode: 'home',
    path: [],
    idx: 0,
    dest: null,
    wait: 0,
    hidden: true,
    step: 0,
    bob: rand(state) * 6,
    colorSeed: Math.floor(rand(state) * 1000),
  };
}

export function nextResidentName(state) {
  const used = new Set(state.residents.map((r) => r.name));
  for (const n of RESIDENT_NAMES) if (!used.has(n)) return n;
  let i = 1;
  while (used.has(`Gast ${i}`)) i++;
  return `Gast ${i}`;
}

export function createNewGame(seedInput) {
  const world = generateWorld(seedInput);
  const state = {
    version: SAVE_VERSION,
    seed: world.seed,
    mapName: world.name,
    map: world.map,
    rngState: world.rngState,
    nextId: 1,
    time: { total: DAY_START_MIN },
    weather: null,
    market: null,
    economy: { taxRate: 10, nextCaravanAt: 0, lastCaravanAt: 0, caravansTraded: 0, taxTotal: 0 },
    res: {
      water: 70, food: 50, clay: 45, wood: 34, pottery: 0, fabric: 0, spices: 0, wool: 0,
      coins: 100, knowledge: 0,
    },
    buildings: [],
    residents: [],
    caravan: null,
    population: { growthProgress: 0, crisisMinutes: 0, declineCooldown: 0 },
    happiness: 70,
    happinessParts: [],
    techs: [],
    goals: { index: 0, completed: [] },
    achievements: [],
    undoStack: [],
    tutorial: { step: 0, done: false, skipped: false },
    stats: {
      builtByPlayer: 0, demolished: 0, trades: 0, caravanUnits: 0, caravansArrived: 0,
      tradeCoins: 0, maxPop: 0, maxCoins: 100, maxHappiness: 70, maxWateredPlants: 0,
      weatherExperienced: [], weatherSurvived: { rain: false, heatwave: false, sandstorm: false },
      milestonesSeen: [], cameraMoved: false, playSeconds: 0, cropsWithered: 0, totalHarvest: 0,
    },
    rates: {},
    flow: null,
    lastMods: null,
    feed: [],
    dirty: true,
    derived: null,
  };
  for (const r of RESOURCES) state.rates[r.id] = 0;

  // Startgebäude
  const plan = world.starterPlan;
  const starter = [];
  const addStarter = (type, pos, extra = {}) => {
    if (!pos) return null;
    const b = makeBuilding(state, type, pos.x, pos.y, { complete: true, starter: true });
    Object.assign(b, extra);
    b.runtime.status = 'Bereit';
    b.runtime.tone = 'good';
    state.buildings.push(b);
    starter.push(b);
    return b;
  };
  const well = addStarter('brunnen', plan.well);
  const home = addStarter('lehmhaus', plan.home);
  const palms = plan.palms.map((p) => addStarter('dattelpalme', p));
  const deco = addStarter('oase_deko', plan.deco);
  for (const p of palms) if (p) { p.wateredNow = true; p.health = 100; }

  // Erste Bewohner
  for (let i = 0; i < 3; i++) {
    const r = createResident(state, RESIDENT_NAMES[i], home, { pos: { x: home?.x ?? plan.cx, y: home?.y ?? plan.cy } });
    state.residents.push(r);
  }
  state.stats.maxPop = state.residents.length;

  rollWeatherPlan(state, 0);
  state.market = initMarket(state);
  state.economy.nextCaravanAt = state.time.total + 150;

  recomputeDerived(state);
  reconcilePopulation(state);
  // Startwerte der Laufzeit
  for (const p of palms) if (p) { p.wateredNow = true; p.runtime.status = 'Gedeiht'; p.runtime.tone = 'good'; }
  return state;
}

// Gespeicherten Zustand wieder mit Laufzeitdaten versehen
export function hydrateState(state) {
  if (!state || typeof state !== 'object') throw new Error('Leerer Spielstand.');
  if (!state.map || !Array.isArray(state.map.tiles) || state.map.tiles.length !== GRID_W * GRID_H) {
    throw new Error('Ungültige Karte im Spielstand.');
  }
  if (!Array.isArray(state.buildings) || !Array.isArray(state.residents)) throw new Error('Gebäude oder Bewohner fehlen.');
  state.version = SAVE_VERSION;
  state.rngState = (state.rngState | 0) || 1;
  state.nextId = state.nextId || 1;
  state.time = state.time || { total: DAY_START_MIN };
  state.res = state.res || {};
  for (const r of RESOURCES) if (typeof state.res[r.id] !== 'number' || !Number.isFinite(state.res[r.id])) state.res[r.id] = 0;
  if (!state.economy) state.economy = { taxRate: 10, nextCaravanAt: state.time.total + 150, lastCaravanAt: 0, caravansTraded: 0, taxTotal: 0 };
  state.economy.taxRate = clamp(Number(state.economy.taxRate) || 0, 0, 25);
  state.population = state.population || { growthProgress: 0, crisisMinutes: 0, declineCooldown: 0 };
  state.stats = Object.assign({
    builtByPlayer: 0, demolished: 0, trades: 0, caravanUnits: 0, caravansArrived: 0, tradeCoins: 0,
    maxPop: 0, maxCoins: 0, maxHappiness: 0, maxWateredPlants: 0, weatherExperienced: [],
    weatherSurvived: { rain: false, heatwave: false, sandstorm: false }, milestonesSeen: [],
    cameraMoved: false, playSeconds: 0, cropsWithered: 0, totalHarvest: 0,
  }, state.stats || {});
  state.stats.weatherSurvived = Object.assign({ rain: false, heatwave: false, sandstorm: false }, state.stats.weatherSurvived || {});
  if (!Array.isArray(state.stats.weatherExperienced)) state.stats.weatherExperienced = [];
  if (!Array.isArray(state.stats.milestonesSeen)) state.stats.milestonesSeen = [];
  state.tutorial = Object.assign({ step: 0, done: false, skipped: false }, state.tutorial || {});
  state.goals = state.goals || { index: 0, completed: [] };
  if (!Array.isArray(state.achievements)) state.achievements = [];
  if (!Array.isArray(state.techs)) state.techs = [];
  if (!Array.isArray(state.undoStack)) state.undoStack = [];
  state.caravan = state.caravan || null;
  state.rates = state.rates || {};
  for (const r of RESOURCES) if (typeof state.rates[r.id] !== 'number') state.rates[r.id] = 0;
  state.flow = state.flow || null;
  state.lastMods = state.lastMods || null;
  state.feed = [];
  state.population.declineCooldown = state.population.declineCooldown || 0;

  for (const b of state.buildings) {
    const def = BUILDINGS[b.type];
    if (!def) throw new Error(`Unbekannter Gebäudetyp: ${b.type}`);
    b.w = def.size[0];
    b.h = def.size[1];
    b.workers = Array.isArray(b.workers) ? b.workers : [];
    b.runtime = Object.assign({ status: b.complete ? 'Bereit' : 'Baustelle', tone: b.complete ? 'info' : 'building', working: false, out: {}, inUsed: {} }, b.runtime || {});
    if (def.mode === 'plant' && typeof b.health !== 'number') b.health = 100;
    if (typeof b.staff !== 'number') b.staff = 0;
    if (typeof b.efficiency !== 'number') b.efficiency = def.jobs > 0 ? 0 : 1;
  }
  for (const r of state.residents) {
    r.path = Array.isArray(r.path) ? r.path : [];
    r.idx = r.idx || 0;
    r.mode = r.mode || 'home';
    r.hidden = r.hidden !== false;
    r.step = r.step || 0;
    r.bob = r.bob || 0;
    if (typeof r.x !== 'number' || !Number.isFinite(r.x)) r.x = state.map.cx;
    if (typeof r.y !== 'number' || !Number.isFinite(r.y)) r.y = state.map.cy;
    if (typeof r.moodOffset !== 'number') r.moodOffset = 0;
    if (typeof r.wait !== 'number') r.wait = 0;
    r.homeId = r.homeId ?? null;
    r.jobId = r.jobId ?? null;
  }
  if (!state.weather) rollWeatherPlan(state, Math.floor(state.time.total / MINUTES_PER_DAY));
  if (!state.market) state.market = initMarket(state);
  if (!state.market.factors) initMarket(state);

  state.dirty = true;
  recomputeDerived(state);
  reconcilePopulation(state);
  return state;
}

export function serializeState(state) {
  const out = {};
  for (const k of PERSIST_KEYS) {
    if (k === 'settingsSnapshot') continue;
    if (state[k] !== undefined) out[k] = state[k];
  }
  out.version = SAVE_VERSION;
  return JSON.parse(JSON.stringify(out));
}

export function summaryOf(state) {
  const cal = Math.floor(state.time.total / MINUTES_PER_DAY);
  const dayInYear = cal % (SEASON_DAYS * 3);
  return {
    day: cal + 1,
    year: Math.floor(cal / (SEASON_DAYS * 3)) + 1,
    dayInYear,
    population: state.residents.length,
    coins: Math.round(state.res.coins),
    seed: state.seed,
    mapName: state.mapName,
  };
}

export { GRID_W, GRID_H, tileIndex };
