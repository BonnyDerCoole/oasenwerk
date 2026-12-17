// Alle Sprites und Illustrationen werden hier im Code gezeichnet (Canvas 2D, Riso-Optik).

import { C } from './palette.js';
import { BUILDINGS } from '../game/buildings.js';

// ---------- kleine Zeichenhelfer ----------

function poly(ctx, pts, fill, stroke, lw = 1) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
}

function strokePoly(ctx, pts, color, lw = 2, cap = 'round') {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.lineCap = cap;
  ctx.lineJoin = 'round';
  ctx.stroke();
}

function ellipse(ctx, cx, cy, rx, ry, fill, rot = 0, stroke, lw = 1) {
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, rot, 0, Math.PI * 2);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
}

function rrect(ctx, x, y, w, h, r, fill, stroke, lw = 1) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
}

function line(ctx, x1, y1, x2, y2, color, lw = 2, cap = 'round') {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.lineCap = cap;
  ctx.stroke();
}

function dot(ctx, x, y, r, color) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

function isoPt(u, v, z = 0) {
  return [(u - v) * 36, (u + v) * 18 - z];
}

// Quader in Kachelkoordinaten (u,v relativ zur Mitte, Höhe in Pixeln)
function geomBox(cu, cv, hu, hv, z, h) {
  const T = isoPt(cu - hu, cv - hv, z);
  const R = isoPt(cu + hu, cv - hv, z);
  const B = isoPt(cu + hu, cv + hv, z);
  const L = isoPt(cu - hu, cv + hv, z);
  return {
    T, R, B, L,
    Tt: [T[0], T[1] - h], Rt: [R[0], R[1] - h], Bt: [B[0], B[1] - h], Lt: [L[0], L[1] - h],
  };
}

function drawBox(ctx, cu, cv, hu, hv, z, h, cols) {
  const g = geomBox(cu, cv, hu, hv, z, h);
  poly(ctx, [g.L, g.B, g.Bt, g.Lt], cols.left);
  poly(ctx, [g.B, g.R, g.Rt, g.Bt], cols.right);
  poly(ctx, [g.Tt, g.Rt, g.Bt, g.Lt], cols.top);
  if (cols.edge) strokePoly(ctx, [g.Lt, g.Bt, g.Rt], cols.edge, 1.4);
  return g;
}

// Rechteck auf einer Fassade (A→B an der Basis, z nach oben)
function quadZ(ctx, A, B, t0, t1, z0, z1, fill) {
  const p = (t, z) => [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t - z];
  poly(ctx, [p(t0, z1), p(t1, z1), p(t1, z0), p(t0, z0)], fill);
}

// Bogenförmige Öffnung auf einer Fassade
function faceArch(ctx, A, B, t0, t1, h, arcH, fill, steps = 8) {
  const p = (t, z) => [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t - z];
  const pts = [p(t0, 0), p(t1, 0), p(t1, h - arcH)];
  for (let i = 1; i < steps; i++) {
    const f = i / steps;
    const t = t1 - (t1 - t0) * f;
    const bump = Math.sin(Math.PI * f) * arcH;
    pts.push(p(t, h - arcH + bump));
  }
  pts.push(p(t0, h - arcH));
  poly(ctx, pts, fill);
}

function diamond(ctx, cx, cy, hw, hh, fill, stroke, lw = 1) {
  poly(ctx, [[cx, cy - hh], [cx + hw, cy], [cx, cy + hh], [cx - hw, cy]], fill, stroke, lw);
}

function groundShadow(ctx, halfW, halfH, dx = 7, dy = 6, alpha = 0.18) {
  ctx.save();
  ctx.globalAlpha = alpha;
  diamond(ctx, dx, dy, halfW * 0.92, halfH * 0.95, C.ink);
  ctx.restore();
}

function drawCylinder(ctx, cx, baseY, rx, ry, h, left, right, top) {
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(cx, baseY, rx, ry, 0, 0, Math.PI);
  ctx.lineTo(cx - rx, baseY - h);
  ctx.lineTo(cx + rx, baseY - h);
  ctx.lineTo(cx + rx, baseY);
  ctx.closePath();
  ctx.clip();
  ctx.fillStyle = right;
  ctx.fillRect(cx - rx - 1, baseY - h - ry - 2, rx * 2 + 2, h + ry * 2 + 4);
  ctx.fillStyle = left;
  ctx.fillRect(cx - rx - 1, baseY - h - ry - 2, rx, h + ry * 2 + 4);
  ctx.restore();
  ellipse(ctx, cx, baseY - h, rx, ry, top);
}

function drawPot(ctx, x, y, s, color, rimColor = C.creamLight) {
  // kleiner Amphoren-Krug, Fuß bei (x,y)
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ellipse(ctx, 2.5, 0.5, 7, 2.6, 'rgba(31,36,71,0.16)');
  ctx.beginPath();
  ctx.moveTo(-2.5, 0);
  ctx.quadraticCurveTo(-8.5, -6, -7, -14);
  ctx.lineTo(-4, -18);
  ctx.lineTo(4, -18);
  ctx.lineTo(7, -14);
  ctx.quadraticCurveTo(8.5, -6, 2.5, 0);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.fillStyle = rimColor;
  ctx.fillRect(-5.2, -20, 10.4, 3.4);
  ctx.fillStyle = 'rgba(31,36,71,0.18)';
  ctx.fillRect(2.2, -16, 3.2, 14);
  ctx.restore();
}

function drawStall(ctx, cx, cy, s, awning, stripe) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  // Pfosten
  line(ctx, -20, 4, -20, -40, C.woodDark, 3.5);
  line(ctx, 20, 4, 20, -40, C.woodDark, 3.5);
  // Theke
  rrect(ctx, -24, -13, 48, 18, 2, C.woodLight);
  rrect(ctx, 12, -13, 12, 18, 2, C.wood);
  rrect(ctx, -27, -16, 54, 5, 2, C.creamLight);
  // Waren
  ellipse(ctx, -12, -17, 6, 3, C.sun);
  ellipse(ctx, 2, -17, 6, 3, C.terraLight);
  ellipse(ctx, 14, -17, 5, 3, C.oliveLight);
  // Markise
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-30, -38);
  ctx.lineTo(0, -52);
  ctx.lineTo(30, -38);
  ctx.lineTo(0, -26);
  ctx.closePath();
  ctx.clip();
  ctx.fillStyle = C.creamLight;
  ctx.fillRect(-32, -56, 64, 34);
  ctx.fillStyle = awning;
  for (let x = -32; x < 34; x += 14) ctx.fillRect(x, -56, 7, 34);
  ctx.restore();
  // Markisenkante
  poly(ctx, [[-30, -38], [0, -26], [30, -38], [30, -33], [0, -21], [-30, -33]], stripe);
  ctx.restore();
}

function drawDome(ctx, cx, baseY, rx, ry, height, left, right, band = null) {
  // Kuppel: untere Hälfte als Ellipsenbogen
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx - rx, baseY);
  ctx.bezierCurveTo(cx - rx, baseY - height * 0.9, cx - rx * 0.45, baseY - height, cx, baseY - height);
  ctx.bezierCurveTo(cx + rx * 0.45, baseY - height, cx + rx, baseY - height * 0.9, cx + rx, baseY);
  ctx.quadraticCurveTo(cx, baseY + ry, cx - rx, baseY);
  ctx.closePath();
  ctx.fillStyle = right;
  ctx.fill();
  ctx.clip();
  ctx.fillStyle = left;
  ctx.fillRect(cx - rx - 2, baseY - height - 4, rx * 0.72, height + ry + 8);
  if (band) {
    ctx.fillStyle = band;
    ctx.fillRect(cx - rx, baseY - 5, rx * 2, 6);
  }
  ctx.restore();
  // Rippen
  ctx.strokeStyle = 'rgba(255,248,234,0.55)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(cx, baseY - height + 1);
  ctx.quadraticCurveTo(cx - rx * 0.55, baseY - height * 0.62, cx - rx * 0.72, baseY - 2);
  ctx.moveTo(cx, baseY - height + 1);
  ctx.quadraticCurveTo(cx + rx * 0.42, baseY - height * 0.6, cx + rx * 0.55, baseY - 2);
  ctx.stroke();
}

// ---------- Terrain-Kacheln ----------

function diamondPath(ctx, hw = 36, hh = 18, oy = 0) {
  ctx.beginPath();
  ctx.moveTo(0, -hh + oy);
  ctx.lineTo(hw, oy);
  ctx.lineTo(0, hh + oy);
  ctx.lineTo(-hw, oy);
  ctx.closePath();
}

