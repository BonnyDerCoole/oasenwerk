// Spieleraktionen: Bauen, Abreißen, Rückgängig, Forschung, Steuern, Tutorial

import {
  GRID_W, GRID_H, RES_NAMES, clamp, tileIndex,
} from './constants.js';
import { BUILDINGS } from './buildings.js';
import { TECH_BY_ID } from './tech.js';
import { makeBuilding, recomputeDerived, reconcilePopulation } from './state.js';
import { pushFeed } from './feed.js';
import { checkProgress } from './progress.js';

export function canAfford(state, cost) {
  const missing = [];
  for (const [k, v] of Object.entries(cost ?? {})) {
    if ((state.res[k] ?? 0) + 1e-9 < v) missing.push({ key: k, need: v - (state.res[k] ?? 0), name: RES_NAMES[k] ?? k });
  }
  return { ok: missing.length === 0, missing };
}

export function canPlace(state, type, x, y) {
  const def = BUILDINGS[type];
  if (!def) return { ok: false, code: 'unknown', reason: 'Unbekanntes Gebäude.' };
  if (def.unlock && !state.techs.includes(def.unlock)) {
    const t = TECH_BY_ID[def.unlock];
    return { ok: false, code: 'locked', reason: `Erst Technologie »${t?.name ?? def.unlock}« erforschen.` };
  }
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x + def.size[0] > GRID_W || y + def.size[1] > GRID_H) {
    return { ok: false, code: 'bounds', reason: 'Außerhalb der Karte.' };
  }
  const derived = state.derived;
  for (let dy = 0; dy < def.size[1]; dy++) {
    for (let dx = 0; dx < def.size[0]; dx++) {
      const tx = x + dx;
      const ty = y + dy;
      const idx = tileIndex(tx, ty, state.map.w);
      const tile = state.map.tiles[idx];
      if (!tile) return { ok: false, code: 'bounds', reason: 'Außerhalb der Karte.' };
      if (tile.t === 'water') return { ok: false, code: 'water', reason: 'Auf Wasser kann nicht gebaut werden.' };
      if (tile.t === 'rock') return { ok: false, code: 'rock', reason: 'Auf Fels kann nicht gebaut werden.' };
      if (derived?.occupied?.has(idx)) return { ok: false, code: 'occupied', reason: 'Das Feld ist bereits belegt.' };
      if (def.requiresClay && tile.t !== 'clay') {
        return { ok: false, code: 'terrain', reason: 'Eine Lehmgrube braucht ein Lehmvorkommen (dunkler Fleck im Sand).' };
      }
    }
  }
  return { ok: true };
}

export function anchorForTile(type, tile) {
  const def = BUILDINGS[type];
  const w = def.size[0];
  const h = def.size[1];
  return {
    x: clamp(tile.x - Math.floor((w - 1) / 2), 0, GRID_W - w),
    y: clamp(tile.y - Math.floor((h - 1) / 2), 0, GRID_H - h),
  };
}

export function wouldCanalConnect(state, x, y) {
  if (!state.derived) return false;
  const W = state.map.w;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= W || ny >= state.map.h) continue;
    const id = state.derived.occupied.get(ny * W + nx);
    if (id == null) continue;
    const b = state.buildings.find((bb) => bb.id === id);
    if (!b || !b.complete) continue;
    if (b.type === 'brunnen') return true;
    if (b.type === 'wassergraben' && b.runtime?.activeCanal) return true;
  }
  return false;
}

// Vorschau der Bewässerung inklusive geplantem Gebäude
export function previewIrrigationTiles(state, type, ox, oy) {
  const base = new Set(state.derived?.irrigatedSet ?? []);
  const W = state.map.w;
  const H = state.map.h;
  const def = BUILDINGS[type];
  if (!def) return base;

  if (type === 'brunnen') {
    for (let y = oy - 2; y <= oy + 2; y++) for (let x = ox - 2; x <= ox + 2; x++) if (x >= 0 && y >= 0 && x < W && y < H) base.add(y * W + x);
    return base;
  }
  if (type !== 'wassergraben') return base;

  // Netzwerk mit hypothetischem Graben neu berechnen
  const maxDist = 6 + (state.techs.includes('bewaesserung') ? 3 : 0);
  const hypot = { id: -999, type: 'wassergraben', x: ox, y: oy, complete: true };
  const canals = [];
  for (const b of state.buildings) if (b.complete && b.type === 'wassergraben') canals.push(b);
  canals.push(hypot);
  const canalByTile = new Map(canals.map((c) => [c.y * W + c.x, c]));
  const dist = new Map();
  const queue = [];
  for (const c of canals) {
    let adjWell = false;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = c.x + dx;
      const ny = c.y + dy;
      const bid = state.derived.occupied.get(ny * W + nx);
      if (bid == null) continue;
      const nb = state.buildings.find((b) => b.id === bid);
      if (nb && nb.complete && nb.type === 'brunnen') { adjWell = true; break; }
    }
    if (adjWell) { dist.set(c.id, 1); queue.push(c); }
  }
  const active = new Set();
  while (queue.length) {
    const c = queue.shift();
    const d = dist.get(c.id);
    active.add(c.id);
    if (d >= maxDist) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = c.x + dx;
      const ny = c.y + dy;
      const next = canalByTile.get(ny * W + nx);
      if (next && !dist.has(next.id)) { dist.set(next.id, d + 1); queue.push(next); }
    }
  }
  for (const c of canals) {
    if (!active.has(c.id)) continue;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const x = c.x + dx;
        const y = c.y + dy;
        if (x >= 0 && y >= 0 && x < W && y < H) base.add(y * W + x);
      }
    }
  }
  return base;
}

