import { describe, it, expect } from 'vitest';
import { createNewGame, serializeState, hydrateState, recomputeDerived, reconcilePopulation } from '../src/game/state.js';
import { generateWorld } from '../src/game/map.js';
import { simulate, advance, getModifiers, growthStatus, weatherHarvestFactor } from '../src/game/sim.js';
import {
  canPlace, canAfford, buildPreview, previewIrrigationTiles, placeBuilding, demolishBuilding,
  undoLastBuild, canResearch, buyTech, setTaxRate, skipTutorial, markTutorialAction,
} from '../src/game/actions.js';
import {
  spawnCaravan, updateCaravan, quoteTrade, executeTrade, maxTradeQty, tradeModifiers, rollNewDay,
  rollMarketPrices, activeWeather, caravanInterval, CARAVAN_STAY_GM, GOODS,
} from '../src/game/economy.js';
import { checkProgress, goalProgress, updateTutorial } from '../src/game/progress.js';
import { TUTORIAL, GOALS, ACHIEVEMENTS, TECHS, TECH_BY_ID } from '../src/game/tech.js';
import { BUILDINGS, BUILDING_LIST, CATEGORIES } from '../src/game/buildings.js';
import {
  saveGame, loadGame, listSaves, deleteSave, buildExport, parseImport, loadSettings, saveSettings,
  mostRecentSave, SAVE_SLOTS,
} from '../src/game/save.js';
import { slotKey } from '../src/game/save.js';
import { GRID_W, GRID_H, MINUTES_PER_DAY, GM_PER_REAL_SEC, BASE_GOODS_CAP, BASE_WATER_CAP, formatDate, formatTime, getCalendar } from '../src/game/constants.js';

// ---------- Hilfsfunktionen ----------

function run(state, gm, step = 1.2) {
  let left = gm;
  let guard = 0;
  while (left > 1e-9 && guard++ < 5000) {
    const s = Math.min(step, left);
    simulate(state, s);
    left -= s;
  }
}

function tileOf(state, x, y) {
  return state.map.tiles[y * state.map.w + x];
}

function isOccupied(state, x, y) {
  return state.derived.occupied.has(y * state.map.w + x);
}

function findBuildTile(state, type, pred = null, onlyIrrigated = false) {
  let fallback = null;
  for (let y = 0; y < state.map.h; y++) {
    for (let x = 0; x < state.map.w; x++) {
      const p = buildPreview(state, type, { x, y, inside: true });
      if (!p || !p.ok) continue;
      if (pred && !pred(x, y, p)) continue;
      let irr = false;
      if (onlyIrrigated) {
        const set = previewIrrigationTiles(state, type, p.ox, p.oy);
        irr = set.has(p.oy * state.map.w + p.ox);
      }
      if (onlyIrrigated && !irr) { if (!fallback) fallback = { x, y, p }; continue; }
      return { x, y, p };
    }
  }
  return fallback;
}

function buildComplete(state, type, opts = {}) {
  const t = findBuildTile(state, type, opts.pred, !!opts.irrigated);
  if (!t) throw new Error(`Kein Bauplatz für ${type}`);
  const res = placeBuilding(state, type, t.p.ox, t.p.oy, { free: true, complete: true, ...opts.place });
  if (!res.ok) throw new Error(`Bauen fehlgeschlagen: ${res.error}`);
  // Wie in der Simulation nach Fertigstellung: Bewohner neu auf Jobs/Wohnungen verteilen
  reconcilePopulation(state);
  return res.building;
}

// Zusätzliche Test-Bewohner (wie sie sonst durch Wachstum entstehen)
function addResidents(state, n) {
  for (let i = 0; i < n; i++) {
    const id = state.nextId++;
    state.residents.push({
      ...JSON.parse(JSON.stringify(state.residents[0])),
      id, name: `Gast ${id}`, jobId: null, homeId: null, path: [], idx: 0, hidden: false, wait: 0,
    });
  }
  reconcilePopulation(state);
}

function memStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
    _map: m,
  };
}

// ---------- Tests ----------