function seededDots(ctx, variant, type, n, color, alpha = 0.25) {
  let s = (variant + 3) * 7919 + type.length * 131;
  const next = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  ctx.save();
  ctx.globalAlpha = alpha;
  for (let i = 0; i < n; i++) {
    const x = (next() - 0.5) * 56;
    const y = (next() - 0.5) * 22;
    if (Math.abs(x) / 36 + Math.abs(y) / 18 > 0.94) continue;
    ctx.beginPath();
    ctx.arc(x, y, 0.9 + next() * 1.3, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }
  ctx.restore();
}

function tileArt(ctx, type, v) {
  const baseShift = [0, 1, -1, 0][v % 4];
  // Grundfläche
  const baseColors = {
    sand: ['#eccf98', '#e8c88e', '#efd4a1', '#e6c58a'],
    dune: ['#e4c186', '#dfbb80', '#e9c88e', '#ddb87c'],
    fertile: ['#c8b983', '#c2b27b', '#cfbf8b', '#bdae76'],
    clay: ['#d08a64', '#c97f59', '#d6926d', '#c47a55'],
    rock: ['#e3c58c', '#dfc086', '#e7ca92', '#dcbc81'],
    water: ['#1c9e99', '#1a9894', '#1fa6a0', '#18918f'],
  };
  const base = baseColors[type][v % 4];
  diamondPath(ctx);
  ctx.fillStyle = base;
  ctx.fill();

  ctx.save();
  diamondPath(ctx);
  ctx.clip();

  if (type === 'sand' || type === 'dune' || type === 'rock') {
    // Riso-Körnung
    seededDots(ctx, v, type, 14, C.sandDeep, 0.22);
    seededDots(ctx, v, type, 6, C.creamLight, 0.5);
    // Rippel im Sand
    ctx.strokeStyle = 'rgba(184,138,84,0.55)';
    ctx.lineWidth = 1.8;
    ctx.lineCap = 'round';
    for (let i = 0; i < 2; i++) {
      const oy = -4 + i * 8 + baseShift;
      ctx.beginPath();
      ctx.moveTo(-22 + i * 6, oy);
      ctx.quadraticCurveTo(-10 + i * 4, oy - 5, 2 + i * 5, oy);
      ctx.stroke();
    }
    // Schattenkante rechts unten
    poly(ctx, [[0, 18], [36, 0], [36, 3], [3, 20]], 'rgba(155,63,33,0.20)');
    poly(ctx, [[-36, 0], [-33, 0], [0, 16], [0, 18]], 'rgba(255,248,234,0.38)');
  }

  if (type === 'fertile') {
    // unregelmäßige feuchte Erdflächen
    ellipse(ctx, -8 + baseShift, 1, 19, 8, 'rgba(138,154,75,0.46)');
    ellipse(ctx, 13, 4, 12, 6, 'rgba(47,122,76,0.28)');
    ellipse(ctx, -15, -5, 8, 4, 'rgba(47,122,76,0.25)');
    seededDots(ctx, v, 'fertile', 16, C.greenDark, 0.3);
    seededDots(ctx, v, 'fertile', 6, C.greenLighter, 0.55);
    poly(ctx, [[0, 18], [36, 0], [36, 3], [3, 20]], 'rgba(90,70,35,0.18)');
    poly(ctx, [[-36, 0], [-33, 0], [0, 16], [0, 18]], 'rgba(255,248,234,0.30)');
  }

  if (type === 'clay') {
    ellipse(ctx, -10 + baseShift, 1, 16, 7, 'rgba(155,63,33,0.28)');
    ellipse(ctx, 12, 3, 12, 6, 'rgba(236,154,114,0.35)');
    // Risse
    ctx.strokeStyle = 'rgba(95,59,34,0.5)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(-18, -2);
    ctx.lineTo(-8, 2);
    ctx.lineTo(-10, 7);
    ctx.moveTo(6, -6);
    ctx.lineTo(12, 0);
    ctx.lineTo(22, -1);
    ctx.stroke();
    seededDots(ctx, v, 'clay', 12, C.terraDark, 0.28);
    // kleine Lehmziegel
    rrect(ctx, -3, 3, 9, 4, 1, 'rgba(236,154,114,0.7)');
    rrect(ctx, 9, -7, 8, 4, 1, 'rgba(155,63,33,0.35)');
    poly(ctx, [[0, 18], [36, 0], [36, 3], [3, 20]], 'rgba(95,59,34,0.18)');
  }

  if (type === 'water') {
    ellipse(ctx, -6, -2, 21, 9, 'rgba(92,200,189,0.34)');
    ellipse(ctx, 10, 5, 14, 6, 'rgba(11,85,89,0.32)');
    // Wellenlinien
    ctx.strokeStyle = 'rgba(250,239,217,0.62)';
    ctx.lineWidth = 1.7;
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const x = -22 + i * 15 + baseShift;
      const y = -5 + (i % 2) * 9 + (v % 2) * 2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + 5, y - 3.5, x + 10, y);
      ctx.quadraticCurveTo(x + 15, y + 3.5, x + 20, y);
      ctx.stroke();
    }
    seededDots(ctx, v, 'water', 6, C.tealDeep, 0.3);
    poly(ctx, [[0, 18], [36, 0], [36, 3], [3, 20]], 'rgba(11,85,89,0.35)');
    poly(ctx, [[-36, 0], [-33, 0], [0, 16], [0, 18]], 'rgba(143,222,211,0.45)');
    // Seerose in einer Variante
    if (v % 4 === 1) {
      ellipse(ctx, 8, -3, 6, 3, C.green);
      poly(ctx, [[8, -3], [14, -5], [12, -1]], C.teal);
      dot(ctx, 7, -4, 2, C.rose);
    }
    if (v % 4 === 3) {
      // Schilf am Rand
      for (let i = 0; i < 4; i++) {
        line(ctx, -18 + i * 4, 4, -20 + i * 5, -8 - (i % 2) * 5, C.greenDark, 1.8);
      }
      ellipse(ctx, -15, -10, 1.8, 3.2, C.wood);
    }
  }

  ctx.restore();

  // Dünen: sanfter Hügel über der Kachel
  if (type === 'dune') {
    const peak = 19 + (v % 3) * 3;
    const px = -8 + (v % 3) * 6;
    ctx.beginPath();
    ctx.moveTo(-34, 0);
    ctx.bezierCurveTo(-26, -peak * 0.72, -2, -peak - 2, px + 8, -peak + 2);
    ctx.bezierCurveTo(18, -peak + 8, 28, -10, 35, 0);
    ctx.lineTo(0, 17);
    ctx.closePath();
    ctx.fillStyle = '#f1d49d';
    ctx.fill();
    // Schattenseite
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-34, 0);
    ctx.bezierCurveTo(-26, -peak * 0.72, -2, -peak - 2, px + 8, -peak + 2);
    ctx.bezierCurveTo(18, -peak + 8, 28, -10, 35, 0);
    ctx.lineTo(0, 17);
    ctx.closePath();
    ctx.clip();
    ctx.beginPath();
    ctx.moveTo(px + 8, -peak + 2);
    ctx.bezierCurveTo(px - 6, -peak * 0.5, 2, -4, 10, 20);
    ctx.lineTo(40, 20);
    ctx.lineTo(40, -peak);
    ctx.closePath();
    ctx.fillStyle = '#d9ae70';
    ctx.fill();
    ctx.restore();
    // Kamm-Highlight
    ctx.strokeStyle = 'rgba(250,239,217,0.85)';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(px + 8, -peak + 1);
    ctx.quadraticCurveTo(px + 16, -peak * 0.55, 28, -8);
    ctx.stroke();
    // Windrippel
    ctx.strokeStyle = 'rgba(155,63,33,0.25)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-22, -4);
    ctx.quadraticCurveTo(-12, -8, -2, -4);
    ctx.moveTo(4, 5);
    ctx.quadraticCurveTo(12, 2, 20, 6);
    ctx.stroke();
  }

  if (type === 'rock') {
    const lift = v % 2;
    // drei Felsblöcke mit Riso-Versatz
    ctx.save();
    ctx.globalAlpha = 0.22;
    poly(ctx, [[-26, 1], [-19, -30 - lift * 4], [-4, -40 - lift * 5], [7, -22], [3, 2]], C.ink);
    poly(ctx, [[2, 4], [8, -20 - lift * 3], [23, -27 - lift * 4], [31, -8], [26, 5]], C.ink);
    ctx.restore();
    poly(ctx, [[-27, 0], [-20, -31 - lift * 4], [-5, -41 - lift * 5], [6, -23], [2, 1]], C.stone);
    poly(ctx, [[-20, -31 - lift * 4], [-5, -41 - lift * 5], [0, -24], [-12, -16]], C.creamLight);
    poly(ctx, [[-5, -41 - lift * 5], [6, -23], [2, 1], [-4, -8]], C.stoneDark);
    poly(ctx, [[0, 3], [6, -21 - lift * 3], [22, -28 - lift * 4], [30, -9], [25, 4]], C.terraLight);
    poly(ctx, [[6, -21 - lift * 3], [22, -28 - lift * 4], [19, -15], [8, -11]], C.terraLighter);
    poly(ctx, [[22, -28 - lift * 4], [30, -9], [25, 4], [17, -6]], C.terraDark);
    poly(ctx, [[-12, 7], [-7, -7], [3, -10], [9, 2], [5, 8]], C.rose);
    poly(ctx, [[-7, -7], [3, -10], [2, -3], [-5, -1]], C.terraLighter);
    dot(ctx, 13, -16, 1.4, C.creamLight);
    dot(ctx, -13, -22, 1.2, C.creamLight);
  }
}

export const TILE_SPRITE = { cssW: 96, cssH: 124, anchorX: 48, anchorY: 88 };
const tileCache = new Map();

export function getTileSprite(type, variant) {
  const key = `${type}:${variant & 3}`;
  let c = tileCache.get(key);
  if (c) return c;
  c = document.createElement('canvas');
  const S = 2;
  c.width = TILE_SPRITE.cssW * S;
  c.height = TILE_SPRITE.cssH * S;
  const ctx = c.getContext('2d');
  ctx.setTransform(S, 0, 0, S, TILE_SPRITE.anchorX * S, TILE_SPRITE.anchorY * S);
  tileArt(ctx, type, variant & 3);
  tileCache.set(key, c);
  return c;
}

// ---------- Dynamische Dattelpalme ----------