export function buildPreview(state, type, tile) {
  const def = BUILDINGS[type];
  if (!def) return null;
  const { x: ox, y: oy } = anchorForTile(type, tile);
  const place = canPlace(state, type, ox, oy);
  const afford = canAfford(state, def.cost);
  let note = '';
  let connected = null;
  if (type === 'wassergraben') {
    connected = wouldCanalConnect(state, ox, oy);
    if (!connected) note = 'Noch nicht an einen Brunnen angeschlossen.';
  }
  if (type === 'lehmgrube' && place.ok) note = 'Lehmvorkommen gefunden.';
  if (type === 'brunnen' && place.ok && state.derived.wells.length > 0) note = '';
  const ok = place.ok && afford.ok;
  let reason = '';
  if (!place.ok) reason = place.reason;
  else if (!afford.ok) reason = `Zu wenig ${afford.missing.map((m) => m.name).join(' & ')}.`;
  return { type, ox, oy, w: def.size[0], h: def.size[1], ok, reason, note, connected, place, afford, def };
}

export function placeBuilding(state, type, ox, oy, opts = {}) {
  const def = BUILDINGS[type];
  if (!def) return { ok: false, error: 'Unbekanntes Gebäude.' };
  const check = canPlace(state, type, ox, oy);
  if (!check.ok) return { ok: false, error: check.reason, code: check.code };
  if (!opts.free) {
    const afford = canAfford(state, def.cost);
    if (!afford.ok) return { ok: false, error: `Zu wenig ${afford.missing.map((m) => m.name).join(' & ')}.`, code: 'cost' };
    for (const [k, v] of Object.entries(def.cost)) state.res[k] = (state.res[k] ?? 0) - v;
  }
  const b = makeBuilding(state, type, ox, oy, { complete: !!opts.complete, starter: false });
  if (opts.complete) {
    b.built = 1;
    b.health = def.mode === 'plant' ? 100 : undefined;
    b.runtime.status = 'Bereit';
  }
  state.buildings.push(b);
  state.dirty = true;
  recomputeDerived(state);
  if (!opts.free && !opts.noUndo) {
    state.undoStack.push({ kind: 'place', buildingId: b.id, cost: { ...def.cost }, at: state.time.total });
    if (state.undoStack.length > 30) state.undoStack.shift();
  }
  return { ok: true, building: b };
}

export function refundFor(def) {
  const refund = {};
  for (const [k, v] of Object.entries(def.cost ?? {})) {
    const r = Math.floor(v * 0.5);
    if (r > 0) refund[k] = r;
  }
  return refund;
}

function addRefund(state, refund, full = false) {
  const applied = {};
  for (const [k, v] of Object.entries(refund)) {
    const cur = state.res[k] ?? 0;
    if (k === 'coins' || k === 'knowledge') {
      state.res[k] = cur + v;
      applied[k] = v;
    } else {
      const cap = k === 'water' ? state.derived.waterCap : state.derived.goodsCap;
      const next = Math.min(cap, cur + v);
      applied[k] = next - cur;
      state.res[k] = next;
    }
  }
  state.stats.maxCoins = Math.max(state.stats.maxCoins ?? 0, state.res.coins);
  return applied;
}