describe('Karte und Spielstart', () => {
  it('erzeugt eine deterministische 40×40-Wüstenkarte mit Start-Oase', () => {
    const a = generateWorld(2024);
    const b = generateWorld(2024);
    const c = generateWorld(2025);
    expect(a.map.w).toBe(GRID_W);
    expect(a.map.h).toBe(GRID_H);
    expect(a.map.tiles.length).toBe(GRID_W * GRID_H);
    expect(a.map.tiles).toEqual(b.map.tiles);
    expect(a.starterPlan.well).toEqual(b.starterPlan.well);
    expect(a.name).toBe(b.name);
    expect(JSON.stringify(a.map.tiles)).not.toBe(JSON.stringify(c.map.tiles));

    const kinds = new Set(a.map.tiles.map((t) => t.t));
    for (const need of ['sand', 'dune', 'rock', 'water', 'fertile', 'clay']) expect(kinds.has(need)).toBe(true);

    // Wasser gibt es nur in der Oase – nicht in Massen
    const water = a.map.tiles.filter((t) => t.t === 'water').length;
    expect(water).toBeGreaterThan(2);
    expect(water).toBeLessThan(80);

    // Startfelder sind begehbar und tragen kein Wasser/Fels
    const plan = a.starterPlan;
    for (const pos of [plan.well, plan.home, plan.deco, ...plan.palms]) {
      const t = tileOf({ map: a.map }, pos.x, pos.y);
      expect(t.t).not.toBe('water');
      expect(t.t).not.toBe('rock');
    }
  });

  it('startet mit Gebäuden, Bewohnern, Ressourcen, Tutorial und Auftrag', () => {
    const s = createNewGame(4242);
    expect(s.seed).toBe(4242);
    expect(s.residents.length).toBe(3);
    expect(s.buildings.map((b) => b.type).sort()).toEqual(['brunnen', 'dattelpalme', 'dattelpalme', 'lehmhaus', 'oase_deko']);
    expect(s.buildings.every((b) => b.complete)).toBe(true);
    expect(s.res.water).toBe(70);
    expect(s.res.food).toBe(50);
    expect(s.res.coins).toBe(100);
    expect(s.techs).toEqual([]);
    expect(s.tutorial.step).toBe(0);
    expect(s.goals.index).toBe(0);
    expect(s.derived.waterCap).toBe(BASE_WATER_CAP);
    expect(s.derived.goodsCap).toBe(BASE_GOODS_CAP);
    expect(s.derived.wells.length).toBe(1);
    expect(s.derived.housingCapacity).toBe(4);
    expect(s.derived.jobsTotal).toBe(3);
    expect(s.economy.nextCaravanAt).toBe(s.time.total + 150);
    expect(goalProgress(s).goal.id).toBe('g1');
  });

  it('bietet mindestens 15 Gebäudetypen in Kategorien, davon 6 per Forschung', () => {
    expect(BUILDING_LIST.length).toBeGreaterThanOrEqual(15);
    expect(BUILDING_LIST.length).toBe(21);
    const locked = BUILDING_LIST.filter((b) => b.unlock);
    expect(locked.length).toBe(6);
    expect(new Set(BUILDING_LIST.map((b) => b.id)).size).toBe(21);
    const names = BUILDING_LIST.map((b) => b.name);
    for (const n of ['Lehmhaus', 'Zelt', 'Brunnen', 'Wasserturm', 'Wassergraben', 'Dattelpalme', 'Gemüsebeet', 'Ziegenstall', 'Töpferei', 'Weberei', 'Gewürzstand', 'Marktplatz', 'Lagerhaus', 'Karawanserei', 'Schule', 'Tempel', 'Oasen-Deko', 'Laterne', 'Mauer']) {
      expect(names).toContain(n);
    }
    for (const b of BUILDING_LIST) {
      expect(CATEGORIES.some((c) => c.id === b.category)).toBe(true);
      expect(Object.keys(b.cost).length).toBeGreaterThan(0);
      expect(b.buildTimeSec).toBeGreaterThan(0);
      expect(b.size[0]).toBeGreaterThanOrEqual(1);
      expect(Array.isArray(b.effects) && b.effects.length > 0).toBe(true);
    }
  });
});

describe('Bauen, Platzieren, Abreißen und Rückgängig', () => {
  it('prüft Bauplätze (belegt, Wasser, Fels, Grenzen, Lehm, gesperrt)', () => {
    const s = createNewGame(1001);
    const well = s.buildings.find((b) => b.type === 'brunnen');
    expect(canPlace(s, 'zelt', well.x, well.y).code).toBe('occupied');

    let water = null, rock = null, sand = null, clay = null;
    for (let y = 0; y < GRID_H && !(water && rock && sand && clay); y++) {
      for (let x = 0; x < GRID_W; x++) {
        if (isOccupied(s, x, y)) continue;
        const t = tileOf(s, x, y).t;
        if (t === 'water' && !water) water = { x, y };
        else if (t === 'rock' && !rock) rock = { x, y };
        else if (t === 'sand' && !sand) sand = { x, y };
        else if (t === 'clay' && !clay) clay = { x, y };
      }
    }
    expect(canPlace(s, 'zelt', water.x, water.y).code).toBe('water');
    expect(canPlace(s, 'zelt', rock.x, rock.y).code).toBe('rock');
    expect(canPlace(s, 'zelt', -1, 0).code).toBe('bounds');
    expect(canPlace(s, 'zelt', GRID_W, 0).ok).toBe(false);
    expect(canPlace(s, 'zelt', GRID_W - 1, GRID_H - 1).ok).toBe(true);
    expect(canPlace(s, 'lehmgrube', sand.x, sand.y).code).toBe('terrain');
    expect(canPlace(s, 'lehmgrube', clay.x, clay.y).ok).toBe(true);
    expect(canPlace(s, 'wasserturm', sand.x, sand.y).code).toBe('locked');
    expect(canPlace(s, 'gibtsnicht', 0, 0).ok).toBe(false);
  });

  it('zieht Kosten ab, baut mit Bauzeit fertig und vergibt den Erfolg', () => {
    const s = createNewGame(4242);
    const before = { clay: s.res.clay, coins: s.res.coins, n: s.buildings.length };
    const target = findBuildTile(s, 'gemuese', null, true);
    const res = placeBuilding(s, 'gemuese', target.p.ox, target.p.oy);
    expect(res.ok).toBe(true);
    const b = res.building;
    expect(b.complete).toBe(false);
    expect(s.res.clay).toBe(before.clay - 2);
    expect(s.res.coins).toBe(before.coins - 4);
    expect(s.buildings.length).toBe(before.n + 1);
    expect(s.undoStack.length).toBe(1);
    expect(s.stats.builtByPlayer).toBe(0);

    // Bauzeit: 5 s bei 1× = 30 Spielminuten
    run(s, 12);
    expect(b.complete).toBe(false);
    run(s, 20);
    expect(b.complete).toBe(true);
    expect(s.stats.builtByPlayer).toBe(1);
    expect(s.achievements).toContain('erster_bau');
    expect(s.feed.some((f) => f.kind === 'complete' && /Gemüsebeet/.test(f.title))).toBe(true);
  });

  it('verweigert Bauen bei zu wenig Ressourcen', () => {
    const s = createNewGame(4242);
    const target = findBuildTile(s, 'zelt');
    s.res.wood = 0;
    const res = placeBuilding(s, 'zelt', target.p.ox, target.p.oy);
    expect(res.ok).toBe(false);
    expect(res.code).toBe('cost');
    expect(res.error).toMatch(/Holz/);
    const prev = buildPreview(s, 'zelt', { x: target.x, y: target.y, inside: true });
    expect(prev.ok).toBe(false);
    expect(prev.reason).toMatch(/Holz/);
    expect(canAfford(s, BUILDINGS.zelt.cost).ok).toBe(false);
  });

  it('macht den letzten Bau per Rückgängig vollständig rückgängig', () => {
    const s = createNewGame(4242);
    const before = { clay: s.res.clay, coins: s.res.coins, n: s.buildings.length };
    const target = findBuildTile(s, 'gemuese', null, true);
    placeBuilding(s, 'gemuese', target.p.ox, target.p.oy);
    const undo = undoLastBuild(s);
    expect(undo.ok).toBe(true);
    expect(s.buildings.length).toBe(before.n);
    expect(s.res.clay).toBe(before.clay);
    expect(s.res.coins).toBe(before.coins);
    expect(s.undoStack.length).toBe(0);
    expect(undoLastBuild(s).ok).toBe(false);
  });

  it('reißt Gebäude mit 50 % Rohstoff-Erstattung ab', () => {
    const s = createNewGame(4242);
    const target = findBuildTile(s, 'zelt');
    const res = placeBuilding(s, 'zelt', target.p.ox, target.p.oy, { free: true, complete: true });
    expect(res.ok).toBe(true);
    const n = s.buildings.length;
    const before = { clay: s.res.clay, wood: s.res.wood, coins: s.res.coins };
    const d = demolishBuilding(s, res.building.id);
    expect(d.ok).toBe(true);
    expect(s.buildings.length).toBe(n - 1);
    expect(s.stats.demolished).toBe(1);
    // Zelt kostet 2 Lehm, 3 Holz, 8 Münzen → Erstattung 1 / 1 / 4
    expect(s.res.clay).toBeCloseTo(before.clay + 1, 5);
    expect(s.res.wood).toBeCloseTo(before.wood + 1, 5);
    expect(s.res.coins).toBeCloseTo(before.coins + 4, 5);
    expect(demolishBuilding(s, 999999).ok).toBe(false);
  });
});