export function drawPalm(ctx, opts = {}) {
  const time = opts.time ?? 0;
  const health = opts.health ?? 100;
  const seed = opts.seed ?? 0;
  const x = opts.x ?? 0;
  const y = opts.y ?? 0;
  const scale = opts.scale ?? 1;
  const dry = health < 35;
  const trunkA = dry ? '#8b6b45' : C.wood;
  const trunkB = dry ? '#a7875c' : C.woodLight;
  const greenA = dry ? '#9b7f48' : C.green;
  const greenB = dry ? '#b59a5f' : C.greenLight;
  const greenC = dry ? '#7d6338' : C.greenDark;
  const sway = Math.sin(time * 1.35 + seed * 1.7 + x * 0.09) * (opts.wind ?? 1);

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  // Schatten
  ctx.save();
  ctx.globalAlpha = 0.2;
  ellipse(ctx, 7, 2, 25, 9.5, C.ink);
  ctx.restore();

  const bend = 4 + sway * 2.2;
  const topX = bend;
  const topY = -66;
  // Stamm
  ctx.strokeStyle = trunkA;
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 2);
  ctx.quadraticCurveTo(-5, -32, topX, topY);
  ctx.stroke();
  ctx.strokeStyle = trunkB;
  ctx.lineWidth = 5.5;
  ctx.beginPath();
  ctx.moveTo(-2.2, 1);
  ctx.quadraticCurveTo(-7, -32, topX - 1.6, topY);
  ctx.stroke();
  // Stammringe
  ctx.strokeStyle = 'rgba(95,59,34,0.55)';
  ctx.lineWidth = 1.4;
  for (let i = 1; i <= 5; i++) {
    const t = i / 6;
    const sx = (1 - t) * (1 - t) * 0 + 2 * (1 - t) * t * -5 + t * t * topX;
    const sy = (1 - t) * (1 - t) * 2 + 2 * (1 - t) * t * -32 + t * t * topY;
    ctx.beginPath();
    ctx.moveTo(sx - 4.5, sy);
    ctx.lineTo(sx + 4.2, sy - 1);
    ctx.stroke();
  }

  // Krone
  const angles = [-168, -142, -115, -88, -60, -32, -8, 18];
  const crownX = topX;
  const crownY = topY - 2;
  for (let i = 0; i < angles.length; i++) {
    const a = (angles[i] * Math.PI) / 180;
    const len = (i === 3 || i === 4) ? 34 : 42 + (i % 2) * 5;
    const sw = sway * (3 + (i % 3)) + Math.sin(time * 1.9 + seed + i * 1.3) * 1.5;
    const ex = crownX + Math.cos(a) * len + sw;
    const ey = crownY + Math.sin(a) * len * 0.62 + 15 + (i % 2) * 4;
    const cx = crownX + Math.cos(a) * len * 0.55 + sw * 0.4;
    const cy = crownY + Math.sin(a) * len * 0.5 - 10;
    const col = i % 3 === 0 ? greenC : i % 3 === 1 ? greenA : greenB;
    ctx.strokeStyle = col;
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(crownX, crownY);
    ctx.quadraticCurveTo(cx, cy, ex, ey);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(250,239,217,0.32)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(crownX, crownY - 1);
    ctx.quadraticCurveTo(cx, cy - 1.5, ex, ey - 1);
    ctx.stroke();
    // Blattfiedern (kurze Kerben)
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.2;
    for (const f of [0.42, 0.66]) {
      const qx = (1 - f) * (1 - f) * crownX + 2 * (1 - f) * f * cx + f * f * ex;
      const qy = (1 - f) * (1 - f) * crownY + 2 * (1 - f) * f * cy + f * f * ey;
      ctx.beginPath();
      ctx.moveTo(qx, qy);
      ctx.lineTo(qx + Math.cos(a + 0.9) * 6, qy + 7);
      ctx.stroke();
    }
  }
  // Dattelbüschel
  if (!dry) {
    for (const [dx, dy] of [[-7, 1], [6, 3]]) {
      ellipse(ctx, crownX + dx, crownY + dy, 6.5, 5.5, C.terraLight);
      dot(ctx, crownX + dx - 2.4, crownY + dy - 1.5, 1.9, C.sun);
      dot(ctx, crownX + dx + 2, crownY + dy + 0.8, 1.9, C.sunLight);
      dot(ctx, crownX + dx - 0.2, crownY + dy + 2.6, 1.7, C.terraDark);
    }
  } else {
    // welke Wedel
    for (const [dx, dy] of [[-10, 6], [9, 7]]) {
      ctx.strokeStyle = '#8b6b45';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(crownX + dx * 0.4, crownY);
      ctx.quadraticCurveTo(crownX + dx - 4, crownY + 10, crownX + dx, crownY + 20 + dy);
      ctx.stroke();
    }
  }
  ctx.restore();
}

// ---------- Gebäude-Kunst ----------

const ART = {};

ART.zelt = (ctx) => {
  groundShadow(ctx, 31, 16, 8, 7);
  // Zeltstange + Wimpel
  line(ctx, 0, -44, 0, -62, C.woodDark, 3);
  poly(ctx, [[0, -62], [15, -58], [0, -52]], C.terra);
  // Seitenflächen
  const peak = [0, -46];
  const L = [-36, 1];
  const B = [-2, 16];
  const R = [36, 0];
  poly(ctx, [peak, L, B], C.creamLight);
  poly(ctx, [peak, B, R], '#e3c79a');
  // Streifen
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  for (const [t0, t1] of [[0.42, 0.56], [0.72, 0.84]]) {
    poly(ctx, [lerp(peak, L, t0), lerp(peak, B, t0), lerp(peak, B, t1), lerp(peak, L, t1)], C.terra);
    poly(ctx, [lerp(peak, B, t0), lerp(peak, R, t0), lerp(peak, R, t1), lerp(peak, B, t1)], '#c9532f');
  }
  // Eingang
  poly(ctx, [[-1, -27], [-8, 13], [8, 13]], C.ink2);
  poly(ctx, [[-1, -20], [-4, 13], [1, 13]], C.tealDark);
  // Heringe & Seile
  line(ctx, -3, -43, -45, 11, 'rgba(31,36,71,0.4)', 1.3);
  line(ctx, 3, -43, 45, 9, 'rgba(31,36,71,0.4)', 1.3);
  line(ctx, -45, 11, -48, 14, C.woodDark, 2.5);
  line(ctx, 45, 9, 48, 12, C.woodDark, 2.5);
  // Kissen
  ellipse(ctx, 24, 10, 9, 4.5, C.teal);
  ellipse(ctx, 23, 8.5, 9, 4.5, C.tealLight);
};

ART.lehmhaus = (ctx) => {
  groundShadow(ctx, 32, 17, 8, 7);
  const g = drawBox(ctx, 0, 0, 0.4, 0.4, 0, 54, { left: C.terraLight, right: C.terra, top: C.sandLight });
  // Dachterrasse
  diamond(ctx, 0, -54, 24, 12, C.creamLight);
  diamond(ctx, -2, -55, 19, 9.5, C.sandLight);
  // kleiner Dachaufbau
  drawBox(ctx, -0.14, -0.16, 0.12, 0.1, 54, 11, { left: C.creamLight, right: C.stone, top: C.cream });
  // Dachbalken
  for (const x of [-16, -4, 8]) line(ctx, x, -58 - x * 0.15, x, -66 - x * 0.15, C.woodDark, 2.5);
  // Tür auf linker Fassade
  quadZ(ctx, g.L, g.B, 0.28, 0.66, 0, 33, C.creamLight);
  faceArch(ctx, g.L, g.B, 0.33, 0.61, 30, 8, C.woodDark);
  quadZ(ctx, g.L, g.B, 0.38, 0.41, 2, 25, 'rgba(250,239,217,0.25)');
  dot(ctx, ...isoPt(-0.05, 0.4, 16), 1.8, C.sun);
  // Fenster auf rechter Fassade
  quadZ(ctx, g.B, g.R, 0.3, 0.58, 25, 39, C.creamLight);
  quadZ(ctx, g.B, g.R, 0.33, 0.55, 27, 37, C.ink2);
  line(ctx, g.B[0] + 7.8, g.B[1] - 32, g.B[0] + 14.2, g.B[1] - 35.2, C.creamLight, 1.4);
  // Markise über der Tür
  for (let i = 0; i < 4; i++) {
    const t0 = 0.2 + i * 0.135;
    quadZ(ctx, g.L, g.B, t0, t0 + 0.135, 36, 44, i % 2 ? C.creamLight : C.teal);
  }
  strokePoly(ctx, [isoPt(-0.4, 0.4, 36), isoPt(0.14, 0.4, 36)], C.ink, 1.6);
  // Ranke
  ctx.strokeStyle = C.green;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(g.R[0] - 3, g.R[1] - 4);
  ctx.bezierCurveTo(g.R[0] - 8, -20, g.R[0] - 2, -34, g.R[0] - 9, -42);
  ctx.stroke();
  dot(ctx, g.R[0] - 6, -16, 2.4, C.greenLight);
  dot(ctx, g.R[0] - 3, -24, 2.2, C.greenLight);
  dot(ctx, g.R[0] - 8, -33, 2.4, C.greenLight);
};

ART.brunnen = (ctx) => {
  groundShadow(ctx, 25, 13, 7, 6);
  const base = drawBox(ctx, 0, 0, 0.3, 0.3, 0, 18, { left: C.stoneLight, right: C.stone, top: C.cream });
  // Steinringe
  quadZ(ctx, base.L, base.B, 0.18, 0.4, 8, 10, 'rgba(156,122,95,0.55)');
  quadZ(ctx, base.B, base.R, 0.3, 0.52, 8, 10, 'rgba(120,90,65,0.45)');
  // Wasserloch
  diamond(ctx, 0, -18, 17, 8.5, C.stoneDark);
  ellipse(ctx, 0, -18, 13.5, 6.2, C.tealDark);
  ellipse(ctx, -1, -18.3, 11, 4.8, C.teal);
  ctx.strokeStyle = C.tealLighter;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(-2, -18.5, 6, 0.2, 2.2);
  ctx.stroke();
  // Pfosten
  line(ctx, -18, -12, -18, -58, C.woodDark, 5);
  line(ctx, 18, -12, 18, -58, C.woodDark, 5);
  line(ctx, -19.5, -14, -19.5, -56, C.woodLight, 1.8);
  line(ctx, 16.5, -14, 16.5, -56, C.woodLight, 1.8);
  line(ctx, -24, -56, 24, -56, C.woodDark, 4.5);
  // Dach
  poly(ctx, [[0, -80], [-33, -56], [0, -56]], C.terraLight);
  poly(ctx, [[0, -80], [0, -56], [33, -56]], C.terra);
  strokePoly(ctx, [[-33, -56], [0, -80], [33, -56]], C.terraDark, 2.2);
  strokePoly(ctx, [[0, -80], [0, -56]], 'rgba(250,239,217,0.6)', 2);
  poly(ctx, [[0, -80], [-6, -84], [6, -84]], C.creamLight);
  // Seil & Eimer
  line(ctx, 0, -55, 0, -26, C.inkSoft, 2);
  rrect(ctx, -7, -26, 14, 11, 2, C.wood);
  rrect(ctx, -7, -26, 14, 3.5, 1.5, C.woodLight);
  line(ctx, -7, -18, 7, -18, C.woodDark, 1.6);
};

