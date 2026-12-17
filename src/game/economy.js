// Wirtschaft: Wetterplan, Marktpreise, Karawanen und Handel

import {
  GRID_W, GRID_H, DAYS_PER_YEAR, SEASON_DAYS, WEATHER, RES_NAMES,
  MINUTES_PER_DAY, clamp, tileIndex,
} from './constants.js';
import { rand, shuffleWith } from './rng.js';
import { BUILDINGS } from './buildings.js';
import { findPath, isWalkable, getAccessTiles, freeTileNear, advanceAlongPath } from './path.js';
import { pushFeed } from './feed.js';
import { checkProgress } from './progress.js';

export const CARAVAN_STAY_GM = 300; // 50 Sekunden bei 1×
export const CARAVAN_SPEED = 0.36; // Felder je Spielminute
export const BASE_CARAVAN_INTERVAL = 560;

export const GOODS = {
  wood: { name: 'Holz', baseBuy: 7, baseSell: 3.5 },
  food: { name: 'Nahrung', baseBuy: 4, baseSell: 2.4 },
  clay: { name: 'Lehm', baseBuy: 3, baseSell: 1.5 },
  pottery: { name: 'Tonwaren', baseBuy: 9, baseSell: 7.5 },
  fabric: { name: 'Stoff', baseBuy: 15, baseSell: 12 },
  spices: { name: 'Gewürze', baseBuy: 16, baseSell: 11 },
  wool: { name: 'Wolle', baseBuy: 6, baseSell: 4.5 },
};
export const CARAVAN_GOODS = Object.keys(GOODS);

export const CARAVAN_THEMES = [
  { id: 'safran', name: 'Karawane der Safranstraße', wants: ['spices', 'fabric', 'pottery'], sells: 'food' },
  { id: 'ton', name: 'Händler aus dem Tontal', wants: ['pottery', 'wool', 'food'], sells: 'clay' },
  { id: 'norden', name: 'Stoffhändler aus dem Norden', wants: ['fabric', 'spices', 'wool'], sells: 'pottery' },
  { id: 'kueste', name: 'Dattelhändler der Küste', wants: ['food', 'pottery', 'fabric'], sells: 'fabric' },
  { id: 'dune', name: 'Wanderhändler der Roten Düne', wants: ['wool', 'pottery', 'spices'], sells: 'food' },
];

export function hasComplete(state, type) {
  for (const b of state.buildings) if (b.complete && b.type === type) return true;
  return false;
}

export function completeEff(state, type) {
  let e = 0;
  for (const b of state.buildings) if (b.complete && b.type === type) e += b.efficiency ?? 0;
  return e;
}

export function marketEfficiency(state) {
  return Math.min(1, completeEff(state, 'marktplatz'));
}

// ---------- Wetter ----------

export function rollWeatherPlan(state, dayIndex) {
  if (dayIndex === 0) {
    state.weather = { dayIndex, type: 'rain', startMinute: 16 * 60, duration: 180, phase: 'pending' };
    return state.weather;
  }
  const seasonIdx = Math.floor((dayIndex % DAYS_PER_YEAR) / SEASON_DAYS);
  const tables = [
    [['clear', 0.42], ['rain', 0.4], ['heatwave', 0.1], ['sandstorm', 0.08]],
    [['clear', 0.45], ['heatwave', 0.33], ['sandstorm', 0.14], ['rain', 0.08]],
    [['clear', 0.35], ['sandstorm', 0.38], ['heatwave', 0.17], ['rain', 0.1]],
  ];
  const table = tables[seasonIdx] ?? tables[0];
  let roll = rand(state);
  let type = 'clear';
  for (const [t, w] of table) {
    if (roll < w) { type = t; break; }
    roll -= w;
  }
  if (type === 'clear') {
    state.weather = { dayIndex, type: 'clear', startMinute: 0, duration: 0, phase: 'done' };
    return state.weather;
  }
  const startMinute = 8 * 60 + Math.floor(rand(state) * 6 * 60); // zwischen 08:00 und 14:00
  let duration = 240;
  if (type === 'rain') duration = 240 + Math.floor(rand(state) * 120);
  else if (type === 'heatwave') duration = 300 + Math.floor(rand(state) * 90);
  else if (type === 'sandstorm') duration = 180 + Math.floor(rand(state) * 90);
  state.weather = { dayIndex, type, startMinute, duration, phase: 'pending' };
  return state.weather;
}

