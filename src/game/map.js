// Prozedurale Wüstenkarte mit Start-Oase, Dünen, Fels und Lehmvorkommen

import { GRID_W, GRID_H, MAP_NAMES, tileIndex } from './constants.js';
import { mulberry32, normalizeSeed, hashSeed } from './rng.js';

function makeNoise(rng, size = 64) {
  const lattice = new Float32Array(size * size);
  for (let i = 0; i < lattice.length; i++) lattice[i] = rng();
  return function sample(x, y) {
    const xf = ((x % size) + size) % size;
    const yf = ((y % size) + size) % size;
    const x0 = Math.floor(xf);
    const y0 = Math.floor(yf);
    const x1 = (x0 + 1) % size;
    const y1 = (y0 + 1) % size;
    let tx = xf - x0;
    let ty = yf - y0;
    tx = tx * tx * (3 - 2 * tx);
    ty = ty * ty * (3 - 2 * ty);
    const a = lattice[y0 * size + x0];
    const b = lattice[y0 * size + x1];
    const c = lattice[y1 * size + x0];
    const d = lattice[y1 * size + x1];
    return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
  };
}

function freeTerrain(tile) {
  return tile && tile.t !== 'water' && tile.t !== 'rock';
}

function starterPlan(tiles, cx, cy) {
  const at = (x, y) => (x < 0 || y < 0 || x >= GRID_W || y >= GRID_H ? null : tiles[y * GRID_W + x]);
  const occupied = new Set();
  const key = (p) => p.y * GRID_W + p.x;
  const scoreSort = (list) => list.sort((a, b) => a.score - b.score || a.y - b.y || a.x - b.x);

  // 1. Brunnen nahe der Ostseite des Teichs
  let candidates = [];
  for (let y = cy - 5; y <= cy + 5; y++) {
    for (let x = cx - 5; x <= cx + 5; x++) {
      const t = at(x, y);
      if (!freeTerrain(t) || t.t === 'clay') continue;
      const d = Math.max(Math.abs(x - cx), Math.abs(y - cy));
      if (d < 2) continue;
      let freeNeighbors = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (freeTerrain(at(x + dx, y + dy))) freeNeighbors++;
      if (freeNeighbors < 2) continue;
      const score = Math.abs(x - (cx + 2.7)) + Math.abs(y - (cy + 0.2)) + (t.t === 'fertile' ? -0.2 : 0);
      candidates.push({ x, y, score });
    }
  }
  scoreSort(candidates);
  let well = candidates[0] ? { x: candidates[0].x, y: candidates[0].y } : { x: Math.min(GRID_W - 3, cx + 3), y: cy };
  // Notfalls ein freies Feld erzwingen
  if (!freeTerrain(at(well.x, well.y))) {
    const t = at(well.x, well.y);
    tiles[tileIndex(well.x, well.y)] = { t: 'fertile', e: 0, v: 1, h: t?.h ?? 0 };
  }
  occupied.add(key(well));

  // 2. Lehmhaus in der Nähe des Brunnens
  candidates = [];
  for (let y = cy - 5; y <= cy + 6; y++) {
    for (let x = cx - 5; x <= cx + 6; x++) {
      const t = at(x, y);
      if (!freeTerrain(t) || occupied.has(y * GRID_W + x)) continue;
      const d = Math.max(Math.abs(x - cx), Math.abs(y - cy));
      if (d < 2) continue;
      const score = Math.abs(x - (well.x + 1.3)) + Math.abs(y - (well.y + 2.3)) + (t.t === 'clay' ? 2 : 0);
      candidates.push({ x, y, score });
    }
  }
  scoreSort(candidates);
  const home = candidates[0] ? { x: candidates[0].x, y: candidates[0].y } : { x: well.x + 1, y: well.y + 1 };
  occupied.add(key(home));

  // 3. Zwei Dattelpalmen in Brunnenreichweite
  const palms = [];
  const palmTargets = [
    { x: cx + 0.8, y: cy - 1.8 },
    { x: cx + 1.0, y: cy + 2.2 },
  ];
  const allPalms = [];
  for (let y = cy - 5; y <= cy + 5; y++) {
    for (let x = cx - 5; x <= cx + 5; x++) {
      const t = at(x, y);
      if (!freeTerrain(t)) continue;
      let nearWater = false;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (at(x + dx, y + dy)?.t === 'water') nearWater = true;
      allPalms.push({ x, y, t, nearWater, inRange: Math.max(Math.abs(x - well.x), Math.abs(y - well.y)) <= 2 });
    }
  }
  for (const target of palmTargets) {
    const list = allPalms
      .filter((p) => !occupied.has(p.y * GRID_W + p.x) && p.inRange)
      .map((p) => ({ ...p, score: Math.abs(p.x - target.x) + Math.abs(p.y - target.y) + (p.nearWater ? -0.5 : 0) + (p.t === 'clay' ? 2 : 0) }));
    scoreSort(list);
    let pick = list[0];
    if (!pick) {
      const fallback = allPalms
        .filter((p) => !occupied.has(p.y * GRID_W + p.x))
        .map((p) => ({ ...p, score: Math.abs(p.x - target.x) + Math.abs(p.y - target.y) + (p.nearWater ? -0.5 : 0) }))
        .sort((a, b) => a.score - b.score);
      pick = fallback[0];
    }
    if (pick) {
      palms.push({ x: pick.x, y: pick.y });
      occupied.add(pick.y * GRID_W + pick.x);
    }
  }

  // 4. Oasen-Deko am Wasser
  candidates = [];
  for (let y = cy - 6; y <= cy + 6; y++) {
    for (let x = cx - 6; x <= cx + 6; x++) {
      const t = at(x, y);
      if (!freeTerrain(t) || occupied.has(y * GRID_W + x)) continue;
      let nearWater = false;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
        if (at(x + dx, y + dy)?.t === 'water') nearWater = true;
      }
      if (!nearWater) continue;
      const score = Math.abs(x - (cx + 1.2)) + Math.abs(y - (cy + 2.4));
      candidates.push({ x, y, score });
    }
  }
  scoreSort(candidates);
  const deco = candidates[0] ? { x: candidates[0].x, y: candidates[0].y } : null;
  if (deco) occupied.add(key(deco));

  return { cx, cy, well, home, palms, deco };
}