ART.wassergraben = (ctx) => {
  // Flache Kachel: X-förmiger Wassergraben
  ctx.save();
  diamondPath(ctx, 35.5, 17.8);
  ctx.fillStyle = '#b88752';
  ctx.fill();
  ctx.clip();
  diamondPath(ctx, 35.5, 17.8);
  ctx.fillStyle = '#c99d64';
  ctx.fill();
  // Uferkante
  diamondPath(ctx, 32, 16);
  ctx.fillStyle = '#a97647';
  ctx.fill();
  // Wasseradern zu den vier Kantenmitten
  const ends = [[17.5, -8.75], [17.5, 8.75], [-17.5, 8.75], [-17.5, -8.75]];
  ctx.lineCap = 'butt';
  for (const [a, b] of [[ends[0], ends[2]], [ends[1], ends[3]]]) {
    line(ctx, a[0], a[1], b[0], b[1], C.tealDeep, 15);
    line(ctx, a[0], a[1], b[0], b[1], C.teal, 11);
    line(ctx, a[0] - 1.4, a[1] - 1.4, b[0] - 1.4, b[1] - 1.4, C.tealLight, 2.6);
  }
  // Mitte: kleiner Wirbel
  ellipse(ctx, 0, 0, 8, 4, C.tealDark);
  ellipse(ctx, -1, -0.6, 6, 2.8, C.tealLight);
  ctx.strokeStyle = C.creamLight;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(0, 0, 4, 0.4, 3.6);
  ctx.stroke();
  // Steine & Schilf
  ellipse(ctx, -22, 7, 3.2, 1.9, C.stoneLight);
  ellipse(ctx, 21, -7, 3, 1.8, C.stone);
  ellipse(ctx, 22, 8, 2.6, 1.5, C.stoneLight);
  for (const [bx, by] of [[-24, -6], [-20, -9], [24, -3]]) {
    line(ctx, bx, by, bx - 2, by - 9, C.greenDark, 2);
    line(ctx, bx + 3, by, bx + 4, by - 7, C.green, 1.8);
  }
  ctx.restore();
};

ART.wasserturm = (ctx) => {
  groundShadow(ctx, 29, 15, 8, 7);
  // Sockel
  drawCylinder(ctx, 0, 5, 24, 8, 12, C.stoneLight, C.stoneDark, C.cream);
  // Turm
  drawCylinder(ctx, 0, 0, 20, 6.5, 66, C.terraLight, C.terra, C.sandLight);
  // Bänder
  for (const z of [24, 44]) {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, 0, 20.5, 6.5, 0, 0, Math.PI);
    ctx.lineTo(-20.5, 6.5 - z);
    ctx.lineTo(20.5, 6.5 - z);
    ctx.closePath();
    ctx.clip();
    ctx.fillStyle = C.creamLight;
    ctx.fillRect(-21, -z - 8, 42, 6);
    ctx.fillStyle = C.teal;
    ctx.fillRect(-21, -z - 2, 42, 3);
    ctx.restore();
  }
  // Leiter
  line(ctx, 2, -4, 2, -52, C.woodDark, 2.2);
  line(ctx, 10, -1, 10, -49, C.woodDark, 2.2);
  for (let i = 0; i < 7; i++) line(ctx, 2, -8 - i * 6.5, 10, -6 - i * 6.5, C.woodDark, 1.8);
  // Wasserbehälter
  drawCylinder(ctx, 0, -58, 27, 9, 22, C.tealLight, C.teal, C.tealLighter);
  // Behälterringe
  line(ctx, -26.5, -66, 26.5, -66, 'rgba(11,85,89,0.5)', 1.8);
  line(ctx, -26.5, -74, 26.5, -74, C.creamLight, 2.2);
  // Ausguss
  rrect(ctx, 22, -64, 13, 5, 2, C.woodDark);
  line(ctx, 33, -60, 33, -50, C.tealLight, 2.2);
  // Spitzdach
  poly(ctx, [[-30, -79], [0, -108], [30, -79]], C.terra);
  poly(ctx, [[-30, -79], [0, -108], [-2, -79]], C.terraLight);
  strokePoly(ctx, [[-30, -79], [0, -108], [30, -79]], C.terraDark, 2.2);
  dot(ctx, 0, -112, 4.2, C.sun);
  dot(ctx, -1.2, -113.2, 1.4, C.sunLight);
};

ART.gemuese = (ctx) => {
  groundShadow(ctx, 29, 15, 6, 6, 0.14);
  const bed = drawBox(ctx, 0, 0, 0.38, 0.38, 0, 9, { left: C.woodLight, right: C.wood, top: C.clayDark });
  // Holzplanken
  quadZ(ctx, bed.L, bed.B, 0.25, 0.3, 0, 8, 'rgba(95,59,34,0.55)');
  quadZ(ctx, bed.B, bed.R, 0.55, 0.6, 0, 8, 'rgba(95,59,34,0.45)');
  // Erdreich
  diamond(ctx, 0, -9.5, 24, 12, C.clayDark);
  diamond(ctx, -1, -10, 21, 10.2, '#6f432b');
  // Reihen mit Pflanzen (von hinten nach vorne)
  const pts = [];
  for (const v of [-0.24, 0, 0.24]) for (const u of [-0.24, 0, 0.24]) pts.push({ u, v, s: 1 + ((u * 7 + v * 11) % 3) * 0.07 });
  pts.sort((a, b) => a.u + a.v - (b.u + b.v));
  for (const p of pts) {
    const [x, y] = isoPt(p.u, p.v, 10);
    // Schatten
    ellipse(ctx, x + 1, y + 1.5, 6, 2.8, 'rgba(31,36,71,0.22)');
    // Blattbüschel
    ellipse(ctx, x - 3.2, y - 2.6, 4.3, 3.2, C.greenDark, -0.5);
    ellipse(ctx, x + 3.2, y - 2.4, 4.3, 3.2, C.greenDark, 0.5);
    ellipse(ctx, x, y - 5, 4.9, 4.2, C.green);
    ellipse(ctx, x - 1.3, y - 6.2, 2.7, 2.2, C.greenLight);
    if (Math.round((p.u + p.v + 1) * 8) % 3 === 0) dot(ctx, x + 3, y + 0.5, 2.3, C.terra);
  }
  // Karotten
  for (const [x, y] of [[-15, 9], [3, 13], [17, 6]]) {
    poly(ctx, [[x - 2.5, y - 2], [x + 2.5, y - 2], [x + 0.5, y + 4]], C.terra);
    line(ctx, x, y - 2.5, x - 2, y - 7, C.green, 1.8);
    line(ctx, x + 1, y - 2.5, x + 2.5, y - 7, C.greenLight, 1.8);
  }
  // kleines Beet-Schild
  line(ctx, -23, -12, -23, -27, C.woodDark, 2.2);
  rrect(ctx, -29, -35, 13, 9, 2, C.creamLight);
  line(ctx, -26, -31, -19, -31, C.green, 1.6);
};

ART.gewuerzbeet = (ctx) => {
  groundShadow(ctx, 29, 15, 6, 6, 0.14);
  const bed = drawBox(ctx, 0, 0.02, 0.36, 0.34, 0, 11, { left: C.terraLight, right: C.terra, top: C.clayDark });
  quadZ(ctx, bed.L, bed.B, 0.3, 0.36, 0, 10, 'rgba(155,63,33,0.5)');
  diamond(ctx, 0, -12, 22, 11, C.clayDark);
  diamond(ctx, -1, -12.5, 19, 9.2, '#7b4a2c');
  // Gewürzpflanzen
  const spots = [[-15, -5], [-3, -9], [9, -7], [17, -2], [-10, 2], [3, 0], [13, 4], [-18, 5], [-2, 6]];
  const cols = [C.olive, C.green, C.oliveLight, C.greenLight];
  spots.forEach(([x, y], i) => {
    ellipse(ctx, x + 1, y + 4, 6, 2.5, 'rgba(31,36,71,0.2)');
    line(ctx, x, y + 3, x, y - 6, C.greenDark, 2);
    ellipse(ctx, x - 3, y - 3, 4, 3.2, cols[i % 4]);
    ellipse(ctx, x + 3, y - 4, 4, 3.2, cols[(i + 1) % 4]);
    ellipse(ctx, x, y - 8, 3.8, 3.4, cols[(i + 2) % 4]);
    dot(ctx, x - 2, y - 8, 1.8, [C.sun, C.terraLight, C.rose, C.sunLight][i % 4]);
    dot(ctx, x + 2.4, y - 4, 1.6, [C.rose, C.sun, C.terraLight, C.sun][(i + 1) % 4]);
  });
  // Trockengestell mit Gewürzbündeln
  line(ctx, -24, -12, -24, -38, C.woodDark, 2.6);
  line(ctx, -5, -22, -5, -46, C.woodDark, 2.6);
  line(ctx, -27, -36, -2, -44, C.woodDark, 2.4);
  for (const [x, y, col] of [[-20, -36, C.terra], [-13, -39, C.sun], [-7, -41, C.rose]]) {
    line(ctx, x, y, x, y + 6, C.woodDark, 1.4);
    ellipse(ctx, x, y + 10, 4, 5.5, col);
    dot(ctx, x - 1, y + 9, 1.2, 'rgba(250,239,217,0.6)');
  }
};