describe('Wasser, Bewässerung und Pflanzen', () => {
  it('bewässert ein Beet im Brunnenradius und lässt es gedeihen', () => {
    const s = createNewGame(4242);
    const target = findBuildTile(s, 'gemuese', null, true);
    expect(target).not.toBeNull();
    const b = placeBuilding(s, 'gemuese', target.p.ox, target.p.oy, { free: true, complete: true }).building;
    run(s, 2);
    expect(b.wateredNow).toBe(true);
    expect(s.flow.wateredPlantCount).toBeGreaterThanOrEqual(3); // 2 Palmen + Beet
    expect(b.health).toBe(100);
    run(s, 40);
    expect(b.health).toBe(100);
  });

  it('lässt Pflanzen ohne Wasser dürsten, welken und keinen Ertrag mehr liefern', () => {
    const s = createNewGame(4242);
    // Beet weit weg vom Brunnen (nicht bewässert)
    let far = null;
    for (let y = 0; y < GRID_H && !far; y++) {
      for (let x = 0; x < GRID_W && !far; x++) {
        const p = buildPreview(s, 'gemuese', { x, y, inside: true });
        if (!p || !p.ok) continue;
        if (previewIrrigationTiles(s, 'gemuese', p.ox, p.oy).has(p.oy * s.map.w + p.ox)) continue;
        far = { x, y, p };
      }
    }
    expect(far).not.toBeNull();
    const b = placeBuilding(s, 'gemuese', far.p.ox, far.p.oy, { free: true, complete: true }).building;
    run(s, 2);
    expect(b.wateredNow).toBe(false);
    expect(b.waterDemandRate).toBe(0);
    const h0 = b.health;
    run(s, 60);
    expect(b.health).toBeLessThan(h0);
    expect(b.healthTrend).toBe('down');
    expect(['Dürstet', 'Verwelkt'].some((p) => b.runtime.status.startsWith(p))).toBe(true);
    // Nach 40 echten Sekunden bei 1× ist die Pflanze verwelkt
    run(s, 220);
    expect(b.health).toBe(0);
    expect(s.stats.cropsWithered).toBeGreaterThanOrEqual(1);
    expect(b.runtime.status).toBe('Verwelkt');
    expect((b.runtime.out.food ?? 0)).toBe(0);
  });

  it('leitet Wasser über Wassergräben weiter und erkennt Anschlüsse', () => {
    const s = createNewGame(4242);
    const well = s.buildings.find((b) => b.type === 'brunnen');
    // Freies Nachbarfeld des Brunnens suchen
    let spot = null;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
      const x = well.x + dx, y = well.y + dy;
      const p = buildPreview(s, 'wassergraben', { x, y, inside: true });
      if (p && p.ok) { spot = { x, y, p }; break; }
    }
    expect(spot).not.toBeNull();
    const prev = buildPreview(s, 'wassergraben', { x: spot.x, y: spot.y, inside: true });
    expect(prev.connected).toBe(true);

    const nBefore = s.derived.activeCanalIds.length;
    const canal = placeBuilding(s, 'wassergraben', spot.p.ox, spot.p.oy, { free: true, complete: true }).building;
    expect(s.derived.activeCanalIds.length).toBe(nBefore + 1);
    run(s, 2);
    expect(canal.runtime.activeCanal).toBe(true);
    expect(canal.runtime.canalDist).toBe(1);
    // Alle 8 Nachbarfelder sind bewässert
    const W = s.map.w;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const x = canal.x + dx, y = canal.y + dy;
        if (x < 0 || y < 0 || x >= W || y >= s.map.h) continue;
        expect(s.derived.irrigatedSet.has(y * W + x)).toBe(true);
      }
    }

    // Nicht angeschlossener Graben bleibt trocken
    let farSpot = null;
    for (let y = 0; y < GRID_H && !farSpot; y++) {
      for (let x = 0; x < GRID_W && !farSpot; x++) {
        const p = buildPreview(s, 'wassergraben', { x, y, inside: true });
        if (p && p.ok && p.connected === false) farSpot = { x, y, p };
      }
    }
    expect(farSpot).not.toBeNull();
    const farCanal = placeBuilding(s, 'wassergraben', farSpot.p.ox, farSpot.p.oy, { free: true, complete: true }).building;
    run(s, 2);
    expect(farCanal.runtime.activeCanal).toBe(false);
    expect(s.derived.activeCanalIds).not.toContain(farCanal.id);
    expect(farCanal.runtime.status).toBe('Nicht angeschlossen');

    // Vorschau zeigt geplante Bewässerung für einen Graben neben dem aktiven Graben
    let nextSpot = null;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = canal.x + dx, y = canal.y + dy;
      const p = buildPreview(s, 'wassergraben', { x, y, inside: true });
      if (p && p.ok) { nextSpot = { x, y, p, connected: p.connected }; break; }
    }
    if (nextSpot) {
      expect(nextSpot.connected).toBe(true);
      const set = previewIrrigationTiles(s, 'wassergraben', nextSpot.p.ox, nextSpot.p.oy);
      expect(set.has(nextSpot.p.oy * W + nextSpot.p.ox)).toBe(true);
    }
  });

  it('steigert die Grabenreichweite und senkt den Wasserbedarf mit Bewässerungstechnik', () => {
    const s = createNewGame(4242);
    run(s, 2);
    const m0 = getModifiers(s);
    expect(m0.plantWaterTech).toBe(1);
    s.techs.push('bewaesserung');
    s.res.knowledge = 10;
    s.res.coins = 100;
    s.dirty = true;
    run(s, 2);
    const m1 = getModifiers(s);
    expect(m1.plantWaterTech).toBe(0.85);
    expect(s.derived.maxCanalDist).toBe(9);
  });

  it('zeigt Wasserförderung und -verbrauch und füllt das Lager nur bis zur Kapazität', () => {
    const s = createNewGame(4242);
    run(s, 30);
    expect(s.flow.waterProd).toBeGreaterThan(10);
    expect(s.flow.waterUseTotal).toBeGreaterThan(1);
    expect(s.flow.waterNet).toBeGreaterThan(0);
    expect(s.flow.breakdown.population).toBeCloseTo(3 * 0.35, 5);
    expect(s.flow.breakdown.plants).toBeGreaterThan(0);
    expect(s.res.water).toBeGreaterThan(70);

    s.res.water = s.derived.waterCap - 0.01;
    run(s, 40);
    expect(s.res.water).toBeLessThanOrEqual(s.derived.waterCap + 1e-6);
    expect(s.flow.overflow).toBeGreaterThanOrEqual(0);
  });

  it('meldet Wassermangel, wenn der Brunnen fehlt, und senkt die Zufriedenheit', () => {
    const s = createNewGame(4242);
    run(s, 6);
    const happyBefore = s.happiness;
    const well = s.buildings.find((b) => b.type === 'brunnen');
    demolishBuilding(s, well.id);
    s.res.water = 0;
    run(s, 30);
    expect(s.flow.shortage).toBe(true);
    expect(s.flow.coverage).toBeLessThan(0.5);
    expect(growthStatus(s).waterOK).toBe(false);
    expect(s.happiness).toBeLessThan(happyBefore);
    expect(s.happinessParts.find((p) => p.key === 'water').value).toBeLessThan(0);
  });
});