export function activeWeather(state) {
  return state.weather?.phase === 'active' ? state.weather.type : 'clear';
}

function planLabel(type) {
  return WEATHER[type]?.name ?? 'Klarer Himmel';
}

function hhmm(minutes) {
  const m = ((Math.floor(minutes) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

export function weatherForecast(state) {
  const w = state.weather;
  const active = activeWeather(state);
  const def = WEATHER[active];
  if (!w) return { active: 'clear', label: def.name, icon: def.icon, forecast: 'Klarer Himmel', desc: def.desc, modifiers: def };
  if (w.type === 'clear') {
    return { active: 'clear', label: def.name, icon: def.icon, forecast: 'Heute klar', desc: WEATHER.clear.desc, modifiers: WEATHER.clear, planned: null };
  }
  if (w.phase === 'pending') {
    return {
      active: 'clear', label: def.name, icon: def.icon, planned: w.type,
      forecast: `${planLabel(w.type)} ab ${hhmm(w.startMinute)}`,
      desc: `Erwartet: ${WEATHER[w.type].desc}`, modifiers: WEATHER.clear,
    };
  }
  if (w.phase === 'active') {
    return {
      active: w.type, label: WEATHER[w.type].name, icon: WEATHER[w.type].icon, planned: w.type,
      forecast: `${planLabel(w.type)} bis ${hhmm(w.startMinute + w.duration)}`,
      desc: WEATHER[w.type].desc, modifiers: WEATHER[w.type],
    };
  }
  return { active: 'clear', label: 'Klarer Himmel', icon: 'sun', forecast: 'Wetter beruhigt sich', desc: WEATHER.clear.desc, modifiers: WEATHER.clear, planned: null };
}

// ---------- Markt ----------

export function initMarket(state) {
  const factors = {};
  const trend = {};
  for (const g of CARAVAN_GOODS) {
    factors[g] = Math.round((0.9 + rand(state) * 0.2) * 100) / 100;
    trend[g] = 'flat';
  }
  state.market = { factors, trend, lastDay: 0 };
  return state.market;
}

export function rollMarketPrices(state, dayIndex) {
  if (!state.market) initMarket(state);
  for (const g of CARAVAN_GOODS) {
    const old = state.market.factors[g] ?? 1;
    const next = clamp(old + (rand(state) - 0.5) * 0.18 + (1 - old) * 0.22, 0.74, 1.32);
    const rounded = Math.round(next * 100) / 100;
    state.market.trend[g] = rounded > old + 0.015 ? 'up' : rounded < old - 0.015 ? 'down' : 'flat';
    state.market.factors[g] = rounded;
  }
  state.market.lastDay = dayIndex;
}

// ---------- Karawanen ----------

export function caravanInterval(state) {
  let interval = BASE_CARAVAN_INTERVAL;
  if (hasComplete(state, 'karawanserei')) interval *= 0.75;
  if (state.techs.includes('karawanenrouten')) interval *= 0.9;
  return Math.round(interval);
}

function pickEdgeStart(state) {
  const side = Math.floor(rand(state) * 4);
  const along = 2 + Math.floor(rand(state) * (GRID_W - 4));
  const options = [];
  for (let i = 0; i < 10; i++) {
    const jitter = i === 0 ? 0 : (i % 2 === 1 ? -1 : 1) * Math.ceil(i / 2);
    if (side === 0) options.push({ x: 0, y: along + jitter });
    else if (side === 1) options.push({ x: GRID_W - 1, y: along + jitter });
    else if (side === 2) options.push({ x: along + jitter, y: 0 });
    else options.push({ x: along + jitter, y: GRID_H - 1 });
  }
  for (const p of options) {
    if (isWalkable(state, p.x, p.y)) return p;
  }
  // Notfall: irgendein freies Randfeld suchen
  for (let i = 0; i < 200; i++) {
    const x = Math.floor(rand(state) * GRID_W);
    const y = Math.floor(rand(state) * GRID_H);
    if ((x === 0 || y === 0 || x === GRID_W - 1 || y === GRID_H - 1) && isWalkable(state, x, y)) return { x, y };
  }
  return { x: 0, y: 0 };
}

function pickCaravanTarget(state) {
  for (const b of state.buildings) {
    if (b.complete && b.type === 'marktplatz') {
      const access = getAccessTiles(state, b);
      if (access.length) return access[Math.floor(rand(state) * access.length)];
    }
  }
  const near = freeTileNear(state, state.map.cx + 2, state.map.cy + 2, 6, true);
  if (near) return near;
  return freeTileNear(state, state.map.cx, state.map.cy, 10, false) ?? { x: state.map.cx, y: state.map.cy };
}

export function spawnCaravan(state) {
  const theme = CARAVAN_THEMES[Math.floor(rand(state) * CARAVAN_THEMES.length)];
  const boost = hasComplete(state, 'karawanserei') ? 1.3 : 1;
  const offers = {};
  offers.wood = {
    qty: Math.round((22 + rand(state) * 12) * boost),
    traded: 0,
    factor: 0.9 + rand(state) * 0.2,
  };
  const extra = theme.sells && theme.sells !== 'wood' ? theme.sells : 'food';
  offers[extra] = {
    qty: Math.round((8 + rand(state) * 8) * boost),
    traded: 0,
    factor: 0.88 + rand(state) * 0.24,
  };
  const demandPool = shuffleWith(state, CARAVAN_GOODS.filter((g) => g !== 'wood' && g !== 'clay'));
  const wants = [];
  for (const w of theme.wants) if (demandPool.includes(w) && !wants.includes(w)) wants.push(w);
  for (const g of demandPool) if (wants.length < 3 && !wants.includes(g)) wants.push(g);
  const demands = {};
  wants.forEach((g, i) => {
    demands[g] = {
      max: Math.round((14 + rand(state) * 10) * boost),
      traded: 0,
      factor: Math.round((i === 0 ? 1.18 + rand(state) * 0.2 : 0.84 + rand(state) * 0.32) * 100) / 100,
    };
  });

  const start = pickEdgeStart(state);
  const target = pickCaravanTarget(state);
  let path = findPath(state, start, target);
  if (!path || path.length < 2) path = [[start.x, start.y], [target.x, target.y]];

  const c = {
    id: state.nextId++,
    name: theme.name,
    theme: theme.id,
    phase: 'arriving',
    x: start.x,
    y: start.y,
    path,
    idx: 1,
    speed: CARAVAN_SPEED,
    home: [start.x, start.y],
    target: [target.x, target.y],
    offers,
    demands,
    arrivedAt: null,
    departAt: null,
    day: Math.floor(state.time.total / MINUTES_PER_DAY) + 1,
  };
  state.caravan = c;
  state.economy.lastCaravanAt = state.time.total;
  pushFeed(state, {
    title: 'Eine Karawane nähert sich',
    text: `${theme.name} ist unterwegs zur Oase.`,
    tone: 'info', kind: 'caravan-approach', icon: 'camel',
  });
  return c;
}

export function updateCaravan(state, dtGM) {
  const now = state.time.total;
  if (!state.caravan) {
    if (!state.economy.nextCaravanAt) state.economy.nextCaravanAt = now + 150;
    if (now >= state.economy.nextCaravanAt) spawnCaravan(state);
    return;
  }
  const c = state.caravan;
  if (c.phase === 'arriving') {
    const done = advanceAlongPath(c, c.speed * dtGM);
    if (done) {
      c.phase = 'trading';
      c.arrivedAt = now;
      c.departAt = now + CARAVAN_STAY_GM;
      state.stats.caravansArrived++;
      pushFeed(state, {
        title: 'Karawane eingetroffen!',
        text: `${c.name} wartet beim Marktplatz. Öffne den Handel, solange sie da ist.`,
        tone: 'success', kind: 'caravan-arrived', icon: 'camel',
      });
    }
  } else if (c.phase === 'trading') {
    if (now >= c.departAt) {
      c.phase = 'leaving';
      const target = { x: c.target[0], y: c.target[1] };
      const home = { x: c.home[0], y: c.home[1] };
      let back = findPath(state, target, home);
      if (!back || back.length < 2) back = [[target.x, target.y], [home.x, home.y]];
      c.path = back;
      c.idx = 1;
      c.x = back[0][0];
      c.y = back[0][1];
      pushFeed(state, {
        title: 'Die Karawane bricht auf',
        text: `${c.name} zieht weiter in die Wüste.`,
        tone: 'info', kind: 'caravan-left', icon: 'camel',
      });
    }
  } else if (c.phase === 'leaving') {
    const done = advanceAlongPath(c, c.speed * dtGM);
    if (done) {
      state.caravan = null;
      state.economy.nextCaravanAt = now + caravanInterval(state);
    }
  }
}

// ---------- Handelspreise ----------

export function tradeModifiers(state) {
  const marketEff = marketEfficiency(state);
  const sellBonus = 1 + 0.08 * marketEff + (state.techs.includes('karawanenrouten') ? 0.08 : 0) + (state.techs.includes('sternkunde') ? 0.05 : 0);
  const buyDiscount = 1 - (state.techs.includes('karawanenrouten') ? 0.06 : 0) - (hasComplete(state, 'karawanserei') ? 0.05 : 0);
  return { marketEff, sellBonus, buyDiscount, taxBonus: 0.1 * marketEff };
}

function stockCap(state, good) {
  return state.derived?.goodsCap ?? 150;
}

function unitBuyPrice(state, c, good, k) {
  const cfg = GOODS[good];
  const offer = c.offers[good];
  const marketF = state.market?.factors?.[good] ?? 1;
  const t = tradeModifiers(state);
  const cap = stockCap(state, good);
  const stock = state.res[good] ?? 0;
  const scarcity = 1 + 0.25 * (1 - clamp(stock / cap, 0, 1));
  const raw = cfg.baseBuy * marketF * (offer?.factor ?? 1) * t.buyDiscount * scarcity * (1 + 0.02 * k);
  return Math.max(0.5, Math.round(raw * 10) / 10);
}

function unitSellPrice(state, c, good, k) {
  const cfg = GOODS[good];
  const demand = c.demands[good];
  const marketF = state.market?.factors?.[good] ?? 1;
  const t = tradeModifiers(state);
  const cap = stockCap(state, good);
  const stock = state.res[good] ?? 0;
  const weather = activeWeather(state);
  const weatherTrade = WEATHER[weather]?.trade ?? 1;
  const abundance = 1 - 0.3 * clamp(stock / cap, 0, 1);
  const raw = cfg.baseSell * marketF * (demand?.factor ?? 1) * t.sellBonus * weatherTrade * abundance * (1 - 0.015 * k);
  return Math.max(0.2, Math.round(raw * 10) / 10);
}

export function quoteTrade(state, side, good, qty) {
  const c = state.caravan;
  if (!c || c.phase !== 'trading') return { ok: false, error: 'Keine Karawane zum Handeln da.' };
  if (!GOODS[good]) return { ok: false, error: 'Unbekannte Ware.' };
  const n = Math.max(0, Math.floor(qty));
  if (!Number.isFinite(qty) || n < 1) return { ok: false, error: 'Wähle mindestens eine Einheit.' };
  if (side === 'buy') {
    const offer = c.offers[good];
    if (!offer) return { ok: false, error: 'Diese Ware hat die Karawane nicht im Angebot.' };
    const avail = offer.qty - offer.traded;
    if (n > avail) return { ok: false, error: `Nur noch ${avail} Einheiten verfügbar.` };
    const room = stockCap(state, good) - (state.res[good] ?? 0);
    if (n > room + 1e-6) return { ok: false, error: 'Dein Lager ist nicht groß genug.' };
    let total = 0;
    for (let k = 0; k < n; k++) total += unitBuyPrice(state, c, good, offer.traded + k);
    total = Math.round(total * 10) / 10;
    if ((state.res.coins ?? 0) + 1e-9 < total) return { ok: false, error: 'Nicht genug Münzen.' };
    return { ok: true, qty: n, total, avg: Math.round((total / n) * 10) / 10 };
  }
  const demand = c.demands[good];
  if (!demand) return { ok: false, error: 'Diese Ware sucht die Karawane nicht.' };
  const avail = demand.max - demand.traded;
  if (n > avail) return { ok: false, error: `Die Karawane nimmt nur noch ${avail} Einheiten.` };
  if ((state.res[good] ?? 0) + 1e-9 < n) return { ok: false, error: 'So viel hast du nicht auf Lager.' };
  let total = 0;
  for (let k = 0; k < n; k++) total += unitSellPrice(state, c, good, demand.traded + k);
  total = Math.round(total * 10) / 10;
  return { ok: true, qty: n, total, avg: Math.round((total / n) * 10) / 10 };
}

export function maxTradeQty(state, side, good) {
  const c = state.caravan;
  if (!c || c.phase !== 'trading') return 0;
  if (side === 'buy') {
    const offer = c.offers[good];
    if (!offer) return 0;
    const avail = offer.qty - offer.traded;
    const room = Math.floor(stockCap(state, good) - (state.res[good] ?? 0) + 1e-6);
    let max = Math.min(avail, room);
    let spent = 0;
    let n = 0;
    for (let k = 0; k < max; k++) {
      const price = unitBuyPrice(state, c, good, offer.traded + k);
      if (spent + price > (state.res.coins ?? 0) + 1e-9) break;
      spent += price;
      n++;
    }
    return n;
  }
  const demand = c.demands[good];
  if (!demand) return 0;
  const avail = demand.max - demand.traded;
  return Math.max(0, Math.min(avail, Math.floor((state.res[good] ?? 0) + 1e-6)));
}

export function unitPriceEstimate(state, side, good) {
  const c = state.caravan;
  if (!c) return null;
  if (side === 'buy') {
    const offer = c.offers[good];
    return offer ? unitBuyPrice(state, c, good, offer.traded) : null;
  }
  const demand = c.demands[good];
  return demand ? unitSellPrice(state, c, good, demand.traded) : null;
}

export function executeTrade(state, side, good, qty) {
  const q = quoteTrade(state, side, good, qty);
  if (!q.ok) return q;
  const c = state.caravan;
  if (side === 'buy') {
    c.offers[good].traded += q.qty;
    state.res[good] = (state.res[good] ?? 0) + q.qty;
    state.res.coins = Math.round(((state.res.coins ?? 0) - q.total) * 10) / 10;
  } else {
    c.demands[good].traded += q.qty;
    state.res[good] = Math.max(0, (state.res[good] ?? 0) - q.qty);
    state.res.coins = Math.round(((state.res.coins ?? 0) + q.total) * 10) / 10;
  }
  state.stats.trades++;
  state.stats.caravanUnits += q.qty;
  state.stats.tradeCoins += q.total;
  state.stats.maxCoins = Math.max(state.stats.maxCoins ?? 0, state.res.coins);
  pushFeed(state, {
    title: side === 'buy' ? 'Ware gekauft' : 'Ware verkauft',
    text: `${q.qty} × ${RES_NAMES[good]} für ${q.total.toLocaleString('de-DE', { maximumFractionDigits: 1 })} Münzen ${side === 'buy' ? 'gekauft' : 'verkauft'}.`,
    tone: 'success', kind: 'trade', icon: 'coin',
  });
  checkProgress(state);
  return { ok: true, total: q.total, qty: q.qty };
}

// Tageswechsel: Wetter und Marktpreise neu würfeln
export function rollNewDay(state, dayIndex) {
  rollWeatherPlan(state, dayIndex);
  if (dayIndex > 0) rollMarketPrices(state, dayIndex);
}