ART.ziegenstall = (ctx) => {
  groundShadow(ctx, 33, 17, 8, 7);
  // Grundmauer
  drawBox(ctx, 0, 0.08, 0.38, 0.32, 0, 12, { left: C.creamLight, right: C.stone, top: C.sandDark });
  // Rückwand + Pfosten
  drawBox(ctx, 0, -0.26, 0.34, 0.06, 12, 26, { left: C.terraLight, right: C.terra, top: C.terra });
  line(ctx, -25, -6, -25, -44, C.woodDark, 4.5);
  line(ctx, 25, -8, 25, -46, C.woodDark, 4.5);
  line(ctx, 0, -22, 0, -52, C.woodDark, 4);
  // Schilfdach
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-38, -44);
  ctx.lineTo(-6, -62);
  ctx.lineTo(36, -44);
  ctx.lineTo(4, -26);
  ctx.closePath();
  ctx.clip();
  ctx.fillStyle = C.sandLight;
  ctx.fillRect(-40, -64, 80, 42);
  ctx.strokeStyle = 'rgba(139,90,52,0.5)';
  ctx.lineWidth = 1.6;
  for (let x = -40; x < 42; x += 7) {
    ctx.beginPath();
    ctx.moveTo(x, -64);
    ctx.lineTo(x + 22, -22);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(201,92,53,0.3)';
  ctx.fillRect(-40, -50, 80, 8);
  ctx.restore();
  poly(ctx, [[-38, -44], [4, -26], [36, -44], [36, -40], [4, -22], [-38, -40]], C.woodDark);
  // Ziegen
  const goat = (x, y, s, flip = 1) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s * flip, s);
    ellipse(ctx, 2, 6, 11, 3.6, 'rgba(31,36,71,0.2)');
    line(ctx, -5, 2, -5, 8, C.woodDark, 2.4);
    line(ctx, 5, 2, 5, 8, C.woodDark, 2.4);
    ellipse(ctx, 0, -2, 11, 6.8, C.creamLight);
    ellipse(ctx, 6, -5, 5.5, 5.8, C.cream);
    poly(ctx, [[8, -10], [11, -16], [12, -9]], C.woodDark);
    poly(ctx, [[4, -10], [4, -16], [7, -10]], C.woodDark);
    ellipse(ctx, 3, -5, 2.2, 4, C.terraDark, 0.3);
    dot(ctx, 8.5, -6, 1.2, C.ink);
    line(ctx, -10, -4, -14, -8, C.creamLight, 2.4);
    ctx.restore();
  };
  goat(-8, 2, 0.95, 1);
  goat(13, 6, 0.82, -1);
  // Heuhaufen
  ellipse(ctx, 28, 10, 8, 4, C.sun);
  ellipse(ctx, 26, 8.5, 6, 3, C.sunLight);
  for (let i = 0; i < 4; i++) line(ctx, 22 + i * 3.5, 8, 20 + i * 4, 3, C.sunDark, 1.3);
};

ART.lehmgrube = (ctx) => {
  groundShadow(ctx, 31, 16, 6, 6, 0.15);
  diamond(ctx, 0, 0, 33, 17, C.clayLight);
  ctx.save();
  diamondPath(ctx, 33, 17);
  ctx.clip();
  ellipse(ctx, 0, 1, 25, 12, C.clay);
  ellipse(ctx, 1, 2, 19, 9, C.clayDark);
  ellipse(ctx, 3, 3, 11, 5.2, '#70301c');
  ellipse(ctx, 5, 4.5, 6, 2.8, '#4f2115');
  // Ränder
  ctx.strokeStyle = C.creamLight;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.ellipse(0, 0, 27, 12.5, 0, Math.PI * 1.05, Math.PI * 1.65);
  ctx.stroke();
  seededDots(ctx, 2, 'lehmgrube', 14, C.terraDark, 0.25);
  ctx.restore();
  // Lehmziegel
  for (const [x, y, r] of [[-24, 8, -0.2], [-13, 11, 0.1], [-18, 3, -0.12]]) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(r);
    rrect(ctx, -7, -4, 14, 8, 1.8, C.terraLight);
    rrect(ctx, -7, 1, 14, 3.4, 1.4, C.clay);
    ctx.restore();
  }
  // Leiter
  line(ctx, 12, 8, 26, -26, C.woodDark, 2.6);
  line(ctx, 20, 10, 33, -23, C.woodDark, 2.6);
  for (let i = 0; i < 5; i++) line(ctx, 13.5 + i * 2.7, 4.2 - i * 6.8, 21.5 + i * 2.5, 6 - i * 6.5, C.woodLight, 2);
  // Schaufel
  line(ctx, -28, 12, -34, -10, C.woodLight, 2.6);
  ellipse(ctx, -32, 0, 3.6, 5.2, C.stone, 0.35);
};

ART.toepferei = (ctx) => {
  groundShadow(ctx, 33, 17, 8, 7);
  // Werkstatt
  const g = drawBox(ctx, -0.08, -0.06, 0.34, 0.32, 0, 34, { left: C.creamLight, right: C.cream, top: C.sandLight });
  // Dachkante
  quadZ(ctx, g.L, g.B, 0, 1, 30, 34, C.terra);
  quadZ(ctx, g.B, g.R, 0, 1, 30, 34, C.terraDark);
  // Tür & Fenster
  faceArch(ctx, g.L, g.B, 0.35, 0.64, 27, 8, C.woodDark);
  quadZ(ctx, g.L, g.B, 0.4, 0.43, 2, 22, 'rgba(250,239,217,0.22)');
  quadZ(ctx, g.B, g.R, 0.28, 0.56, 14, 26, C.creamLight);
  quadZ(ctx, g.B, g.R, 0.31, 0.53, 16, 24, C.ink2);
  // Schornstein
  drawBox(ctx, -0.26, -0.2, 0.075, 0.075, 34, 22, { left: C.creamLight, right: C.stone, top: C.ink2 });
  quadZ(ctx, geomBox(-0.26, -0.2, 0.075, 0.075, 34, 22).L, geomBox(-0.26, -0.2, 0.075, 0.075, 34, 22).B, 0, 1, 17, 20, C.terraDark);
  // Brennofen (Kuppel)
  const kx = 21, ky = 8;
  ellipse(ctx, kx + 6, ky + 2, 24, 10, 'rgba(31,36,71,0.16)');
  drawDome(ctx, kx, ky, 21, 9, 36, C.terraLight, C.terra, C.creamLight);
  // Ofenöffnung
  faceArch(ctx, [kx - 7, ky - 1], [kx + 7, ky - 1], 0, 1, 15, 8, C.ink2);
  ellipse(ctx, kx, ky - 6, 4.2, 4, C.sun);
  ellipse(ctx, kx, ky - 4.5, 2.4, 2.6, C.terraLight);
  // Holzscheite
  line(ctx, kx - 5, ky + 3, kx + 1, ky + 1, C.wood, 2.6);
  line(ctx, kx + 2, ky + 3, kx + 8, ky + 1, C.woodDark, 2.4);
  // Krüge
  drawPot(ctx, -27, 13, 0.95, C.terra);
  drawPot(ctx, -16, 17, 0.8, C.teal);
  drawPot(ctx, 2, 19, 0.72, C.sun);
  // Regal mit Tellern
  line(ctx, -31, -9, -12, -16, C.woodDark, 2.4);
  for (let i = 0; i < 3; i++) ellipse(ctx, -26 + i * 5.2, -13.5 - i * 1.9, 3.4, 3.4, [C.creamLight, C.tealLight, C.terraLight][i]);
};

ART.weberei = (ctx) => {
  groundShadow(ctx, 33, 17, 8, 7);
  const g = drawBox(ctx, -0.04, 0, 0.36, 0.34, 0, 30, { left: C.creamLight, right: C.cream, top: C.sandLight });
  // Dachbalken
  for (const x of [-20, -6, 8]) line(ctx, x, -34 - x * 0.35, x, -44 - x * 0.35, C.woodDark, 3.2);
  quadZ(ctx, g.L, g.B, 0, 1, 27, 30, C.teal);
  quadZ(ctx, g.B, g.R, 0, 1, 27, 30, C.tealDark);
  // Tür
  faceArch(ctx, g.L, g.B, 0.3, 0.58, 24, 7, C.woodDark);
  // Stoffballen
  ellipse(ctx, -24, 14, 8, 4, C.terraDark);
  ellipse(ctx, -24, 10, 8, 5.5, C.tealLight);
  ellipse(ctx, -25, 8.5, 5.5, 3.4, C.sunLight);
  // Webstuhl rechts
  const lx = 13;
  line(ctx, lx, 10, lx, -34, C.woodDark, 3.6);
  line(ctx, lx + 19, 12, lx + 19, -32, C.woodDark, 3.6);
  line(ctx, lx - 2, -34, lx + 21, -32, C.woodDark, 3.6);
  line(ctx, lx - 2, -12, lx + 21, -10, C.wood, 2.8);
  for (let i = 0; i < 6; i++) line(ctx, lx + 2 + i * 3, -31, lx + 2 + i * 3, -11, 'rgba(250,239,217,0.85)', 1.3);
  // gewebter Stoff im Webstuhl
  rrect(ctx, lx + 1, -21, 17, 10, 1, C.terra);
  line(ctx, lx + 1, -17, lx + 18, -17, C.sunLight, 2);
  line(ctx, lx + 1, -13, lx + 18, -13, C.creamLight, 2);
  // Tuchstange mit Teppichen
  line(ctx, -36, -42, 8, -30, C.woodDark, 3.4);
  const rug = (x0, y0, x1, y1, col, accent) => {
    poly(ctx, [[x0, y0], [x1, y0 + 2], [x1 + 1, y0 + 30], [x0 - 1, y0 + 32]], col);
    line(ctx, x0 + 1, y0 + 8, x1, y0 + 9, accent, 2.6);
    line(ctx, x0, y0 + 22, x1 + 1, y0 + 23, accent, 2.6);
    poly(ctx, [[(x0 + x1) / 2, y0 + 12], [(x0 + x1) / 2 + 4, y0 + 16], [(x0 + x1) / 2, y0 + 20], [(x0 + x1) / 2 - 4, y0 + 16]], accent);
    for (let i = 0; i < 4; i++) line(ctx, x0 + 2 + i * 4, y0 + 31, x0 + 2 + i * 4, y0 + 36, col, 1.8);
  };
  rug(-32, -38, -19, -30, C.teal, C.creamLight);
  rug(-15, -31, -2, -27, C.terra, C.sunLight);
  rug(-2, -27, 9, -24, C.sun, C.tealDark);
};