describe('Bevölkerung, Zufriedenheit und Produktion', () => {
  it('lässt die Bevölkerung wachsen, wenn Wohnraum, Arbeit, Wasser, Nahrung und Laune stimmen', () => {
    const s = createNewGame(4242);
    buildComplete(s, 'gemuese', { irrigated: true });
    const g0 = growthStatus(s);
    expect(g0.conditions.every((c) => c.ok)).toBe(true);
    expect(g0.ok).toBe(true);
    expect(g0.openJobs).toBe(1);
    expect(g0.freeHousing).toBe(1);
    run(s, 60);
    expect(growthStatus(s).progress).toBeGreaterThan(0);
    run(s, 200);
    expect(s.residents.length).toBe(4);
    expect(s.stats.maxPop).toBeGreaterThanOrEqual(4);
    expect(s.feed.some((f) => f.kind === 'pop')).toBe(true);
    // Alle vier Arbeitsplätze sind besetzt
    expect(s.derived.completed.reduce((a, b) => a + (b.staff ?? 0), 0)).toBe(4);
    // Beet wird jetzt bewirtschaftet und liefert echte Raten
    const beet = s.buildings.find((b) => b.type === 'gemuese');
    expect(beet.staff).toBe(1);
    expect(beet.runtime.working).toBe(true);
    expect(beet.runtime.out.food).toBeGreaterThan(1.8);
    expect(beet.runtime.out.food).toBeLessThanOrEqual(2.4);
  });

  it('stoppt das Wachstum ohne freie Arbeit und ohne Wohnraum', () => {
    const s = createNewGame(4242);
    // Start: 3 Bewohner, 3 Arbeitsplätze, 4 Wohnplätze → keine freie Arbeit
    const g = growthStatus(s);
    expect(g.openJobs).toBe(0);
    expect(g.conditions.find((c) => c.id === 'jobs').ok).toBe(false);
    expect(g.ok).toBe(false);
    run(s, 200);
    expect(s.residents.length).toBe(3);

    // Zelt bauen (2 Wohnplätze) ohne neuen Job → immer noch kein Wachstum
    buildComplete(s, 'zelt');
    expect(s.derived.housingCapacity).toBe(6);
    expect(growthStatus(s).ok).toBe(false);
    run(s, 120);
    expect(s.residents.length).toBe(3);
  });

  it('begrenzt Güter am Lagerdeckel und erweitert ihn mit einem Lagerhaus', () => {
    const s = createNewGame(4242);
    buildComplete(s, 'lagerhaus');
    const cap = s.derived.goodsCap;
    expect(cap).toBe(BASE_GOODS_CAP + 180);
    expect(s.derived.waterCap).toBe(BASE_WATER_CAP + 50);

    buildComplete(s, 'gemuese', { irrigated: true });
    s.res.food = cap - 0.5;
    s.res.water = 100;
    run(s, 20);
    expect(s.res.food).toBeLessThanOrEqual(cap + 1e-6);
  });

  it('lässt Handwerksketten echte Waren produzieren (Lehmgrube, Töpferei)', () => {
    const s = createNewGame(4242);
    s.techs.push('lehmofen');
    // Genug Bewohner für alle Arbeitsplätze
    addResidents(s, 4);
    // Arbeitsplätze: Brunnen 1 + 2 Palmen + Grube 1 + Töpferei 2 = 6, Bewohner 7 → alle besetzt
    const grube = placeBuilding(s, 'lehmgrube', ...(() => {
      const t = findBuildTile(s, 'lehmgrube');
      return [t.p.ox, t.p.oy];
    })(), { free: true, complete: true });
    expect(grube.ok).toBe(true);
    const toepf = buildComplete(s, 'toepferei');
    s.res.clay = 80;
    run(s, 40);
    const grubeB = s.buildings.find((b) => b.type === 'lehmgrube');
    const toepfB = s.buildings.find((b) => b.type === 'toepferei');
    expect(grubeB.staff).toBe(1);
    expect(toepfB.staff).toBe(2);
    expect(grubeB.runtime.working).toBe(true);
    expect(toepfB.runtime.working).toBe(true);
    expect(grubeB.runtime.out.clay).toBeGreaterThan(2.0);
    // Töpferei: 0,9 Tonwaren/Min. mit Lehmofen-Technik (+30 %)
    expect(toepfB.runtime.out.pottery).toBeGreaterThan(0.9);
    expect(toepfB.runtime.inUsed.clay).toBeGreaterThan(0.9);
    expect(s.res.pottery).toBeGreaterThan(0.1);
    expect(s.residents.length).toBeGreaterThanOrEqual(7);
  });

  it('hält die Simulation deterministisch', () => {
    const a = createNewGame(555);
    const b = createNewGame(555);
    for (const s of [a, b]) {
      buildComplete(s, 'gemuese', { irrigated: true });
      for (let i = 0; i < 160; i++) simulate(s, 1.2);
    }
    expect(a.time.total).toBe(b.time.total);
    expect(a.res.water).toBe(b.res.water);
    expect(a.res.food).toBe(b.res.food);
    expect(a.res.coins).toBe(b.res.coins);
    expect(a.happiness).toBe(b.happiness);
    expect(a.residents.length).toBe(b.residents.length);
    expect(a.rngState).toBe(b.rngState);
  });
});