export function demolishBuilding(state, id) {
  const idx = state.buildings.findIndex((b) => b.id === id);
  if (idx < 0) return { ok: false, error: 'Gebäude nicht gefunden.' };
  const b = state.buildings[idx];
  const def = BUILDINGS[b.type];
  const refund = refundFor(def);
  state.buildings.splice(idx, 1);
  state.undoStack = state.undoStack.filter((u) => u.buildingId !== id);
  state.stats.demolished = (state.stats.demolished ?? 0) + 1;
  state.dirty = true;
  recomputeDerived(state);
  reconcilePopulation(state);
  const applied = addRefund(state, refund);
  const parts = Object.entries(applied).filter(([, v]) => v > 0).map(([k, v]) => `+${v} ${RES_NAMES[k] ?? k}`);
  pushFeed(state, {
    title: `${def.name} abgerissen`,
    text: parts.length ? `Rückerstattung: ${parts.join(' · ')}` : 'Das Feld ist wieder frei.',
    tone: 'info', kind: 'demolish', icon: 'hammer',
  });
  checkProgress(state);
  return { ok: true, refund: applied };
}

export function undoLastBuild(state) {
  if (!Array.isArray(state.undoStack)) state.undoStack = [];
  while (state.undoStack.length) {
    const entry = state.undoStack.pop();
    const idx = state.buildings.findIndex((b) => b.id === entry.buildingId);
    if (idx < 0) continue;
    const b = state.buildings[idx];
    const def = BUILDINGS[b.type];
    state.buildings.splice(idx, 1);
    state.dirty = true;
    recomputeDerived(state);
    reconcilePopulation(state);
    const applied = addRefund(state, entry.cost ?? def.cost, true);
    checkProgress(state);
    return { ok: true, building: b, refund: applied };
  }
  return { ok: false, error: 'Nichts zum Rückgängigmachen.' };
}

export function canResearch(state, tech) {
  if (typeof tech === 'string') tech = TECH_BY_ID[tech];
  if (!tech || !tech.cost) return { ok: false, state: 'locked', reason: 'Unbekannte Technologie.' };
  if (state.techs.includes(tech.id)) return { ok: false, state: 'done', reason: 'Bereits erforscht.' };
  const missingReq = (tech.requires ?? []).filter((r) => !state.techs.includes(r));
  if (missingReq.length) {
    const names = missingReq.map((r) => TECH_BY_ID[r]?.name ?? r).join(', ');
    return { ok: false, state: 'locked', reason: `Benötigt: ${names}` };
  }
  const lackingK = (tech.cost.knowledge ?? 0) - (state.res.knowledge ?? 0);
  const lackingC = (tech.cost.coins ?? 0) - (state.res.coins ?? 0);
  if (lackingK > 0.001 || lackingC > 0.001) {
    const parts = [];
    if (lackingK > 0.001) parts.push(`${Math.ceil(lackingK)} Wissen`);
    if (lackingC > 0.001) parts.push(`${Math.ceil(lackingC)} Münzen`);
    return { ok: false, state: 'poor', reason: `Es fehlen ${parts.join(' und ')}.` };
  }
  return { ok: true, state: 'available', reason: '' };
}

export function buyTech(state, techId) {
  const tech = TECH_BY_ID[techId];
  const chk = canResearch(state, tech);
  if (!chk.ok) return { ok: false, error: chk.reason };
  state.res.knowledge = (state.res.knowledge ?? 0) - (tech.cost.knowledge ?? 0);
  state.res.coins = Math.round(((state.res.coins ?? 0) - (tech.cost.coins ?? 0)) * 10) / 10;
  state.techs.push(techId);
  state.dirty = true;
  recomputeDerived(state);
  const unlocks = (tech.unlocks ?? []).map((u) => BUILDINGS[u]?.name).filter(Boolean);
  pushFeed(state, {
    title: `Technologie erforscht: ${tech.name}`,
    text: unlocks.length ? `Neu verfügbar: ${unlocks.join(', ')}.` : tech.effects[0],
    tone: 'success', kind: 'tech', icon: tech.icon,
  });
  checkProgress(state);
  return { ok: true, tech, unlocks };
}

export function setTaxRate(state, rate) {
  const v = clamp(Math.round(Number(rate) || 0), 0, 25);
  state.economy.taxRate = v;
  return v;
}

export function skipTutorial(state) {
  if (state.tutorial.done || state.tutorial.skipped) return;
  state.tutorial.skipped = true;
  state.tutorial.done = true;
  pushFeed(state, {
    title: 'Tutorial übersprungen',
    text: 'Die Aufträge im Auftragsbuch zeigen dir weiterhin den Weg.',
    tone: 'info', kind: 'tutorial', icon: 'scroll',
  });
}

export function markTutorialAction(state, stepId) {
  if (state.tutorial.done || state.tutorial.skipped) return;
  if (stepId === 'camera') {
    state.stats.cameraMoved = true;
    checkProgress(state);
  }
}