ART.gewuerzstand = (ctx) => {
  groundShadow(ctx, 31, 16, 7, 6);
  // Pfosten
  line(ctx, -24, 6, -24, -46, C.woodDark, 4);
  line(ctx, 24, 6, 24, -46, C.woodDark, 4);
  line(ctx, -31, -44, -6, -58, C.woodDark, 3);
  line(ctx, 31, -44, 6, -58, C.woodDark, 3);
  // Markise mit Streifen
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, -72);
  ctx.lineTo(36, -52);
  ctx.lineTo(0, -33);
  ctx.lineTo(-36, -52);
  ctx.closePath();
  ctx.clip();
  ctx.fillStyle = C.creamLight;
  ctx.fillRect(-38, -74, 76, 44);
  ctx.fillStyle = C.teal;
  for (let x = -38; x < 40; x += 14) ctx.fillRect(x, -74, 7, 44);
  ctx.restore();
  poly(ctx, [[-36, -52], [0, -33], [36, -52], [36, -47], [0, -28], [-36, -47]], C.sun);
  // Theke
  const c = drawBox(ctx, 0, 0.14, 0.3, 0.16, 4, 22, { left: C.woodLight, right: C.wood, top: C.sandLighter });
  quadZ(ctx, c.L, c.B, 0.08, 0.12, 2, 20, 'rgba(95,59,34,0.5)');
  // Gewürzhäufchen auf der Theke
  const piles = [[-16, C.sun], [-5, C.terraLight], [5, C.rose], [16, C.oliveLight]];
  for (const [x, col] of piles) {
    const y = -27 - x * 0.34;
    ellipse(ctx, x + 0.5, y + 1.5, 6.4, 3.2, 'rgba(31,36,71,0.2)');
    ellipse(ctx, x, y - 1, 6, 3.6, col);
    ellipse(ctx, x - 1.2, y - 2.2, 3, 1.7, 'rgba(250,239,217,0.55)');
    dot(ctx, x, y - 4, 1.4, col);
  }
  // Hängelaterne
  line(ctx, 0, -30, 0, -22, C.inkSoft, 1.6);
  rrect(ctx, -3.5, -22, 7, 9, 2, C.sun);
  rrect(ctx, -4.5, -24, 9, 3, 1.5, C.terraDark);
  // Säcke
  drawPot(ctx, 27, 12, 0.9, C.clay);
  drawPot(ctx, 18, 16, 0.62, C.sun);
};

ART.marktplatz = (ctx) => {
  groundShadow(ctx, 68, 34, 10, 8);
  // Gepflasterter Platz
  const plat = drawBox(ctx, 0, 0.05, 0.86, 0.74, 0, 9, { left: C.stoneLight, right: C.stone, top: C.creamLight });
  quadZ(ctx, plat.L, plat.B, 0.5, 0.54, 0, 8, 'rgba(156,122,95,0.4)');
  quadZ(ctx, plat.B, plat.R, 0.3, 0.34, 0, 8, 'rgba(120,90,65,0.35)');
  // Mosaik auf dem Boden
  for (const [x, y, col] of [[-36, 8, C.tealLight], [32, 6, C.sunLight], [-16, 22, C.terraLight], [16, 24, C.rose], [48, 16, C.tealLight]]) {
    diamond(ctx, x, y, 11, 5.5, col);
    diamond(ctx, x, y, 5, 2.5, C.creamLight);
  }
  // Bunti-Poles
  line(ctx, -56, -8, -56, -92, C.woodDark, 3.6);
  line(ctx, 56, -12, 56, -96, C.woodDark, 3.6);
  // Wimpelkette
  ctx.strokeStyle = C.inkSoft;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-56, -90);
  ctx.quadraticCurveTo(0, -70, 56, -94);
  ctx.stroke();
  const flagCols = [C.teal, C.sun, C.terra, C.creamLight, C.rose, C.tealLight, C.sunLight, C.terra, C.teal];
  for (let i = 0; i < 9; i++) {
    const t = (i + 0.5) / 9;
    const x = -56 + t * 112;
    const y = (1 - t) * (1 - t) * -90 + 2 * (1 - t) * t * -70 * 1.35 + t * t * -94 + (1 - t) * 0 + t * 0;
    const yy = -90 + (t - t * t) * 42 - (t > 0.5 ? (t - 0.5) * 8 : 0);
    poly(ctx, [[x - 4.5, yy], [x + 4.5, yy], [x, yy + 11]], flagCols[i]);
  }
  // Zwei Marktstände hinten
  drawStall(ctx, -30, -20, 0.78, C.teal, C.tealDark);
  drawStall(ctx, 29, -25, 0.78, C.terra, C.terraDark);
  // Springbrunnen in der Mitte
  ellipse(ctx, 3, 12, 30, 14, 'rgba(31,36,71,0.16)');
  ellipse(ctx, 0, 8, 27, 13, C.stoneLight);
  ellipse(ctx, 0, 8, 23, 10.5, C.stone);
  ellipse(ctx, 0, 8, 20, 9, C.tealDark);
  ellipse(ctx, -1, 8, 17.5, 7.5, C.teal);
  ellipse(ctx, -4, 5.5, 9, 3, C.tealLight);
  // Brunnensäule
  rrect(ctx, -5, -9, 10, 19, 2, C.creamLight);
  rrect(ctx, 1, -9, 4, 19, 2, C.stone);
  ellipse(ctx, 0, -10, 10, 4.5, C.sun);
  ellipse(ctx, -2, -11.5, 6, 2.5, C.sunLight);
  // Wasserstrahlen
  ctx.strokeStyle = C.tealLighter;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  for (const dir of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(dir * 2, -8);
    ctx.quadraticCurveTo(dir * 14, -22, dir * 17, 0);
    ctx.stroke();
  }
  // Kisten und Körbe
  drawBox(ctx, 0.66, 0.34, 0.09, 0.09, 9, 11, { left: C.woodLight, right: C.wood, top: C.sunLight });
  drawBox(ctx, 0.52, 0.44, 0.075, 0.07, 9, 9, { left: C.terraLight, right: C.terra, top: C.creamLight });
  ellipse(ctx, -46, 22, 8, 4.5, C.wood);
  ellipse(ctx, -46, 19, 8, 4.5, C.olive);
  dot(ctx, -49, 18, 2, C.terra);
  dot(ctx, -44, 18, 2, C.sun);
  drawPot(ctx, 44, 22, 0.95, C.teal);
};

ART.lagerhaus = (ctx) => {
  groundShadow(ctx, 68, 34, 10, 8);
  const g = drawBox(ctx, 0, -0.04, 0.76, 0.62, 0, 50, { left: C.creamLight, right: C.cream, top: C.sandLight });
  // Flachdach mit Brüstung
  diamond(ctx, 0, -50, 46, 23, C.sandLight);
  diamond(ctx, -1, -51, 38, 19, C.sandLighter);
  // Zinnen an der Rückkante
  for (const u of [-0.45, -0.15, 0.15, 0.45]) {
    drawBox(ctx, u, -0.58, 0.06, 0.06, 50, 9, { left: C.creamLight, right: C.stone, top: C.creamLight });
  }
  // Unteres Farbband
  quadZ(ctx, g.L, g.B, 0, 1, 0, 9, C.terraLight);
  quadZ(ctx, g.B, g.R, 0, 1, 0, 9, C.terra);
  // Großes Tor
  quadZ(ctx, g.L, g.B, 0.26, 0.7, 0, 38, C.cream);
  faceArch(ctx, g.L, g.B, 0.29, 0.67, 36, 10, C.woodDark);
  line(ctx, g.L[0] + (g.B[0] - g.L[0]) * 0.48, g.L[1] + (g.B[1] - g.L[1]) * 0.48, g.L[0] + (g.B[0] - g.L[0]) * 0.48, g.L[1] + (g.B[1] - g.L[1]) * 0.48 - 33, C.cream, 2);
  line(ctx, g.L[0] + (g.B[0] - g.L[0]) * 0.55, g.L[1] + (g.B[1] - g.L[1]) * 0.55, g.L[0] + (g.B[0] - g.L[0]) * 0.55, g.L[1] + (g.B[1] - g.L[1]) * 0.55 - 34, C.woodLight, 2);
  for (const z of [10, 24]) {
    quadZ(ctx, g.L, g.B, 0.3, 0.66, z, z + 2.5, C.ink2);
  }
  // Fenster & Tür rechts
  quadZ(ctx, g.B, g.R, 0.3, 0.58, 22, 36, C.cream);
  quadZ(ctx, g.B, g.R, 0.33, 0.55, 24, 34, C.ink2);
  faceArch(ctx, g.B, g.R, 0.68, 0.84, 28, 6, C.woodDark);
  // Kisten und Amphoren
  drawBox(ctx, 0.58, 0.44, 0.11, 0.11, 0, 14, { left: C.woodLight, right: C.wood, top: C.sandLight });
  drawBox(ctx, 0.72, 0.38, 0.085, 0.085, 14, 11, { left: C.terraLight, right: C.terra, top: C.creamLight });
  drawBox(ctx, 0.56, 0.6, 0.09, 0.09, 0, 11, { left: C.creamLight, right: C.stone, top: C.creamLight });
  drawPot(ctx, 44, 28, 1.15, C.teal);
  drawPot(ctx, 56, 22, 0.9, C.terra);
  // Kranhaken
  line(ctx, -30, -54, -30, -70, C.woodDark, 3);
  line(ctx, -30, -70, -14, -70, C.woodDark, 3);
  line(ctx, -14, -70, -14, -58, C.inkSoft, 1.8);
  ctx.strokeStyle = C.inkSoft;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(-14, -55, 4, -0.2, Math.PI * 1.2);
  ctx.stroke();
};