describe('Forschung, Aufträge, Tutorial und Erfolge', () => {
  it('prüft Voraussetzungen und schaltet mit Technologien Gebäude frei', () => {
    const s = createNewGame(4242);
    const tech0 = TECH_BY_ID.bewaesserung;
    expect(canResearch(s, tech0).state).toBe('poor');
    s.res.knowledge = 12;
    s.res.coins = 100;
    expect(canResearch(s, tech0).state).toBe('available');
    // Brunnenbau benötigt Bewässerungstechnik
    const brunnenbau = TECH_BY_ID.brunnenbau;
    expect(canResearch(s, brunnenbau).state).toBe('locked');

    const res = buyTech(s, 'bewaesserung');
    expect(res.ok).toBe(true);
    expect(s.techs).toContain('bewaesserung');
    expect(s.res.knowledge).toBe(8);
    expect(s.res.coins).toBe(88);
    expect(s.achievements).toContain('gelehrter');
    expect(canResearch(s, 'bewaesserung').state).toBe('done');
    expect(canResearch(s, brunnenbau).state).toBe('available');

    // Wasserturm vorher gesperrt, nach Brunnenbau frei
    const free = findBuildTile(s, 'zelt');
    expect(canPlace(s, 'wasserturm', free.x, free.y).code).toBe('locked');
    s.res.knowledge = 10;
    s.res.coins = 100;
    expect(buyTech(s, 'brunnenbau').ok).toBe(true);
    expect(canPlace(s, 'wasserturm', free.x, free.y).ok).toBe(true);
    expect(buyTech(s, 'gibtsnicht').ok).toBe(false);

    // Alle 7 Technologien existieren und haben Effekte
    expect(TECHS.length).toBe(7);
    for (const t of TECHS) {
      expect(t.effects.length).toBeGreaterThan(0);
      expect(t.cost.knowledge).toBeGreaterThan(0);
      expect(t.cost.coins).toBeGreaterThan(0);
    }
  });

  it('erfüllt Aufträge der Reihe nach und vergibt Belohnungen', () => {
    const s = createNewGame(4242);
    const before = { coins: s.res.coins, water: s.res.water };
    // Auftrag 1: zwei Gemüsebeete
    buildComplete(s, 'gemuese', { irrigated: true });
    checkProgress(s);
    expect(s.goals.index).toBe(0);
    buildComplete(s, 'gemuese', { irrigated: true });
    run(s, 2);
    expect(s.goals.index).toBe(1);
    expect(s.goals.completed[0].id).toBe('g1');
    expect(s.feed.some((f) => f.kind === 'goal' && /Zwei Beete/.test(f.title))).toBe(true);
    // Belohnung: +30 Münzen, +20 Wasser (Steuern und Verbrauch laufen mit)
    expect(s.res.coins).toBeGreaterThan(before.coins - 2 + 25);
    expect(s.res.water).toBeGreaterThan(before.water);
    expect(goalProgress(s).goal.id).toBe('g2');

    // Auftrag 2: zwei aktive Wassergräben
    const well = s.buildings.find((b) => b.type === 'brunnen');
    let placed = 0;
    for (let r = 1; r <= 3 && placed < 2; r++) {
      for (let dy = -r; dy <= r && placed < 2; dy++) {
        for (let dx = -r; dx <= r && placed < 2; dx++) {
          const x = well.x + dx, y = well.y + dy;
          const p = buildPreview(s, 'wassergraben', { x, y, inside: true });
          if (p && p.ok && p.connected) {
            if (placeBuilding(s, 'wassergraben', p.ox, p.oy, { free: true, complete: true }).ok) placed++;
          }
        }
      }
    }
    expect(placed).toBe(2);
    run(s, 3);
    expect(s.goals.index).toBe(2);
    expect(s.goals.completed.map((c) => c.id)).toEqual(['g1', 'g2']);

    // Alle Aufträge existieren mit Ziel und Belohnung
    expect(GOALS.length).toBe(8);
    for (const g of GOALS) {
      expect(g.reward && Object.keys(g.reward).length).toBeGreaterThan(0);
      expect(typeof g.check).toBe('function');
    }
  });

  it('führt das Tutorial durch Kamerabewegung und zeigt alle Schritte', () => {
    const s = createNewGame(4242);
    expect(TUTORIAL.length).toBe(6);
    expect(updateTutorial(s)).toBe(false);
    markTutorialAction(s, 'camera');
    expect(s.stats.cameraMoved).toBe(true);
    expect(s.tutorial.step).toBe(1);
    buildComplete(s, 'gemuese', { irrigated: true });
    run(s, 2);
    expect(s.tutorial.step).toBeGreaterThanOrEqual(2);

    skipTutorial(s);
    expect(s.tutorial.skipped).toBe(true);
    expect(s.tutorial.done).toBe(true);
    expect(updateTutorial(s)).toBe(false);
  });

  it('vergibt Meilensteine und listet 13 Erfolge', () => {
    const s = createNewGame(4242);
    checkProgress(s);
    expect(s.stats.milestonesSeen).toContain('m1');
    expect(s.feed.some((f) => f.kind === 'achievement' && /Meilenstein/.test(f.title))).toBe(true);
    expect(ACHIEVEMENTS.length).toBe(13);
    for (const a of ACHIEVEMENTS) {
      expect(typeof a.check).toBe('function');
      expect(a.title.length).toBeGreaterThan(2);
    }
  });
});