export function generateWorld(seedInput) {
  const seed = normalizeSeed(seedInput);
  const rng = mulberry32((seed ^ 0x5f3759df) >>> 0);
  const nDune = makeNoise(rng);
  const nRock = makeNoise(rng);
  const nOasis = makeNoise(rng);
  const nClay = makeNoise(rng);

  const cx = 19 + Math.floor(rng() * 3);
  const cy = 19 + Math.floor(rng() * 3);
  const rx = 2.5 + rng() * 0.55;
  const ry = 2.1 + rng() * 0.4;

  const clayCenters = [];
  const baseAngle = rng() * Math.PI * 2;
  const c0dist = 6.7 + rng() * 1.1;
  clayCenters.push({ x: cx + Math.cos(baseAngle) * c0dist, y: cy + Math.sin(baseAngle) * c0dist, r: 1.65 + rng() * 0.35 });
  for (let i = 1; i < 4; i++) {
    const a = baseAngle + 1.55 * i + rng() * 0.6;
    const d = 9 + rng() * 8;
    clayCenters.push({ x: cx + Math.cos(a) * d, y: cy + Math.sin(a) * d, r: 1.5 + rng() * 0.55 });
  }

  const tiles = new Array(GRID_W * GRID_H);
  let waterCount = 0;
  let clayCount = 0;

  for (let y = 0; y < GRID_H; y++) {
    for (let x = 0; x < GRID_W; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.hypot(dx, dy);
      const v = Math.floor(rng() * 4);
      let t = 'sand';
      let e = 0;
      let h = 0;

      // Dünen aus zwei Noise-Schichten
      const dn = nDune(x * 0.17, y * 0.17) * 0.65 + nDune(x * 0.34 + 11, y * 0.34 + 7) * 0.35;
      if (dn > 0.6 && dist > 4.4) {
        t = 'dune';
        h = Math.min(1, Math.max(0, (dn - 0.6) / 0.16));
        e = h > 0.55 ? 2 : 1;
      }
      // Felsgruppen weiter draußen
      const rn = nRock(x * 0.19 + 3, y * 0.19 + 9) * 0.7 + nRock(x * 0.42 + 19, y * 0.42 + 4) * 0.3;
      if (rn > 0.74 && dist > 8.5) {
        t = 'rock';
        e = 1;
        h = Math.min(1, (rn - 0.74) / 0.16);
      }
      // Lehmvorkommen
      for (const c of clayCenters) {
        const cd = Math.hypot(x - c.x, y - c.y) + (nClay(x * 0.55, y * 0.55) - 0.5) * 1.15;
        if (cd < c.r && t !== 'rock') {
          t = 'clay';
          e = 0;
          h = 0;
          break;
        }
      }

      // Oase: Teich und fruchtbarer Ring
      const od = Math.sqrt((dx / rx) ** 2 + (dy / ry) ** 2) + (nOasis(x * 0.4, y * 0.4) - 0.5) * 0.32;
      if (od < 0.95) {
        t = 'water';
        e = 0;
        h = 0;
        waterCount++;
      } else if (od < 1.72) {
        if (t !== 'clay') {
          t = 'fertile';
          e = 0;
          h = 0;
        }
      } else if (dist < 4.2 && t === 'rock') {
        t = 'dune';
        e = 1;
        h = 0.4;
      }

      if (t === 'clay') clayCount++;
      tiles[y * GRID_W + x] = { t, e, v, h: Math.round(h * 100) / 100 };
    }
  }

  // Sicherstellen, dass genug Wasser und Lehm vorhanden sind
  if (waterCount < 6) {
    for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1]]) {
      const x = cx + dx;
      const y = cy + dy;
      tiles[y * GRID_W + x] = { t: 'water', e: 0, v: (dx + dy + 8) % 4, h: 0 };
    }
  }
  if (clayCount < 5) {
    for (const c of clayCenters) {
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1], [1, 1]]) {
        const x = Math.round(c.x + dx);
        const y = Math.round(c.y + dy);
        if (x > 1 && y > 1 && x < GRID_W - 2 && y < GRID_H - 2) {
          const cur = tiles[y * GRID_W + x];
          if (cur.t !== 'water' && cur.t !== 'fertile' && Math.hypot(x - cx, y - cy) > 5.5) tiles[y * GRID_W + x] = { t: 'clay', e: 0, v: (dx + dy + 8) % 4, h: 0 };
        }
      }
    }
  }

  const plan = starterPlan(tiles, cx, cy);
  const name = MAP_NAMES[seed % MAP_NAMES.length];
  return {
    seed,
    name,
    map: { w: GRID_W, h: GRID_H, tiles, cx, cy },
    starterPlan: plan,
    rngState: (hashSeed(seed) ^ 0x9e3779b9) | 0,
  };
}

export function countTerrain(map, type) {
  let n = 0;
  for (const t of map.tiles) if (t.t === type) n++;
  return n;
}