ART.karawanserei = (ctx) => {
  groundShadow(ctx, 68, 34, 10, 8);
  // Hauptgebäude hinten
  const g = drawBox(ctx, 0, -0.16, 0.7, 0.42, 0, 44, { left: C.terraLight, right: C.terra, top: C.sandLight });
  // Zinnen
  for (const u of [-0.62, -0.36, -0.1, 0.16, 0.42, 0.66]) {
    drawBox(ctx, u - 0.1, -0.48, 0.055, 0.055, 44, 8, { left: C.creamLight, right: C.cream, top: C.creamLight });
  }
  // Fenster
  for (const t of [0.2, 0.62]) {
    faceArch(ctx, g.L, g.B, t - 0.05, t + 0.05, 22, 5, C.ink2);
    faceArch(ctx, g.B, g.R, t - 0.05, t + 0.05, 22, 5, C.ink2);
  }
  // Teppiche an der Wand
  for (const [t0, col, acc] of [[0.38, C.teal, C.creamLight], [0.46, C.sun, C.terraDark]]) {
    quadZ(ctx, g.L, g.B, t0, t0 + 0.07, 6, 24, col);
    quadZ(ctx, g.L, g.B, t0 + 0.015, t0 + 0.055, 10, 12, acc);
    quadZ(ctx, g.L, g.B, t0 + 0.015, t0 + 0.055, 18, 20, acc);
  }
  // Hofmauer vorne
  const w = drawBox(ctx, 0, 0.36, 0.7, 0.22, 0, 22, { left: C.creamLight, right: C.cream, top: C.creamLight });
  // Tor
  faceArch(ctx, w.B, w.R, 0.18, 0.6, 20, 10, C.tealDeep);
  faceArch(ctx, w.B, w.R, 0.2, 0.58, 17, 8, C.teal);
  dot(ctx, ...isoPt(0.48, 0.34, 9), 2, C.sun);
  faceArch(ctx, w.L, w.B, 0.32, 0.44, 12, 4, C.ink2);
  // Bodenfliesen im Hof
  diamond(ctx, 3, 2, 22, 11, C.sandLight);
  // Wachturm links
  drawBox(ctx, -0.52, -0.2, 0.16, 0.16, 0, 72, { left: C.creamLight, right: C.cream, top: C.sandLight });
  drawBox(ctx, -0.52, -0.2, 0.2, 0.2, 72, 7, { left: C.stoneLight, right: C.stone, top: C.creamLight });
  faceArch(ctx, geomBox(-0.52, -0.2, 0.16, 0.16, 0, 72).L, geomBox(-0.52, -0.2, 0.16, 0.16, 0, 72).B, 0.44, 0.56, 44, 4, C.ink2);
  faceArch(ctx, geomBox(-0.52, -0.2, 0.16, 0.16, 0, 72).L, geomBox(-0.52, -0.2, 0.16, 0.16, 0, 72).B, 0.38, 0.62, 22, 5, C.teal);
  // Kuppel auf Turm
  drawDome(ctx, -42, -85, 15, 6.5, 18, C.tealLight, C.teal, C.sun);
  dot(ctx, -42, -108, 3.2, C.sun);
  // Flagge
  line(ctx, -42, -110, -42, -128, C.woodDark, 2.4);
  poly(ctx, [[-42, -128], [-25, -123], [-42, -117]], C.sun);
  // Kisten & Sattel
  drawBox(ctx, 0.56, 0.5, 0.09, 0.09, 0, 12, { left: C.woodLight, right: C.wood, top: C.sunLight });
  drawBox(ctx, 0.68, 0.42, 0.07, 0.07, 0, 9, { left: C.terraLight, right: C.terra, top: C.creamLight });
  drawPot(ctx, 54, 30, 1, C.terra);
};

ART.schule = (ctx) => {
  groundShadow(ctx, 68, 34, 10, 8);
  // Hauptgebäude
  const g = drawBox(ctx, 0, -0.06, 0.7, 0.54, 0, 44, { left: C.creamLight, right: C.cream, top: C.sandLight });
  // Dachterrasse
  diamond(ctx, 0, -44, 40, 20, C.sandLighter);
  // Teal-gefliestes Portal
  faceArch(ctx, g.B, g.R, 0.3, 0.7, 38, 14, C.teal);
  faceArch(ctx, g.B, g.R, 0.35, 0.65, 32, 12, C.tealDeep);
  faceArch(ctx, g.B, g.R, 0.4, 0.6, 26, 9, C.ink2);
  quadZ(ctx, g.B, g.R, 0.4, 0.42, 0, 22, C.woodLight);
  // Fenster links
  for (const t of [0.2, 0.62]) {
    quadZ(ctx, g.L, g.B, t, t + 0.16, 18, 32, C.tealLight);
    faceArch(ctx, g.L, g.B, t + 0.025, t + 0.135, 29, 5, C.ink2);
  }
  // Kleine Kuppel
  drawDome(ctx, 0, -56, 22, 10, 26, C.tealLight, C.teal, C.sun);
  dot(ctx, 0, -85, 3.8, C.sun);
  line(ctx, 0, -89, 0, -98, C.sunDark, 2.2);
  // Bücherstapel & Bank
  for (let i = 0; i < 3; i++) {
    rrect(ctx, -56, 18 - i * 5, 19 - i * 2, 4.5, 1.2, [C.terra, C.teal, C.sun][i]);
  }
  line(ctx, 34, 16, 56, 10, C.woodDark, 3);
  line(ctx, 36, 16, 36, 22, C.woodDark, 2.4);
  line(ctx, 54, 11, 54, 17, C.woodDark, 2.4);
  rrect(ctx, 32, 11, 27, 4.5, 1.5, C.woodLight);
  // Schreibtafel
  rrect(ctx, 44, -6, 15, 11, 2, C.creamLight);
  line(ctx, 47, -2, 56, -2.5, C.inkSoft, 1.3);
  line(ctx, 47, 1.5, 54, 1, C.inkSoft, 1.3);
};

ART.tempel = (ctx) => {
  groundShadow(ctx, 68, 34, 10, 8);
  // Stufen
  drawBox(ctx, 0, 0.1, 0.9, 0.78, 0, 8, { left: C.stoneLight, right: C.stone, top: C.creamLight });
  drawBox(ctx, 0, 0.02, 0.76, 0.66, 8, 8, { left: C.creamLight, right: C.sandDark, top: C.cream });
  // Seitenflügel
  drawBox(ctx, -0.42, -0.12, 0.24, 0.26, 16, 30, { left: C.creamLight, right: C.cream, top: C.sandLight });
  drawBox(ctx, 0.42, -0.12, 0.24, 0.26, 16, 30, { left: C.creamLight, right: C.cream, top: C.sandLight });
  // Zentralbau
  const g = drawBox(ctx, 0, -0.16, 0.38, 0.28, 16, 42, { left: C.creamLight, right: C.cream, top: C.sandLight });
  // Großes Portal (frontal)
  faceArch(ctx, [-16, 28], [16, 28], 0, 1, 44, 16, C.teal);
  faceArch(ctx, [-12, 28], [12, 28], 0, 1, 38, 13, C.tealDeep);
  faceArch(ctx, [-8.5, 28], [8.5, 28], 0, 1, 31, 10, C.ink);
  ellipse(ctx, 0, -15, 4, 4, C.sun);
  ellipse(ctx, -1, -16, 1.8, 1.8, C.sunLight);
  // Säulen
  for (const x of [-29, 29]) {
    rrect(ctx, x - 4.5, -19, 9, 47, 2, C.creamLight);
    rrect(ctx, x + 0.5, -19, 4, 47, 2, C.cream);
    rrect(ctx, x - 7, -23, 14, 5, 1.6, C.sandLight);
    rrect(ctx, x - 7, 25, 14, 5, 1.6, C.sandLight);
    line(ctx, x - 1.5, -16, x - 1.5, 23, 'rgba(156,122,95,0.35)', 1.3);
  }
  // Kuppel
  drawDome(ctx, 0, -46, 34, 14, 42, C.terraLight, C.terra, C.sun);
  ellipse(ctx, 0, -46, 34, 14, null, 0, 'rgba(155,63,33,0.45)', 2);
  // Kuppelrippen
  ctx.strokeStyle = 'rgba(250,239,217,0.55)';
  ctx.lineWidth = 2;
  for (const f of [-0.55, 0, 0.55]) {
    ctx.beginPath();
    ctx.moveTo(0, -88);
    ctx.quadraticCurveTo(f * 36, -70, f * 44, -42);
    ctx.stroke();
  }
  // Goldene Spitze & Stern
  line(ctx, 0, -87, 0, -102, C.sunDark, 3);
  ellipse(ctx, 0, -106, 7, 7, C.sun);
  poly(ctx, [[0, -116], [2.5, -108], [10, -106], [3, -103], [0, -95], [-3, -103], [-10, -106], [-2.5, -108]], C.sunLight);
  // Kleine Sterne
  for (const [x, y] of [[-48, -72], [48, -76], [-56, -52]]) {
    dot(ctx, x, y, 2.2, C.sunLight);
    dot(ctx, x, y, 1, C.sun);
  }
  // Stufen vor dem Portal
  for (let i = 0; i < 3; i++) {
    rrect(ctx, -20 - i * 5, 29 + i * 4.5, 40 + i * 10, 5, 1.5, i % 2 ? C.stoneLight : C.creamLight);
  }
  // Schalen
  ellipse(ctx, -42, 24, 8, 3.4, C.stone);
  ellipse(ctx, -42, 22, 8, 3.4, C.sunLight);
  ellipse(ctx, 42, 24, 8, 3.4, C.stone);
  ellipse(ctx, 42, 22, 8, 3.4, C.sunLight);
  void g;
};

ART.oase_deko = (ctx) => {
  groundShadow(ctx, 29, 15, 5, 5, 0.12);
  // Ufer
  ellipse(ctx, 2, 2, 29, 13.5, C.sandDark);
  ellipse(ctx, 0, 0, 28, 13, C.sandLight);
  // Wasser
  ellipse(ctx, 2.5, 2.5, 23, 10.5, C.tealDeep);
  ellipse(ctx, 0, 0, 23, 10.5, C.teal);
  ellipse(ctx, -4, -2, 14, 5.2, C.tealLight);
  // Wellen
  ctx.strokeStyle = 'rgba(250,239,217,0.65)';
  ctx.lineWidth = 1.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-14, 3);
  ctx.quadraticCurveTo(-8, 0, -2, 3);
  ctx.quadraticCurveTo(4, 6, 10, 3);
  ctx.stroke();
  // Steine
  ellipse(ctx, -23, 7, 6.5, 3.4, C.stoneLight);
  ellipse(ctx, -22, 6, 5, 2.4, C.cream);
  ellipse(ctx, 21, 9, 5.5, 2.8, C.stone);
  ellipse(ctx, 20.5, 8.2, 4, 1.8, C.stoneLight);
  ellipse(ctx, 14, -10, 4, 2.2, C.stoneLight);
  // Seerosen
  for (const [x, y, s] of [[-8, 2, 1], [8, -3, 0.85], [12, 3, 0.7]]) {
    ellipse(ctx, x, y, 6 * s, 2.9 * s, C.green);
    poly(ctx, [[x, y], [x + 6 * s, y - 2 * s], [x + 5 * s, y + 1.6 * s]], C.teal);
    if (s === 1) { dot(ctx, x - 1, y - 1, 2.2, C.rose); dot(ctx, x - 1, y - 1, 0.9, C.sunLight); }
  }
  // Schilf
  for (const [bx, by, h] of [[-21, -3, 24], [-17, -6, 20], [-13, -7, 16], [20, -5, 19]]) {
    line(ctx, bx, by, bx - 2, by - h, C.greenDark, 2.2);
    line(ctx, bx + 3, by, bx + 2, by - h * 0.8, C.green, 2);
    ellipse(ctx, bx - 2, by - h - 2, 2, 4, C.wood);
  }
  // Blüten
  for (const [x, y] of [[-4, -6], [5, -7], [16, 2]]) {
    dot(ctx, x, y, 2, [C.rose, C.sun, C.terraLight][Math.abs(x) % 3]);
    dot(ctx, x, y, 0.8, C.creamLight);
  }
};