describe('Wetter, Jahreszeiten und Karawanenhandel', () => {
  it('lässt am ersten Tag garantiert Regen fallen – mit spürbarem Effekt', () => {
    const s = createNewGame(4242);
    expect(s.weather.type).toBe('rain');
    expect(s.weather.phase).toBe('pending');
    // 15:59 Uhr
    s.time.total = 16 * 60 - 1;
    run(s, 2);
    expect(activeWeather(s)).toBe('rain');
    expect(s.stats.weatherExperienced).toContain('rain');
    expect(s.flow.raining).toBe(true);
    const mods = getModifiers(s);
    expect(mods.weatherId).toBe('rain');
    expect(mods.wellMult).toBeGreaterThan(1);
    expect(mods.cropWaterMult).toBeLessThan(1);
    expect(weatherHarvestFactor('rain', false, false)).toBeGreaterThan(1);
    // Pflanzen sind bei Regen auch ohne Graben bewässert
    expect(s.derived.completed.filter((b) => BUILDINGS[b.type].mode === 'plant').every((b) => b.wateredNow)).toBe(true);
    run(s, 185);
    expect(activeWeather(s)).toBe('clear');
    expect(s.weather.phase).toBe('done');
    expect(s.stats.weatherSurvived.rain).toBe(true);
    expect(s.achievements).toContain('regenmacher');
  });

  it('wirkt eine Hitzewelle auf Wasserbedarf, Ernte und Laune', () => {
    const s = createNewGame(4242);
    run(s, 4);
    const happy0 = s.happiness;
    const m0 = getModifiers(s);
    s.weather = { dayIndex: 1, type: 'heatwave', startMinute: 600, duration: 120, phase: 'pending' };
    s.time.total = MINUTES_PER_DAY + 600 - 1;
    run(s, 2);
    expect(activeWeather(s)).toBe('heatwave');
    const m1 = getModifiers(s);
    expect(m1.weatherId).toBe('heatwave');
    expect(m1.cropWaterMult).toBeGreaterThan(m0.cropWaterMult);
    expect(m1.wellMult).toBeLessThan(m0.wellMult);
    expect(weatherHarvestFactor('heatwave', false, false)).toBe(0.85);
    expect(weatherHarvestFactor('heatwave', true, false)).toBe(0.92);
    expect(s.happiness).toBeLessThan(happy0);
    run(s, 125);
    expect(activeWeather(s)).toBe('clear');
    expect(s.stats.weatherSurvived.heatwave).toBe(true);
    expect(s.achievements).toContain('hitzefest');
  });

  it('mindert Sandsturm ertragreich und Mauern schützen Nachbarfelder', () => {
    expect(weatherHarvestFactor('sandstorm', false, false)).toBeLessThan(weatherHarvestFactor('sandstorm', true, false));
    expect(weatherHarvestFactor('sandstorm', false, true)).toBeLessThan(1);
    expect(weatherHarvestFactor('clear', false, false)).toBe(1);

    const s = createNewGame(4242);
    addResidents(s, 1); // ein Bewohner mehr, damit das Beet Personal hat
    buildComplete(s, 'gemuese', { irrigated: true });
    s.weather = { dayIndex: 1, type: 'sandstorm', startMinute: 700, duration: 100, phase: 'pending' };
    s.time.total = MINUTES_PER_DAY + 700 - 1;
    run(s, 2);
    expect(activeWeather(s)).toBe('sandstorm');
    run(s, 60);
    const beet = s.buildings.find((b) => b.type === 'gemuese');
    // Ohne Mauer: Erntefaktor 0,55 → deutlich weniger Ertrag
    expect(beet.runtime.out.food).toBeLessThan(1.7);
    expect(beet.runtime.out.food).toBeGreaterThan(0.5);
    // Mauer direkt neben das Beet setzen → Schutz erhöht den Ertrag
    let wallB = null;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1]]) {
      const p = buildPreview(s, 'mauer', { x: beet.x + dx, y: beet.y + dy, inside: true });
      if (p && p.ok) { wallB = placeBuilding(s, 'mauer', p.ox, p.oy, { free: true, complete: true }).building; break; }
    }
    expect(wallB).not.toBeNull();
    run(s, 12);
    expect(beet.runtime.out.food).toBeGreaterThan(1.2);
    run(s, 60);
    expect(s.stats.weatherSurvived.sandstorm).toBe(true);
  });

  it('lässt Marktpreise täglich schwanken', () => {
    const s = createNewGame(4242);
    const seen = new Set();
    for (let d = 1; d <= 8; d++) {
      rollMarketPrices(s, d);
      seen.add(['wood', 'food', 'pottery', 'spices'].map((g) => s.market.factors[g].toFixed(2)).join('|'));
    }
    expect(seen.size).toBeGreaterThan(3);
    for (const f of Object.values(s.market.factors)) {
      expect(f).toBeGreaterThanOrEqual(0.7);
      expect(f).toBeLessThanOrEqual(1.35);
    }
  });

  it('schickt Karawanen, handelt nach Angebot/Nachfrage und lässt sie weiterziehen', () => {
    const s = createNewGame(4242);
    run(s, 2);
    // Karawane sofort losschicken
    s.economy.nextCaravanAt = s.time.total;
    run(s, 2);
    expect(s.caravan).not.toBeNull();
    expect(s.caravan.phase).toBe('arriving');
    expect(s.caravan.offers.wood).toBeTruthy();
    expect(Object.keys(s.caravan.demands).length).toBe(3);

    let guard = 0;
    while (s.caravan && s.caravan.phase === 'arriving' && guard++ < 400) simulate(s, 1.5);
    expect(s.caravan.phase).toBe('trading');
    expect(s.stats.caravansArrived).toBe(1);
    expect(s.feed.some((f) => f.kind === 'caravan-arrived')).toBe(true);

    const c = s.caravan;
    // Kaufen: Holz
    s.res.coins = 200;
    s.res.wood = 10;
    const maxBuy = maxTradeQty(s, 'buy', 'wood');
    expect(maxBuy).toBeGreaterThanOrEqual(1);
    const q1 = quoteTrade(s, 'buy', 'wood', 1);
    const q3 = quoteTrade(s, 'buy', 'wood', 3);
    expect(q1.ok).toBe(true);
    expect(q3.total).toBeGreaterThan(q1.total * 2.5); // steigende Einkaufspreise
    const trade = executeTrade(s, 'buy', 'wood', 3);
    expect(trade.ok).toBe(true);
    expect(s.res.wood).toBe(13);
    expect(s.res.coins).toBeCloseTo(200 - q3.total, 4);
    expect(s.stats.trades).toBe(1);
    expect(s.stats.caravanUnits).toBe(3);
    // Mehr als verfügbar wird abgelehnt
    const avail = c.offers.wood.qty - c.offers.wood.traded;
    expect(quoteTrade(s, 'buy', 'wood', avail + 1).ok).toBe(false);
    // Unbekanntes Gut
    expect(quoteTrade(s, 'buy', 'gold', 1).ok).toBe(false);

    // Verkaufen: erste gesuchte Ware
    const good = Object.keys(c.demands)[0];
    s.res[good] = 10;
    const coinsBefore = s.res.coins;
    const sq = quoteTrade(s, 'sell', good, 2);
    expect(sq.ok).toBe(true);
    expect(sq.total).toBeGreaterThan(0);
    const sell = executeTrade(s, 'sell', good, 2);
    expect(sell.ok).toBe(true);
    expect(s.res[good]).toBe(8);
    expect(s.res.coins).toBeGreaterThan(coinsBefore);
    expect(s.stats.caravanUnits).toBe(5);
    expect(quoteTrade(s, 'sell', good, 50).ok).toBe(false);

    // Marktplatz verbessert die Verkaufspreise (mit Personal)
    addResidents(s, 3);
    buildComplete(s, 'marktplatz');
    run(s, 2);
    const tm = tradeModifiers(s);
    expect(tm.marketEff).toBeGreaterThan(0.5);
    expect(tm.sellBonus).toBeGreaterThan(1);

    // Karawane zieht nach Ablauf der Standzeit weiter
    guard = 0;
    while (s.caravan && s.caravan.phase === 'trading' && guard++ < 400) simulate(s, 1.5);
    expect(s.caravan.phase).toBe('leaving');
    guard = 0;
    while (s.caravan && guard++ < 900) simulate(s, 1.5);
    expect(s.caravan).toBeNull();
    expect(s.economy.nextCaravanAt).toBeGreaterThan(s.time.total);
    expect(caravanInterval(s)).toBeGreaterThan(0);
    expect(Object.keys(GOODS).length).toBeGreaterThanOrEqual(7);
  });

  it('berechnet Karawanen-Erfolge und Fortschritt beim Handeln', () => {
    const s = createNewGame(4242);
    s.res.coins = 500;
    s.economy.nextCaravanAt = s.time.total;
    spawnCaravan(s);
    s.caravan.phase = 'trading';
    s.caravan.departAt = s.time.total + CARAVAN_STAY_GM;
    const good = Object.keys(s.caravan.demands)[0];
    s.res[good] = 20;
    expect(executeTrade(s, 'sell', good, 12).ok).toBe(true);
    expect(s.achievements).toContain('erster_handel');
    expect(s.res.coins).toBeGreaterThan(500);
    expect(s.feed.some((f) => f.kind === 'trade')).toBe(true);
  });
});

