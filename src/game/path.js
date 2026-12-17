// Wegfindung, Zugangsfelder und Bewegung auf dem Raster

import { GRID_W, GRID_H, tileIndex, inBounds, chebyshev } from './constants.js';

export function tileAt(state, x, y) {
  if (!inBounds(x, y, state.map.w, state.map.h)) return null;
  return state.map.tiles[y * state.map.w + x];
}

export function isFreeTerrain(state, x, y) {
  const t = tileAt(state, x, y);
  return !!t && t.t !== 'water' && t.t !== 'rock';
}

export function buildingAt(state, x, y) {
  if (!state.derived?.occupied || !inBounds(x, y, state.map.w, state.map.h)) return null;
  const id = state.derived.occupied.get(y * state.map.w + x);
  if (id == null) return null;
  return state.buildings.find((b) => b.id === id) ?? null;
}

export function isWalkable(state, x, y) {
  if (!isFreeTerrain(state, x, y)) return false;
  if (!state.derived?.occupied) return true;
  return !state.derived.occupied.has(y * state.map.w + x);
}

// Freie Felder rund um ein Gebäude (8er-Ring), auf denen Bewohner stehen können
export function getAccessTiles(state, b) {
  const list = [];
  for (let y = b.y - 1; y <= b.y + b.h; y++) {
    for (let x = b.x - 1; x <= b.x + b.w; x++) {
      if (x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h) continue;
      if (isWalkable(state, x, y)) list.push({ x, y });
    }
  }
  return list;
}

export function pickAccessTile(state, b, seed = 0) {
  const tiles = getAccessTiles(state, b);
  if (!tiles.length) {
    const cx = b.x + Math.floor((b.w - 1) / 2);
    const cy = b.y + Math.floor((b.h - 1) / 2);
    return { x: cx, y: cy };
  }
  return tiles[Math.abs(seed) % tiles.length];
}

// A*-Wegfindung (4 Nachbarn). Startfelder dürfen belegt sein, Zielfelder nicht.
export function findPath(state, start, goal) {
  const W = state.map.w;
  const H = state.map.h;
  const sx = start.x;
  const sy = start.y;
  const gx = goal.x;
  const gy = goal.y;
  if (!inBounds(sx, sy, W, H) || !inBounds(gx, gy, W, H)) return null;
  if (sx === gx && sy === gy) return [[sx, sy]];

  const startKey = sy * W + sx;
  const goalKey = gy * W + gx;
  const open = [{ x: sx, y: sy, key: startKey, g: 0, f: Math.abs(gx - sx) + Math.abs(gy - sy) }];
  const gScore = new Map([[startKey, 0]]);
  const came = new Map();
  const closed = new Set();
  const occupied = state.derived?.occupied;

  const blocked = (x, y) => {
    if (!inBounds(x, y, W, H)) return true;
    const t = state.map.tiles[y * W + x];
    if (!t || t.t === 'water' || t.t === 'rock') return true;
    const k = y * W + x;
    if (k === goalKey) return false;
    return occupied ? occupied.has(k) : false;
  };

  let guard = 0;
  while (open.length && guard++ < 5000) {
    let bestIdx = 0;
    for (let i = 1; i < open.length; i++) {
      if (open[i].f < open[bestIdx].f || (open[i].f === open[bestIdx].f && open[i].g < open[bestIdx].g)) bestIdx = i;
    }
    const cur = open.splice(bestIdx, 1)[0];
    if (cur.key === goalKey) {
      const path = [];
      let k = goalKey;
      while (k !== undefined) {
        path.push([k % W, Math.floor(k / W)]);
        k = came.get(k);
      }
      path.reverse();
      return path;
    }
    if (closed.has(cur.key)) continue;
    closed.add(cur.key);
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (const [dx, dy] of dirs) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (blocked(nx, ny)) continue;
      const nk = ny * W + nx;
      if (closed.has(nk)) continue;
      const ng = cur.g + 1;
      if (gScore.has(nk) && ng >= gScore.get(nk)) continue;
      gScore.set(nk, ng);
      came.set(nk, cur.key);
      open.push({ x: nx, y: ny, key: nk, g: ng, f: ng + Math.abs(gx - nx) + Math.abs(gy - ny) });
    }
  }
  return null;
}

// Bewegt eine Entität (x, y, path, idx) entlang ihres Pfades. Gibt true zurück, wenn sie angekommen ist.
export function advanceAlongPath(entity, distance) {
  if (!entity.path || entity.idx >= entity.path.length) return true;
  let remaining = distance;
  let guard = 0;
  while (remaining > 1e-9 && entity.idx < entity.path.length && guard++ < 64) {
    const next = entity.path[entity.idx];
    const dx = next[0] - entity.x;
    const dy = next[1] - entity.y;
    const d = Math.hypot(dx, dy);
    if (d <= remaining) {
      entity.x = next[0];
      entity.y = next[1];
      remaining -= d;
      entity.idx++;
    } else {
      entity.x += (dx / d) * remaining;
      entity.y += (dy / d) * remaining;
      remaining = 0;
    }
  }
  return entity.idx >= entity.path.length;
}

// Sucht ein freies Feld in der Nähe (für Karawanen-Ziele, Freizeitziele usw.)
export function freeTileNear(state, tx, ty, maxRadius = 4, preferWater = false) {
  let best = null;
  for (let r = 0; r <= maxRadius; r++) {
    const candidates = [];
    for (let y = Math.max(0, Math.floor(ty - r)); y <= Math.min(state.map.h - 1, Math.ceil(ty + r)); y++) {
      for (let x = Math.max(0, Math.floor(tx - r)); x <= Math.min(state.map.w - 1, Math.ceil(tx + r)); x++) {
        if (chebyshev(x, y, Math.round(tx), Math.round(ty)) > r) continue;
        if (!isWalkable(state, x, y)) continue;
        let score = Math.hypot(x - tx, y - ty);
        if (preferWater) {
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
            if (tileAt(state, x + dx, y + dy)?.t === 'water') { score -= 1.2; break; }
          }
        }
        candidates.push({ x, y, score });
      }
    }
    if (candidates.length) {
      candidates.sort((a, b) => a.score - b.score || a.y - b.y || a.x - b.x);
      best = candidates[0];
      break;
    }
  }
  return best;
}

export { GRID_W, GRID_H, tileIndex };