ART.laterne = (ctx) => {
  groundShadow(ctx, 14, 8, 4, 4, 0.14);
  drawBox(ctx, 0, 0, 0.15, 0.15, 0, 6, { left: C.stoneLight, right: C.stone, top: C.cream });
  // Pfosten
  line(ctx, 0, -4, 0, -68, C.ink2, 4.2);
  line(ctx, -1.3, -6, -1.3, -66, C.inkSoft, 1.4);
  // Arm
  ctx.strokeStyle = C.ink2;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -64);
  ctx.quadraticCurveTo(6, -72, 14, -66);
  ctx.stroke();
  // Aufhänger
  line(ctx, 14, -66, 14, -61, C.inkSoft, 2);
  // Laterne
  rrect(ctx, 9, -61, 10, 4, 1.5, C.ink2);
  poly(ctx, [[8, -46], [20, -46], [22, -36], [6, -36]], C.sun);
  poly(ctx, [[10, -46], [16, -46], [17, -36], [9, -36]], C.sunLight);
  line(ctx, 14, -46, 14, -36, C.sunDark, 1.4);
  rrect(ctx, 5, -36.5, 18, 3.4, 1.4, C.ink2);
  poly(ctx, [[14, -69], [20, -61], [8, -61]], C.terra);
  line(ctx, 14, -36, 14, -31, C.terra, 2);
  // Fußornament
  line(ctx, -5, -8, 6, -10, C.stone, 2);
};

ART.mauer = (ctx) => {
  groundShadow(ctx, 27, 14, 7, 6, 0.14);
  const g = drawBox(ctx, 0, 0, 0.42, 0.26, 0, 24, { left: C.stoneLight, right: C.stone, top: C.creamLight });
  // Zinnen
  for (const u of [-0.3, 0, 0.3]) {
    drawBox(ctx, u, 0, 0.065, 0.2, 24, 10, { left: C.creamLight, right: C.stone, top: C.creamLight });
  }
  // Fugen & Zierband
  quadZ(ctx, g.L, g.B, 0, 1, 12, 15, C.teal);
  quadZ(ctx, g.B, g.R, 0, 1, 12, 15, C.tealDark);
  for (const t of [0.28, 0.62]) {
    line(ctx, g.L[0] + (g.B[0] - g.L[0]) * t, g.L[1] + (g.B[1] - g.L[1]) * t - 24, g.L[0] + (g.B[0] - g.L[0]) * t, g.L[1] + (g.B[1] - g.L[1]) * t - 15, 'rgba(156,122,95,0.5)', 1.4);
    line(ctx, g.B[0] + (g.R[0] - g.B[0]) * t, g.B[1] + (g.R[1] - g.B[1]) * t - 24, g.B[0] + (g.R[0] - g.B[0]) * t, g.B[1] + (g.R[1] - g.B[1]) * t - 15, 'rgba(156,122,95,0.5)', 1.4);
  }
  line(ctx, -6, -8, 4, -11, 'rgba(120,90,65,0.45)', 1.4);
  line(ctx, 8, -5, 18, -8, 'rgba(120,90,65,0.45)', 1.4);
  // Schild-Emblem
  ellipse(ctx, 0, -6, 5, 2.8, C.sun);
  ellipse(ctx, 0, -6, 2.2, 1.2, C.terraDark);
};

// ---------- Sprite-Cache & Icons ----------

const DYNAMIC_TYPES = new Set(['dattelpalme']);
const buildingCache = new Map();

export function getBuildingSprite(type) {
  if (buildingCache.has(type)) return buildingCache.get(type);
  const def = BUILDINGS[type];
  const halfW = def.size[0] * 36;
  const halfH = def.size[1] * 18;
  const big = def.size[0] > 1 || def.size[1] > 1;
  const padX = 56;
  const padTop = big ? 204 : 176;
  const cssW = halfW * 2 + padX * 2;
  const cssH = padTop + halfH + 36;
  const S = 2;
  const canvas = document.createElement('canvas');
  canvas.width = cssW * S;
  canvas.height = cssH * S;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(S, 0, 0, S, 0, 0);
  ctx.translate(halfW + padX, padTop);
  (ART[type] ?? ART.zelt)(ctx, {});
  const sprite = { canvas, cssW, cssH, anchorX: halfW + padX, anchorY: padTop, halfW, halfH };
  buildingCache.set(type, sprite);
  return sprite;
}

export function isDynamicType(type) {
  return DYNAMIC_TYPES.has(type);
}

export function drawBuildingArt(ctx, type, opts = {}) {
  if (type === 'dattelpalme') {
    drawPalm(ctx, { time: opts.time ?? 0, health: opts.health ?? 100, seed: opts.seed ?? 0, wind: opts.wind ?? 1 });
    return;
  }
  const fn = ART[type];
  if (fn) fn(ctx, opts);
}

const iconCache = new Map();

export function buildingIconURL(type) {
  if (iconCache.has(type)) return iconCache.get(type);
  const def = BUILDINGS[type];
  const halfW = def.size[0] * 36;
  const halfH = def.size[1] * 18;
  const SIZE = 132;
  const S = 2;
  const c = document.createElement('canvas');
  c.width = SIZE * S;
  c.height = SIZE * S;
  const ctx = c.getContext('2d');
  ctx.scale(S, S);
  const artTop = -146;
  const artBottom = halfH + 30;
  const artW = halfW * 2 + 62;
  const artH = artBottom - artTop;
  const scale = Math.min((SIZE - 8) / artW, (SIZE - 8) / artH);
  const cy = (artTop + artBottom) / 2;
  ctx.translate(SIZE / 2, SIZE / 2);
  ctx.scale(scale, scale);
  ctx.translate(0, -cy);
  if (type === 'dattelpalme') drawPalm(ctx, { time: 0, health: 100, seed: 3, scale: 1.18, wind: 0.4, x: 0, y: 26 });
  else if (type === 'wassergraben') { ctx.translate(0, 12); (ART[type])(ctx, {}); }
  else (ART[type] ?? ART.zelt)(ctx, {});
  const url = c.toDataURL('image/png');
  iconCache.set(type, url);
  return url;
}

// Vorschau-Miniatur der Karte für den Startbildschirm
export function drawMapPreview(canvas, world) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cssW = canvas.clientWidth || 640;
  const cssH = canvas.clientHeight || 340;
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);
  const { map, starterPlan } = world;
  const W = map.w;
  const H = map.h;
  // Papierhintergrund
  ctx.fillStyle = '#ead2a1';
  ctx.fillRect(0, 0, cssW, cssH);
  const tw = 36;
  const th = 18;
  // Skalieren, dass die gesamte Raute mittig in die Vorschau passt
  const scale = Math.min((cssW - 30) / ((W + H) * tw / 2), (cssH - 34) / ((W + H - 2) * th / 2 + 18));
  const centerTx = (H - 1) * tw / 4;
  const centerTy = 14 + (W + H - 2) * th / 4;
  const colors = {
    sand: '#edcd94', dune: '#e4bd82', fertile: '#c3b57f', clay: '#cf8760', rock: '#c7a18b', water: '#1c9e99',
  };
  ctx.save();
  ctx.translate(cssW / 2, cssH / 2);
  ctx.scale(scale, scale);
  ctx.translate(-centerTx, -centerTy);
  // Karten-Schatten (leicht versetzte Raute unter der Karte)
  const halfW = (W + H) * tw / 4;
  const halfH = (W + H) * th / 4;
  poly(ctx, [[centerTx + 5, centerTy - halfH + 12], [centerTx + halfW + 5, centerTy + 12], [centerTx + 5, centerTy + halfH + 12], [centerTx - halfW + 5, centerTy + 12]], 'rgba(31,36,71,0.16)');
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const t = map.tiles[y * W + x];
      const cx = (x - y) * tw / 2 + (H - 1) * tw / 4;
      const cy = (x + y) * th / 2 + 14;
      let col = colors[t.t] ?? colors.sand;
      if (t.t === 'dune') col = t.h > 0.5 ? '#dcb276' : '#e4bd82';
      if (t.t === 'rock') col = t.h > 0.5 ? '#a98977' : '#c7a18b';
      poly(ctx, [[cx, cy - th / 2], [cx + tw / 2, cy], [cx, cy + th / 2], [cx - tw / 2, cy]], col);
      if (t.t === 'rock') poly(ctx, [[cx, cy - th / 2 - 6 - t.h * 8], [cx + 8, cy - 1], [cx - 7, cy - 1]], '#e7d2c2');
      if (t.t === 'clay') poly(ctx, [[cx, cy - th / 2], [cx + tw / 2, cy], [cx, cy + th / 2], [cx - tw / 2, cy]], 'rgba(236,154,114,0.35)');
      if (t.t === 'water') { dot(ctx, cx, cy, 2.2, 'rgba(143,222,211,0.8)'); }
    }
  }
  // Startmarkierung
  if (starterPlan) {
    const p = starterPlan.well;
    const sx = (p.x - p.y) * tw / 2 + (H - 1) * tw / 4;
    const sy = (p.x + p.y) * th / 2 + 14;
    ellipse(ctx, sx, sy, 13, 7, 'rgba(247,236,214,0.75)');
    for (let i = 0; i < 10; i++) {
      const a = i * 0.8;
      line(ctx, sx + Math.cos(a) * 7, sy + Math.sin(a) * 4, sx + Math.cos(a) * 12, sy + Math.sin(a) * 7, C.terra, 2.2);
    }
    dot(ctx, sx, sy, 4, C.terra);
  }
  ctx.restore();
  // Vignette / Riso-Punkte
  ctx.save();
  ctx.globalAlpha = 0.12;
  ctx.fillStyle = C.ink;
  for (let y = 8; y < cssH; y += 9) for (let x = (y % 18) / 2; x < cssW; x += 9) {
    if (x > cssW * 0.55 || y > cssH * 0.7) ctx.fillRect(x, y, 1.4, 1.4);
  }
  ctx.restore();
}

export { ART };