describe('Zeit, Speichern, Laden, Export und Import', () => {
  it('rechnet echte Sekunden in Spielzeit um und klemmt große Zeitschritte', () => {
    const s = createNewGame(4242);
    const t0 = s.time.total;
    advance(s, 0.2, 3);
    expect(s.time.total).toBeCloseTo(t0 + 0.2 * 3 * GM_PER_REAL_SEC, 4);
    const t1 = s.time.total;
    advance(s, 5, 1); // wird auf 0,25 s geklemmt
    expect(s.time.total - t1).toBeLessThanOrEqual(0.25 * GM_PER_REAL_SEC + 1e-6);
    advance(s, 1, 0); // pausiert
    expect(s.time.total - t1).toBeLessThanOrEqual(0.25 * GM_PER_REAL_SEC + 1e-6);
    const cal = getCalendar(MINUTES_PER_DAY + 10 * 60);
    expect(cal.hour).toBe(10);
    expect(formatTime(10 * 60 + 30)).toBe('10:30');
    expect(formatDate(MINUTES_PER_DAY)).toMatch(/Tag 2/);
  });

  it('speichert, listet, lädt und löscht Spielstände', () => {
    const store = memStorage();
    const s = createNewGame(31337);
    buildComplete(s, 'gemuese', { irrigated: true });
    s.techs.push('bewaesserung');
    s.res.knowledge = 9;
    s.res.coins = 140;
    run(s, 25);

    expect(listSaves(store).map((x) => x.slot)).toEqual(SAVE_SLOTS);
    expect(listSaves(store).every((x) => x.empty)).toBe(true);
    expect(loadGame('auto', store).ok).toBe(false);

    const saved = saveGame(s, 'auto', store);
    expect(saved.ok).toBe(true);
    expect(saved.meta.seed).toBe(31337);
    expect(saved.meta.population).toBe(s.residents.length);
    expect(store.getItem(slotKey('auto'))).toBeTruthy();

    const list = listSaves(store);
    const auto = list.find((x) => x.slot === 'auto');
    expect(auto.empty).toBe(false);
    expect(auto.meta.mapName).toBe(s.mapName);
    expect(mostRecentSave(store).slot).toBe('auto');

    const loaded = loadGame('auto', store);
    expect(loaded.ok).toBe(true);
    const l = loaded.state;
    expect(l.seed).toBe(s.seed);
    expect(l.map.tiles).toEqual(s.map.tiles);
    expect(l.buildings.length).toBe(s.buildings.length);
    expect(l.residents.length).toBe(s.residents.length);
    expect(l.techs).toEqual(['bewaesserung']);
    expect(l.res.coins).toBeCloseTo(s.res.coins, 6);
    expect(l.res.water).toBeCloseTo(s.res.water, 6);
    expect(l.time.total).toBeCloseTo(s.time.total, 6);
    // Geladener Zustand ist wieder voll simulierbar
    const t = l.time.total;
    run(l, 5);
    expect(l.time.total).toBeGreaterThan(t);

    // Platz 1 mit beschädigtem Inhalt
    store.setItem(slotKey(1), '{kaputt');
    expect(loadGame(1, store).ok).toBe(false);
    expect(listSaves(store).find((x) => x.slot === 1).empty).toBe(true);
    store.setItem(slotKey(1), JSON.stringify({ app: 'oasenwerk', version: 999, state: serializeState(s) }));
    const newer = loadGame(1, store);
    expect(newer.ok).toBe(false);
    expect(newer.error).toMatch(/neueren Version/);

    saveGame(s, 2, store);
    expect(deleteSave(2, store).ok).toBe(true);
    expect(listSaves(store).find((x) => x.slot === 2).empty).toBe(true);
  });

  it('exportiert und importiert JSON-Spielstände robust', () => {
    const s = createNewGame(8080);
    buildComplete(s, 'gemuese', { irrigated: true });
    run(s, 20);
    const text = buildExport(s);
    const parsed = JSON.parse(text);
    expect(parsed.app).toBe('oasenwerk');
    expect(parsed.meta.seed).toBe(8080);
    expect(parsed.state.map.tiles.length).toBe(GRID_W * GRID_H);

    const imp = parseImport(text);
    expect(imp.ok).toBe(true);
    expect(imp.state.seed).toBe(8080);
    expect(imp.state.buildings.length).toBe(s.buildings.length);
    expect(imp.state.residents.length).toBe(s.residents.length);
    run(imp.state, 5);
    expect(imp.state.time.total).toBeGreaterThan(s.time.total);

    expect(parseImport('das ist kein json').ok).toBe(false);
    expect(parseImport('[]').ok).toBe(false);
    expect(parseImport(JSON.stringify({ app: 'anderes-spiel', state: {} })).error).toMatch(/kein OASENWERK/);
    expect(parseImport(JSON.stringify({ app: 'oasenwerk', state: { map: { w: 1, h: 1, tiles: [] } } })).ok).toBe(false);
    expect(parseImport(JSON.stringify({ app: 'oasenwerk', version: 99, state: parsed.state })).ok).toBe(false);
  });

  it('rundet Spielstände über serializeState/hydrateState verlustfrei', () => {
    const s = createNewGame(909);
    buildComplete(s, 'zelt');
    s.tutorial.step = 2;
    s.goals.index = 1;
    s.goals.completed.push({ id: 'g1', at: 500 });
    s.achievements.push('erster_bau');
    const raw = JSON.parse(JSON.stringify(serializeState(s)));
    expect(raw.version).toBe(1);
    expect(raw.derived).toBeUndefined();
    const h = hydrateState(raw);
    expect(h.buildings.map((b) => b.type).sort()).toEqual(s.buildings.map((b) => b.type).sort());
    expect(h.tutorial.step).toBe(2);
    expect(h.goals.index).toBe(1);
    expect(h.achievements).toEqual(['erster_bau']);
    expect(h.derived.wells.length).toBe(1);
    run(h, 3);
    expect(h.time.total).toBeGreaterThan(s.time.total);
  });

  it('speichert und lädt Einstellungen (Ton, Lautstärke)', () => {
    const store = memStorage();
    expect(loadSettings(store)).toEqual({ soundOn: true, volume: 0.65 });
    saveSettings({ soundOn: false, volume: 0.3 }, store);
    expect(loadSettings(store)).toEqual({ soundOn: false, volume: 0.3 });
    // Begrenzung der Lautstärke
    saveSettings({ soundOn: true, volume: 5 }, store);
    expect(loadSettings(store).volume).toBe(1);
  });

  it('begrenzt den Steuersatz und liefert stabile Einnahmen', () => {
    const s = createNewGame(4242);
    expect(setTaxRate(s, 99)).toBe(25);
    expect(setTaxRate(s, -4)).toBe(0);
    expect(setTaxRate(s, '12')).toBe(12);
    setTaxRate(s, 0);
    run(s, 30);
    const flow0 = s.flow.taxIncome;
    setTaxRate(s, 20);
    run(s, 10);
    expect(flow0).toBe(0);
    expect(s.flow.taxIncome).toBeGreaterThan(0);
    expect(s.happinessParts.find((p) => p.key === 'tax').value).toBeLessThan(0);
  });
});
