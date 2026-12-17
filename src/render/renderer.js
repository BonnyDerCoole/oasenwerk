// Canvas-Renderer: isometrische Karte, Gebäude, Bewohner, Karawanen, Wetter, Licht und Startbildschirm-Szene

import { TILE_W, TILE_H, GRID_W, GRID_H, clamp, getCalendar, tileIndex } from '../game/constants.js';
import { BUILDINGS } from '../game/buildings.js';
import { activeWeather, weatherForecast } from '../game/economy.js';
import { C } from './palette.js';
import {
  getTileSprite, getBuildingSprite, drawBuildingArt, drawPalm, isDynamicType,
  TILE_SPRITE, buildingIconURL, drawMapPreview,
} from './sprites.js';
import { findPath } from '../game/path.js';

const HALF_W = TILE_W / 2;
const HALF_H = TILE_H / 2;
const MIN_ZOOM = 0.34;
const MAX_ZOOM = 1.9;

function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function fillPoly(ctx, pts, fill, stroke, lw = 1) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
}

function fillEllipse(ctx, cx, cy, rx, ry, fill, rot = 0) {
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, rot, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}

function rr(ctx, x, y, w, h, r, fill, stroke, lw = 1) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
}

// ---------- FX-Daten (Lichter, Rauch) ----------

const BUILDING_FX = {
  zelt: { lights: [{ x: -1, y: -8, r: 20, soft: true }] },
  lehmhaus: { smoke: [{ x: 18, y: -56, scale: 0.5, home: true }], lights: [{ x: 12, y: -24, r: 24 }] },
  toepferei: { smoke: [{ x: -2, y: -66, scale: 1 }], lights: [{ x: 21, y: -4, r: 28 }] },
  gewuerzstand: { smoke: [{ x: 0, y: -40, scale: 0.55, always: false }], lights: [{ x: 0, y: -18, r: 38 }] },
  marktplatz: { lights: [{ x: -30, y: -36, r: 36 }, { x: 29, y: -40, r: 36 }, { x: 0, y: 0, r: 30 }] },
  karawanserei: { lights: [{ x: 14, y: -10, r: 36 }, { x: -42, y: -94, r: 26, soft: true }] },
  schule: { lights: [{ x: -16, y: -24, r: 26 }, { x: 16, y: -16, r: 28 }, { x: 0, y: -56, r: 22, soft: true }] },
  tempel: { lights: [{ x: -29, y: -8, r: 30 }, { x: 29, y: -8, r: 30 }, { x: 0, y: -22, r: 34 }, { x: 0, y: -56, r: 26, soft: true }] },
  laterne: { lights: [{ x: 14, y: -46, r: 78, strong: true }] },
  weberei: { lights: [{ x: 15, y: -16, r: 26, soft: true }] },
  ziegenstall: { smoke: [{ x: 28, y: -8, scale: 0.4, evening: true }], lights: [{ x: 24, y: -30, r: 22, soft: true }] },
};

const MARKER_INFO = {
  'Verwelkt': { kind: 'drop', tone: 'danger' },
  'Dürstet': { kind: 'drop', tone: 'warn' },
  'Keine Arbeiter': { kind: 'worker', tone: 'warn' },
  'Nicht angeschlossen': { kind: 'canal', tone: 'warn' },
  'Kein Lehm': { kind: 'box', tone: 'warn' },
  'Keine Wolle': { kind: 'box', tone: 'warn' },
  'Keine Gewürze': { kind: 'box', tone: 'warn' },
  'Lager voll': { kind: 'box', tone: 'info' },
};

function markerForBuilding(b) {
  if (!b.complete || !b.runtime) return null;
  const st = b.runtime.status ?? '';
  for (const key of Object.keys(MARKER_INFO)) {
    if (st.startsWith(key)) return MARKER_INFO[key];
  }
  if (st.startsWith('Wenig ')) return { kind: 'box', tone: 'warn' };
  if (st.startsWith('Dürstet')) return { kind: 'drop', tone: 'warn' };
  if (st.startsWith('Baustelle')) return null;
  return null;
}

// ---------- Hintergrund-Muster ----------

let bgPattern = null;
function getBackgroundPattern(ctx) {
  if (bgPattern) return bgPattern;
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 160;
  const x = c.getContext('2d');
  x.fillStyle = '#e2c38c';
  x.fillRect(0, 0, 160, 160);
  const rnd = seededRandom(99);
  for (let i = 0; i < 70; i++) {
    const px = rnd() * 160;
    const py = rnd() * 160;
    const r = 0.8 + rnd() * 1.8;
    x.globalAlpha = 0.12 + rnd() * 0.14;
    x.fillStyle = rnd() > 0.5 ? C.sandDeep : C.creamLight;
    x.beginPath();
    x.arc(px, py, r, 0, Math.PI * 2);
    x.fill();
  }
  x.globalAlpha = 0.1;
  x.strokeStyle = C.sandDeep;
  x.lineWidth = 1.2;
  for (let i = 0; i < 4; i++) {
    x.beginPath();
    x.moveTo(0, 20 + i * 40);
    x.quadraticCurveTo(40, 10 + i * 40, 80, 25 + i * 40);
    x.quadraticCurveTo(120, 40 + i * 40, 160, 22 + i * 40);
    x.stroke();
  }
  bgPattern = ctx.createPattern(c, 'repeat');
  return bgPattern;
}

// ---------- Startbildschirm-Szene ----------

export class AttractScene {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.raf = 0;
    this.running = false;
    this.t0 = performance.now();
    this.resize();
    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.canvas.width = Math.round(this.w * dpr);
    this.canvas.height = Math.round(this.h * dpr);
    this.dpr = dpr;
    if (!this.running) this.draw(0);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.t0 = performance.now();
    const loop = (now) => {
      if (!this.running) return;
      this.draw((now - this.t0) / 1000);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  destroy() {
    this.stop();
    window.removeEventListener('resize', this._onResize);
  }

  draw(t) {
    const ctx = this.ctx;
    const w = this.w;
    const h = this.h;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    // Szenenkoordinaten 1440×810, Ausschnitt so wählen, dass die Oase rechts gut sichtbar bleibt
    const scale = Math.max(w / 1440, h / 900);
    const targetX = w >= 900 ? w * 0.68 : w * 0.62;
    const offX = targetX - 1000 * scale;
    const offY = h * 0.62 - 610 * scale;
    ctx.save();
    ctx.translate(offX, offY);
    ctx.scale(scale, scale);
    this.drawScene(ctx, t);
    ctx.restore();
  }

  drawScene(ctx, t) {
    // Himmel
    ctx.fillStyle = '#f1d2a0';
    ctx.fillRect(-200, -200, 1900, 1100);
    ctx.fillStyle = '#f4dcb2';
    ctx.fillRect(-200, 330, 1900, 260);
    ctx.fillStyle = '#f6e3c0';
    ctx.beginPath();
    ctx.moveTo(-200, 120);
    ctx.quadraticCurveTo(300, 80, 760, 160);
    ctx.quadraticCurveTo(1200, 230, 1700, 110);
    ctx.lineTo(1700, -200);
    ctx.lineTo(-200, -200);
    ctx.closePath();
    ctx.fill();
    // Rasterpunkte im Himmel
    ctx.save();
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = C.terra;
    for (let y = 0; y < 420; y += 16) {
      for (let x = 0; x < 1700; x += 16) {
        const d = Math.hypot(x - 120, y - 60) / 520;
        if (d < 1 && (x + y) % 32 === 0) ctx.fillRect(x, y, 2.4, 2.4);
      }
    }
    ctx.restore();

    // Sonne mit Riso-Versatz
    const sunX = 1010;
    const sunY = 252;
    fillEllipse(ctx, sunX + 30, sunY + 18, 158, 150, 'rgba(201,92,53,0.85)');
    fillEllipse(ctx, sunX + 14, sunY + 8, 148, 142, 'rgba(24,156,150,0.85)');
    fillEllipse(ctx, sunX, sunY, 146, 140, C.sun);
    fillEllipse(ctx, sunX - 18, sunY - 20, 112, 106, C.sunLight);
    // Sonnenstrahlen
    ctx.save();
    ctx.translate(sunX, sunY);
    ctx.rotate(t * 0.02);
    ctx.strokeStyle = 'rgba(242,181,68,0.75)';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const r0 = 178;
      const r1 = i % 2 ? 208 : 224;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
      ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
      ctx.stroke();
    }
    ctx.restore();

    // Wolkenbänder
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = C.creamLight;
    const cloud = (x, y, s) => {
      ctx.beginPath();
      ctx.ellipse(x, y, 90 * s, 16 * s, 0, 0, Math.PI * 2);
      ctx.ellipse(x + 46 * s, y - 9 * s, 54 * s, 14 * s, 0, 0, Math.PI * 2);
      ctx.ellipse(x - 48 * s, y + 4 * s, 44 * s, 10 * s, 0, 0, Math.PI * 2);
      ctx.fill();
    };
    cloud(300 + Math.sin(t * 0.04) * 24, 172, 1.15);
    cloud(690 + Math.sin(t * 0.03 + 1) * 18, 120, 0.9);
    cloud(1280 + Math.sin(t * 0.035 + 2) * 20, 200, 0.8);
    ctx.restore();

    // Vögel
    ctx.strokeStyle = 'rgba(31,36,71,0.65)';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      const bx = ((t * (26 + i * 4) + i * 340) % 1900) - 150;
      const by = 180 + (i % 3) * 52 + Math.sin(t * 0.8 + i * 1.7) * 14;
      const flap = Math.sin(t * 6.5 + i * 1.2) * 5;
      ctx.beginPath();
      ctx.moveTo(bx - 12, by - flap);
      ctx.quadraticCurveTo(bx - 5, by - 5, bx, by);
      ctx.quadraticCurveTo(bx + 5, by - 5, bx + 12, by - flap);
      ctx.stroke();
    }

    // Ferne Dünen
    ctx.fillStyle = '#d7a36c';
    ctx.beginPath();
    ctx.moveTo(-200, 470);
    ctx.quadraticCurveTo(120, 380, 420, 440);
    ctx.quadraticCurveTo(700, 500, 960, 420);
    ctx.quadraticCurveTo(1240, 330, 1700, 450);
    ctx.lineTo(1700, 900);
    ctx.lineTo(-200, 900);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(201,92,53,0.35)';
    ctx.beginPath();
    ctx.moveTo(700, 480);
    ctx.quadraticCurveTo(960, 420, 1180, 372);
    ctx.quadraticCurveTo(1040, 470, 900, 520);
    ctx.closePath();
    ctx.fill();

    // Ferne Stadt-Silhouette
    this.drawTown(ctx, 1170, 404, t);

    // Mittlere Düne mit Karawane
    ctx.fillStyle = '#e7bf87';
    ctx.beginPath();
    ctx.moveTo(-200, 560);
    ctx.quadraticCurveTo(160, 450, 500, 540);
    ctx.quadraticCurveTo(760, 612, 1010, 560);
    ctx.quadraticCurveTo(1300, 500, 1700, 580);
    ctx.lineTo(1700, 950);
    ctx.lineTo(-200, 950);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(184,138,84,0.45)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(120 + i * 40, 548 + i * 18);
      ctx.quadraticCurveTo(190 + i * 30, 522 + i * 22, 280 + i * 26, 540 + i * 22);
      ctx.stroke();
    }
    // Karawane auf der Düne
    const cx = 560 + ((t * 14) % 640);
    for (let i = 2; i >= 0; i--) {
      this.drawCamelSilhouette(ctx, cx - i * 58, 512 + i * 10 + Math.sin(i * 4) * 4, 1.0 - i * 0.05, t, i);
    }

    // Vordere Düne (Sand)
    ctx.fillStyle = '#eccb96';
    ctx.beginPath();
    ctx.moveTo(-200, 650);
    ctx.quadraticCurveTo(200, 560, 520, 640);
    ctx.quadraticCurveTo(700, 684, 840, 668);
    ctx.quadraticCurveTo(1120, 720, 1420, 640);
    ctx.quadraticCurveTo(1600, 600, 1750, 640);
    ctx.lineTo(1750, 980);
    ctx.lineTo(-200, 980);
    ctx.closePath();
    ctx.fill();
    // Dünenkamm
    ctx.strokeStyle = 'rgba(250,239,217,0.8)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-100, 630);
    ctx.quadraticCurveTo(200, 565, 500, 636);
    ctx.stroke();

    // Oase-Teich
    this.drawOasis(ctx, 1010, 678, t);

    // Palmen
    drawPalm(ctx, { x: 872, y: 700, scale: 2.55, time: t, seed: 3, health: 100, wind: 1 });
    drawPalm(ctx, { x: 1160, y: 690, scale: 2.9, time: t, seed: 8, health: 100, wind: 1 });
    drawPalm(ctx, { x: 1276, y: 752, scale: 2.2, time: t, seed: 5, health: 100, wind: 1 });
    drawPalm(ctx, { x: 818, y: 770, scale: 2.0, time: t, seed: 11, health: 100, wind: 1 });

    // Schilf und Blumen am Ufer
    for (let i = 0; i < 16; i++) {
      const bx = 800 + i * 28 + Math.sin(i * 2.3) * 10;
      const by = 760 + Math.sin(i * 1.7) * 22;
      const sway = Math.sin(t * 1.6 + i) * 5;
      ctx.strokeStyle = i % 3 === 0 ? C.greenDark : C.green;
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.quadraticCurveTo(bx + 4, by - 24, bx + sway, by - 42 - (i % 4) * 6);
      ctx.stroke();
      if (i % 5 === 0) fillEllipse(ctx, bx + sway, by - 46, 4, 8, C.wood);
      if (i % 4 === 1) {
        fillEllipse(ctx, bx + 6, by - 8, 8, 8, i % 8 === 1 ? C.rose : C.sun);
        fillEllipse(ctx, bx + 5, by - 9, 3.4, 3.4, C.creamLight);
      }
    }

    // Vordergrund-Silhouette
    ctx.fillStyle = '#c9754a';
    ctx.beginPath();
    ctx.moveTo(-200, 860);
    ctx.quadraticCurveTo(100, 790, 380, 836);
    ctx.quadraticCurveTo(560, 866, 720, 900);
    ctx.lineTo(720, 1000);
    ctx.lineTo(-200, 1000);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#1f2447';
    ctx.beginPath();
    ctx.moveTo(-200, 930);
    ctx.quadraticCurveTo(120, 876, 430, 920);
    ctx.quadraticCurveTo(620, 946, 880, 1000);
    ctx.lineTo(-200, 1000);
    ctx.closePath();
    ctx.fill();
    // Gräser im Vordergrund
    for (let i = 0; i < 12; i++) {
      const gx = 20 + i * 58;
      const gy = 922 + Math.sin(i * 1.9) * 10;
      const sway = Math.sin(t * 1.4 + i) * 8;
      ctx.strokeStyle = 'rgba(243,226,195,0.45)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(gx, gy + 20);
      ctx.quadraticCurveTo(gx + 2, gy - 12, gx + sway, gy - 42 - (i % 3) * 14);
      ctx.stroke();
    }

    // Staubpartikel
    ctx.fillStyle = 'rgba(255,248,234,0.55)';
    for (let i = 0; i < 34; i++) {
      const px = ((i * 197 + t * (8 + (i % 5) * 3)) % 1700) - 100;
      const py = 160 + ((i * 83) % 700) + Math.sin(t * 0.5 + i) * 14;
      ctx.beginPath();
      ctx.arc(px, py, 1.4 + (i % 3), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawTown(ctx, x, y, t) {
    ctx.save();
    ctx.translate(x, y);
    // Stadtmauer & Häuser
    const blocks = [
      [-120, 0, 78, 46, C.clay], [-34, -6, 54, 60, C.terraLight], [30, 2, 70, 42, C.cream],
      [104, -4, 46, 58, C.clayLight], [154, 8, 56, 36, C.terra],
    ];
    ctx.fillStyle = 'rgba(31,36,71,0.12)';
    ctx.beginPath();
    ctx.ellipse(0, 26, 230, 34, 0, 0, Math.PI * 2);
    ctx.fill();
    for (const [bx, by, bw, bh, col] of blocks) {
      ctx.fillStyle = col;
      rr(ctx, bx, by, bw, bh, 4, col);
      ctx.fillStyle = 'rgba(31,36,71,0.2)';
      ctx.fillRect(bx + bw - 12, by + 4, 12, bh - 4);
      ctx.fillStyle = C.ink2;
      for (let i = 0; i < 2; i++) {
        const wx = bx + 12 + i * 20;
        rr(ctx, wx, by + bh * 0.3, 8, 12, 3, C.ink2);
      }
    }
    // Kuppel
    ctx.fillStyle = C.teal;
    ctx.beginPath();
    ctx.arc(57, -58, 24, Math.PI, 0);
    ctx.quadraticCurveTo(57, -46, 33, -46);
    ctx.lineTo(81, -46);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = C.tealLight;
    ctx.beginPath();
    ctx.arc(57, -58, 24, Math.PI, Math.PI * 1.55);
    ctx.lineTo(57, -46);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = C.terra;
    ctx.fillRect(34, -48, 46, 8);
    ctx.fillRect(55, -92, 4, 14);
    // Turm mit Fahne
    ctx.fillStyle = C.cream;
    rr(ctx, -62, -72, 28, 108, 3, C.cream);
    ctx.fillStyle = 'rgba(31,36,71,0.16)';
    ctx.fillRect(-44, -70, 8, 104);
    ctx.fillStyle = C.terra;
    ctx.fillRect(-66, -78, 36, 8);
    ctx.fillStyle = C.teal;
    for (let i = 0; i < 3; i++) ctx.fillRect(-60 + i * 9, -100, 6, 20);
    ctx.strokeStyle = C.woodDark;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-48, -100);
    ctx.lineTo(-48, -132);
    ctx.stroke();
    const wave = Math.sin(t * 2.6) * 5;
    ctx.fillStyle = C.sun;
    ctx.beginPath();
    ctx.moveTo(-48, -132);
    ctx.quadraticCurveTo(-30, -128 + wave, -16, -124 - wave * 0.5);
    ctx.lineTo(-48, -114);
    ctx.closePath();
    ctx.fill();
    // kleine Palmen
    for (const [px, py, s] of [[-150, 14, 0.45], [214, 8, 0.5], [84, 12, 0.4]]) {
      ctx.strokeStyle = C.wood;
      ctx.lineWidth = 5 * s + 2;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.quadraticCurveTo(px - 6 * s, py - 50 * s, px + 8 * s, py - 86 * s);
      ctx.stroke();
      for (let i = 0; i < 6; i++) {
        const a = -Math.PI + (i / 5) * Math.PI + Math.sin(t * 1.5 + i) * 0.03;
        ctx.strokeStyle = i % 2 ? C.green : C.greenDark;
        ctx.lineWidth = 8 * s;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(px + 8 * s, py - 86 * s);
        ctx.quadraticCurveTo(px + 8 * s + Math.cos(a) * 36 * s, py - 100 * s, px + 8 * s + Math.cos(a) * 62 * s, py - 86 * s + Math.sin(a) * 26 * s + 24 * s);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  drawOasis(ctx, x, y, t) {
    ctx.save();
    ctx.translate(x, y);
    // Ufersaum mit Versatz
    fillEllipse(ctx, 14, 18, 330, 112, 'rgba(184,138,84,0.65)');
    fillEllipse(ctx, -4, 4, 322, 106, '#e3bd83');
    fillEllipse(ctx, 10, 12, 284, 86, C.tealDeep);
    fillEllipse(ctx, -6, 2, 288, 88, C.teal);
    fillEllipse(ctx, -34, -14, 220, 56, 'rgba(92,200,189,0.42)');
    fillEllipse(ctx, 90, 28, 150, 40, 'rgba(11,85,89,0.3)');
    // Wellenlinien
    ctx.strokeStyle = 'rgba(250,239,217,0.65)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    for (let i = 0; i < 5; i++) {
      const ox = -150 + ((i * 73 + t * 16) % 320);
      const oy = -34 + i * 20 + Math.sin(i * 2) * 6;
      ctx.globalAlpha = 0.35 + 0.25 * Math.sin(t * 1.2 + i);
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.quadraticCurveTo(ox + 22, oy - 9, ox + 46, oy);
      ctx.quadraticCurveTo(ox + 70, oy + 9, ox + 96, oy);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // Seerosen
    for (const [lx, ly, s] of [[-112, 20, 1.2], [56, -14, 1.0], [150, 26, 0.9], [-24, 44, 0.85]]) {
      fillEllipse(ctx, lx, ly, 30 * s, 13 * s, C.green);
      fillPoly(ctx, [[lx, ly], [lx + 30 * s, ly - 9 * s], [lx + 25 * s, ly + 8 * s]], C.teal);
      fillEllipse(ctx, lx - 4 * s, ly - 3 * s, 9 * s, 9 * s, C.rose);
      fillEllipse(ctx, lx - 5 * s, ly - 4 * s, 4 * s, 4 * s, C.sunLight);
    }
    // Steine am Ufer
    for (const [sx, sy, ss, col] of [[-280, 68, 1.2, C.stoneLight], [252, 62, 1.1, C.stone], [186, 86, 0.8, C.cream], [-198, 92, 0.8, C.stone]]) {
      fillEllipse(ctx, sx + 6, sy + 6, 30 * ss, 14 * ss, 'rgba(31,36,71,0.16)');
      fillEllipse(ctx, sx, sy, 31 * ss, 15 * ss, col);
      fillEllipse(ctx, sx - 6 * ss, sy - 4 * ss, 19 * ss, 8 * ss, col === C.stone ? C.stoneLight : C.creamLight);
    }
    ctx.restore();
  }

  drawCamelSilhouette(ctx, x, y, s, t, idx) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    const step = Math.sin(t * 4.2 + idx * 1.8) * 5;
    ctx.fillStyle = 'rgba(31,36,71,0.14)';
    fillEllipse(ctx, 6, 20, 38, 7, 'rgba(31,36,71,0.14)');
    ctx.strokeStyle = '#7a4a2e';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    for (const [lx, dir] of [[-18, 1], [-8, -1], [12, 1], [22, -1]]) {
      ctx.beginPath();
      ctx.moveTo(lx, 2);
      ctx.lineTo(lx + dir * step * 0.5, 20);
      ctx.stroke();
    }
    ctx.fillStyle = '#9b4b2c';
    fillEllipse(ctx, 0, -8, 30, 16, '#9b4b2c');
    fillEllipse(ctx, -4, -24, 14, 13, '#9b4b2c');
    fillEllipse(ctx, -3, -27, 9, 8, '#b95c38');
    ctx.strokeStyle = '#9b4b2c';
    ctx.lineWidth = 11;
    ctx.beginPath();
    ctx.moveTo(22, -12);
    ctx.quadraticCurveTo(42, -24, 40, -42);
    ctx.stroke();
    fillEllipse(ctx, 45, -44, 11, 8, '#9b4b2c', 0.25);
    fillPoly(ctx, [[36, -50], [34, -60], [42, -52]], '#7a4a2e');
    fillEllipse(ctx, 40, -58, 7, 5, '#c95c35');
    ctx.fillStyle = C.teal;
    rr(ctx, -13, -18, 24, 17, 3, C.teal);
    ctx.fillStyle = C.creamLight;
    ctx.fillRect(-10, -12, 18, 3);
    ctx.fillStyle = C.sun;
    rr(ctx, -22, -20, 11, 13, 3, C.sun);
    ctx.strokeStyle = '#7a4a2e';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-28, -10);
    ctx.quadraticCurveTo(-36, -2, -32, 6);
    ctx.stroke();
    ctx.restore();
  }
}

// ---------- Spiel-Renderer ----------

export class GameRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.camera = { x: 0, y: 0, zoom: 0.8 };
    this.vw = 1280;
    this.vh = 800;
    this.dpr = 1;
    this.state = null;
    this.time = 0;
    this.resize();
    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
    this._initParticles();
  }

  destroy() {
    window.removeEventListener('resize', this._onResize);
  }

  _initParticles() {
    const rnd = seededRandom(20261217);
    this.rain = Array.from({ length: 130 }, () => ({
      x: rnd(), y: rnd(), len: 12 + rnd() * 16, sp: 0.65 + rnd() * 0.6, w: 0.8 + rnd() * 1.1,
    }));
    this.storm = Array.from({ length: 85 }, () => ({
      x: rnd(), y: rnd(), len: 30 + rnd() * 90, sp: 0.5 + rnd() * 1.1, w: 1 + rnd() * 2.4, a: 0.12 + rnd() * 0.3,
    }));
    this.dust = Array.from({ length: 46 }, () => ({
      x: rnd(), y: rnd(), r: 0.6 + rnd() * 1.7, sp: 0.01 + rnd() * 0.025, ph: rnd() * 6.28, a: 0.08 + rnd() * 0.16,
    }));
    this.motes = Array.from({ length: 60 }, () => ({ x: rnd(), y: rnd(), r: 1 + rnd() * 2.5, sp: 18 + rnd() * 34, ph: rnd() * 6.28 }));
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.vw = Math.max(320, Math.round(rect.width || window.innerWidth || 1280));
    this.vh = Math.max(320, Math.round(rect.height || window.innerHeight || 800));
    const w = Math.round(this.vw * this.dpr);
    const h = Math.round(this.vh * this.dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  setState(state) {
    this.state = state;
  }

  // ----- Kamera & Koordinaten -----

  tileToWorld(x, y) {
    return { x: (x - y) * HALF_W, y: (x + y) * HALF_H };
  }

  worldToTile(wx, wy) {
    return { x: wy / TILE_H + wx / TILE_W, y: wy / TILE_H - wx / TILE_W };
  }

  clientToWorld(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    return {
      x: (sx - this.vw / 2) / this.camera.zoom + this.camera.x,
      y: (sy - this.vh / 2) / this.camera.zoom + this.camera.y,
    };
  }

  clientToTile(clientX, clientY) {
    const w = this.clientToWorld(clientX, clientY);
    const t = this.worldToTile(w.x, w.y);
    const x = Math.round(t.x);
    const y = Math.round(t.y);
    return { x, y, inside: x >= 0 && y >= 0 && x < GRID_W && y < GRID_H };
  }

  worldToClient(wx, wy) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: (wx - this.camera.x) * this.camera.zoom + this.vw / 2 + rect.left,
      y: (wy - this.camera.y) * this.camera.zoom + this.vh / 2 + rect.top,
    };
  }

  clampCamera() {
    const c = this.camera;
    c.zoom = clamp(c.zoom, MIN_ZOOM, MAX_ZOOM);
    c.x = clamp(c.x, -1560, 1560);
    c.y = clamp(c.y, -260, 1720);
  }

  centerOnTile(tx, ty, opts = {}) {
    const w = this.tileToWorld(tx, ty);
    const zoom = clamp(opts.zoom ?? this.camera.zoom, MIN_ZOOM, MAX_ZOOM);
    this.camera.zoom = zoom;
    this.camera.x = w.x - (opts.offsetX ?? 0) / zoom;
    this.camera.y = w.y - (opts.offsetY ?? 0) / zoom;
    this.clampCamera();
  }

  focusOasis(state, opts = {}) {
    const cx = state.map.cx ?? 20;
    const cy = state.map.cy ?? 20;
    const zoom = opts.initial ? (this.vw >= 1100 ? 0.82 : this.vw >= 700 ? 0.7 : 0.56) : this.camera.zoom;
    this.centerOnTile(cx + 1.6, cy + 0.6, { zoom, offsetX: opts.offsetX ?? 0, offsetY: opts.offsetY ?? 10 });
  }

  fitMap() {
    this.camera.zoom = clamp(Math.min(this.vw / 3200, (this.vh - 80) / 1800), MIN_ZOOM, MAX_ZOOM);
    this.camera.x = 0;
    this.camera.y = 702 - 20 / this.camera.zoom;
    this.clampCamera();
  }

  panByPixels(dx, dy) {
    this.camera.x -= dx / this.camera.zoom;
    this.camera.y -= dy / this.camera.zoom;
    this.clampCamera();
  }

  zoomAtScreen(clientX, clientY, factor) {
    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const before = this.clientToWorld(clientX, clientY);
    const z = clamp(this.camera.zoom * factor, MIN_ZOOM, MAX_ZOOM);
    this.camera.zoom = z;
    this.camera.x = before.x - (sx - this.vw / 2) / z;
    this.camera.y = before.y - (sy - this.vh / 2) / z;
    this.clampCamera();
  }

  // ----- Hauptzeichnung -----

  render(state, time, view = {}) {
    if (!state || !state.map) return;
    this.state = state;
    this.time = time;
    if (!this.vw || !this.vh) this.resize();
    const ctx = this.ctx;
    const { vw, vh, dpr, camera } = this;
    const zoom = camera.zoom;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = getBackgroundPattern(ctx);
    ctx.fillRect(0, 0, vw, vh);

    const cal = getCalendar(state.time.total);
    const hour = cal.hour;
    const weatherId = activeWeather(state);
    const darkness = this.getDarkness(hour, weatherId);

    // Weltkoordinaten
    ctx.setTransform(dpr * zoom, 0, 0, dpr * zoom, dpr * (vw / 2 - camera.x * zoom), dpr * (vh / 2 - camera.y * zoom));
    const x0 = camera.x - vw / 2 / zoom;
    const x1 = camera.x + vw / 2 / zoom;
    const y0 = camera.y - vh / 2 / zoom;
    const y1 = camera.y + vh / 2 / zoom;
    const visible = (wx, wy, mx = 150, myTop = 240, myBot = 80) =>
      wx > x0 - mx && wx < x1 + mx && wy > y0 - myTop && wy < y1 + myBot;

    this.drawMapShadow(ctx);
    this.drawTerrain(ctx, state, x0, x1, y0, y1, visible, time, weatherId);
    this.drawWaterOverlay(ctx, state, view, x0, x1, y0, y1, visible);
    this.drawEntities(ctx, state, view, time, hour, weatherId, zoom, visible);

    // Vögel (Bildschirmkoordinaten, vor der Nacht)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (darkness < 0.32 && weatherId !== 'sandstorm' && weatherId !== 'rain') this.drawBirds(ctx, time, weatherId);

    // Abendröte
    const glow = this.getSunsetGlow(hour);
    if (glow > 0.01) {
      ctx.fillStyle = `rgba(222,120,68,${0.13 * glow})`;
      ctx.fillRect(0, 0, vw, vh);
    }

    // Nachtblau
    if (darkness > 0.01) {
      ctx.fillStyle = `rgba(20,24,58,${darkness})`;
      ctx.fillRect(0, 0, vw, vh);
    }

    // Weltkoordinaten für Lichter, Wetter, Markierungen, Vorschau
    ctx.setTransform(dpr * zoom, 0, 0, dpr * zoom, dpr * (vw / 2 - camera.x * zoom), dpr * (vh / 2 - camera.y * zoom));
    if (darkness > 0.02) this.drawLights(ctx, state, darkness, zoom, visible);

    // Wetter in Bildschirmkoordinaten
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.drawWeather(ctx, weatherId, time, hour, darkness);

    // Vorschau, Auswahl, Status-Markierungen (immer gut lesbar)
    ctx.setTransform(dpr * zoom, 0, 0, dpr * zoom, dpr * (vw / 2 - camera.x * zoom), dpr * (vh / 2 - camera.y * zoom));
    this.drawSelection(ctx, state, view, zoom);
    this.drawPreview(ctx, state, view, zoom, time, weatherId);
    this.drawMarkers(ctx, state, zoom, time, visible);
  }

  getDarkness(hour, weatherId) {
    let d;
    if (hour >= 20 || hour < 5) d = 0.56;
    else if (hour >= 18) { const t = (hour - 18) / 2; d = 0.56 * t * t * (3 - 2 * t); }
    else if (hour < 6.5) { const t = 1 - (hour - 5) / 1.5; d = 0.56 * Math.max(0, t) ** 1.4; }
    else d = 0;
    if (weatherId === 'sandstorm') d = Math.max(d, 0.14);
    if (weatherId === 'rain') d = Math.max(d, 0.1);
    return d;
  }

  getSunsetGlow(hour) {
    if (hour >= 17 && hour <= 20) return Math.sin(Math.PI * (hour - 17) / 3);
    if (hour >= 4.5 && hour <= 6.8) return Math.sin(Math.PI * (hour - 4.5) / 2.3);
    return 0;
  }

  drawMapShadow(ctx) {
    const poly = [
      [0, -HALF_H],
      [(GRID_W - 1) * HALF_W + HALF_W, (GRID_W - 1) * HALF_H],
      [(GRID_W - GRID_H) * HALF_W, (GRID_W + GRID_H - 1) * HALF_H],
      [-(GRID_H - 1) * HALF_W - HALF_W, (GRID_H - 1) * HALF_H],
    ];
    ctx.save();
    ctx.translate(16, 22);
    fillPoly(ctx, poly, 'rgba(31,36,71,0.20)');
    ctx.restore();
    fillPoly(ctx, poly, 'rgba(160,112,66,0.35)', 'rgba(122,84,50,0.55)', 3);
  }

  drawTerrain(ctx, state, x0, x1, y0, y1, visible, time, weatherId) {
    const { tiles, w: W, h: H } = state.map;
    const glints = [];
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const wx = (x - y) * HALF_W;
        const wy = (x + y) * HALF_H;
        if (!visible(wx, wy, 140, 220, 70)) continue;
        const tile = tiles[y * W + x];
        const spr = getTileSprite(tile.t, tile.v);
        ctx.drawImage(spr, wx - TILE_SPRITE.anchorX, wy - TILE_SPRITE.anchorY, TILE_SPRITE.cssW, TILE_SPRITE.cssH);
        if (tile.t === 'water') glints.push({ wx, wy, x, y });
      }
    }
    // animierte Wasserfunken
    if (glints.length) {
      ctx.save();
      ctx.lineCap = 'round';
      for (const g of glints) {
        const ph = (g.x * 1.7 + g.y * 2.3) % 6.28;
        const ox = Math.sin(time * 0.9 + ph) * 12;
        const a = 0.25 + 0.3 * (0.5 + 0.5 * Math.sin(time * 1.8 + ph));
        ctx.strokeStyle = `rgba(250,239,217,${a.toFixed(2)})`;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(g.wx - 10 + ox, g.wy - 2 + Math.sin(ph) * 4);
        ctx.quadraticCurveTo(g.wx - 5 + ox, g.wy - 5 + Math.sin(ph) * 4, g.wx + ox, g.wy - 2 + Math.sin(ph) * 4);
        ctx.stroke();
      }
      ctx.restore();
    }
    void weatherId;
  }

  drawWaterOverlay(ctx, state, view, x0, x1, y0, y1, visible) {
    const showOverlay = view.overlayWater || (view.buildType && ['brunnen', 'wassergraben', 'dattelpalme', 'gemuese', 'gewuerzbeet', 'wasserturm'].includes(view.buildType));
    if (!showOverlay) return;
    const der = state.derived;
    const base = der.irrigatedSet;
    const irr = view.previewIrr instanceof Set ? view.previewIrr : base;
    const W = state.map.w;
    const drawDiamond = (tx, ty, halfW, halfH, fill, stroke, lw = 1.5) => {
      const wx = (tx - ty) * HALF_W;
      const wy = (tx + ty) * HALF_H;
      if (wx < x0 - 60 || wx > x1 + 60 || wy < y0 - 80 || wy > y1 + 60) return;
      fillPoly(ctx, [[wx, wy - halfH], [wx + halfW, wy], [wx, wy + halfH], [wx - halfW, wy]], fill, stroke, lw);
    };
    if (view.overlayWater) {
      for (const idx of irr) {
        const tx = idx % W;
        const ty = Math.floor(idx / W);
        drawDiamond(tx, ty, 34.5, 17.2, 'rgba(24,156,150,0.21)');
      }
    } else {
      for (const idx of base) {
        const tx = idx % W;
        const ty = Math.floor(idx / W);
        drawDiamond(tx, ty, 34.5, 17.2, 'rgba(24,156,150,0.17)');
      }
      for (const idx of irr) {
        if (base.has(idx)) continue;
        const tx = idx % W;
        const ty = Math.floor(idx / W);
        drawDiamond(tx, ty, 33, 16.5, 'rgba(24,156,150,0.32)', 'rgba(92,200,189,0.75)', 1.4);
      }
    }
    // Kanäle markieren
    for (const c of der.canals) {
      const wx = (c.x - c.y) * HALF_W;
      const wy = (c.x + c.y) * HALF_H;
      if (wx < x0 - 60 || wx > x1 + 60 || wy < y0 - 80 || wy > y1 + 60) continue;
      if (c.runtime?.activeCanal) {
        drawDiamond(c.x, c.y, 35, 17.5, view.overlayWater ? 'rgba(92,200,189,0.20)' : null, 'rgba(15,111,114,0.85)', 2.4);
      } else {
        ctx.save();
        ctx.setLineDash([5, 4]);
        drawDiamond(c.x, c.y, 33, 16.5, 'rgba(201,92,53,0.20)', 'rgba(155,63,33,0.9)', 2.2);
        ctx.restore();
      }
    }
    // Brunnen-Reichweite
    if (view.overlayWater) {
      ctx.save();
      ctx.setLineDash([6, 5]);
      for (const w of der.wells) {
        const wx = (w.x - w.y) * HALF_W;
        const wy = (w.x + w.y) * HALF_H;
        fillPoly(ctx, [[wx, wy - 2 * HALF_H - 0], [wx + 2 * HALF_W, wy], [wx, wy + 2 * HALF_H], [wx - 2 * HALF_W, wy]], null, 'rgba(15,111,114,0.7)', 2);
      }
      ctx.restore();
    }
  }

  // ----- Entitäten -----

  drawEntities(ctx, state, view, time, hour, weatherId, zoom, visible) {
    const items = [];
    const lights = [];
    const win = weatherId === 'sandstorm' ? 2.2 : weatherId === 'rain' ? 1.5 : 1;
    for (const b of state.buildings) {
      const cxT = b.x + (b.w - 1) / 2;
      const cyT = b.y + (b.h - 1) / 2;
      const wx = (cxT - cyT) * HALF_W;
      const wy = (cxT + cyT) * HALF_H;
      if (!visible(wx, wy, 170, 250, 90)) continue;
      items.push({ kind: 'building', b, wx, wy, depth: cxT + cyT + 0.05 });
    }
    // Bewohner
    for (const r of state.residents) {
      if (r.hidden || r.mode === 'home') continue;
      const wx = (r.x - r.y) * HALF_W;
      const wy = (r.x + r.y) * HALF_H;
      if (!visible(wx, wy, 60, 80, 60)) continue;
      items.push({ kind: 'resident', r, wx, wy, depth: r.x + r.y + 0.2 });
    }
    // Karawane
    const c = state.caravan;
    if (c) {
      const wx = (c.x - c.y) * HALF_W;
      const wy = (c.x + c.y) * HALF_H;
      if (visible(wx, wy, 140, 140, 80)) items.push({ kind: 'caravan', c, wx, wy, depth: c.x + c.y + 0.18 });
    }
    items.sort((a, b) => a.depth - b.depth);

    for (const it of items) {
      if (it.kind === 'building') this.drawBuilding(ctx, state, it.b, it.wx, it.wy, time, hour, weatherId, zoom, lights, win);
      else if (it.kind === 'resident') this.drawResident(ctx, it.r, it.wx, it.wy, time, zoom);
      else this.drawCaravan(ctx, it.c, time, zoom);
    }
    this._frameLights = lights;
  }

  drawBuilding(ctx, state, b, wx, wy, time, hour, weatherId, zoom, lights, wind) {
    const def = BUILDINGS[b.type];
    ctx.save();
    ctx.translate(wx, wy);
    if (!b.complete) {
      this.drawConstruction(ctx, b, def);
      ctx.restore();
      return;
    }
    if (isDynamicType(b.type)) {
      const swayWind = wind * (1 + 0.08 * Math.sin(time * 0.7 + b.x));
      if (b.type === 'dattelpalme') {
        drawPalm(ctx, { time, health: b.health ?? 100, seed: b.x * 3.1 + b.y * 7.7, wind: swayWind, x: 0, y: 0 });
      } else {
        drawBuildingArt(ctx, b.type, { time, health: b.health ?? 100, seed: b.x + b.y, wind: swayWind });
      }
    } else {
      const spr = getBuildingSprite(b.type);
      ctx.drawImage(spr.canvas, -spr.anchorX, -spr.anchorY, spr.cssW, spr.cssH);
      // Trocken-Überzug für welke Beete
      if (def.mode === 'plant' && (b.health ?? 100) < 99) {
        ctx.save();
        ctx.globalAlpha = clamp((1 - (b.health ?? 100) / 100) * 0.52, 0, 0.52);
        const hw = spr.halfW * 0.82;
        const hh = spr.halfH * 0.82;
        fillPoly(ctx, [[0, -hh], [hw, 0], [0, hh], [-hw, 0]], '#b88a54');
        ctx.restore();
      }
      this.drawBuildingFx(ctx, b, def, time, hour, weatherId, wind);
    }
    // Lichter sammeln
    const fx = BUILDING_FX[b.type];
    if (fx?.lights) {
      for (const l of fx.lights) lights.push({ wx: wx + l.x, wy: wy + l.y, r: l.r, strong: !!l.strong, soft: !!l.soft });
    }
    ctx.restore();
  }

  drawBuildingFx(ctx, b, def, time, hour, weatherId, wind) {
    const fx = BUILDING_FX[b.type];
    if (b.type === 'wassergraben') {
      if (b.runtime?.activeCanal) {
        const ph = (b.x * 1.3 + b.y * 0.7) % 6.28;
        ctx.strokeStyle = 'rgba(250,239,217,0.65)';
        ctx.lineWidth = 1.6;
        ctx.lineCap = 'round';
        const ox = Math.sin(time * 1.8 + ph) * 9;
        ctx.beginPath();
        ctx.moveTo(-8 + ox, 2 + Math.cos(ph) * 4);
        ctx.quadraticCurveTo(-3 + ox, -1, 2 + ox, 2);
        ctx.stroke();
      }
      return;
    }
    if (b.type === 'oase_deko') {
      ctx.strokeStyle = 'rgba(250,239,217,0.55)';
      ctx.lineWidth = 1.5;
      ctx.lineCap = 'round';
      const ox = Math.sin(time * 1.1) * 7;
      ctx.beginPath();
      ctx.moveTo(-11 + ox, -1);
      ctx.quadraticCurveTo(-4 + ox, -4, 3 + ox, -1);
      ctx.stroke();
      return;
    }
    if (!fx?.smoke) return;
    for (const s of fx.smoke) {
      let active = false;
      if (s.home) active = hour < 8.5 || hour >= 17.5;
      else if (s.evening) active = b.runtime?.working && (hour < 9 || hour >= 17);
      else active = b.runtime?.working || b.type === 'karawanserei';
      if (!active) continue;
      const windPush = weatherId === 'sandstorm' ? 2.2 : 1;
      for (let i = 0; i < 3; i++) {
        const p = ((time * 0.24 * (s.scale ?? 1) + i / 3 + (s.phase ?? 0)) % 1 + 1) % 1;
        const sc = s.scale ?? 1;
        const px = s.x + p * 16 * windPush + Math.sin(p * 7 + i + time * 1.3) * 4;
        const py = s.y - p * 36 * (0.6 + sc * 0.4);
        const r = (2.4 + p * 6) * (0.55 + sc * 0.55);
        ctx.globalAlpha = (1 - p) * 0.5;
        fillEllipse(ctx, px, py, r, r * 0.9, '#f7ecd6');
      }
      ctx.globalAlpha = 1;
    }
  }

  drawConstruction(ctx, b, def) {
    const prog = clamp(b.built ?? 0, 0, 1);
    const hw = def.size[0] * 36;
    const hh = def.size[1] * 18;
    if (def.flat) {
      fillPoly(ctx, [[0, -hh], [hw, 0], [0, hh], [-hw, 0]], '#b88752', '#8b5a34', 2);
      fillPoly(ctx, [[0, -hh * 0.75], [hw * 0.75, 0], [0, hh * 0.75], [-hw * 0.75, 0]], '#a97747');
      ctx.save();
      ctx.globalAlpha = 0.35 + prog * 0.4;
      fillPoly(ctx, [[0, -hh * 0.6], [hw * 0.3, 0], [0, hh * 0.6], [-hw * 0.3, 0]], C.tealLight);
      ctx.restore();
      return;
    }
    const spr = getBuildingSprite(b.type);
    const totalH = spr.anchorY - 10;
    ctx.save();
    ctx.beginPath();
    ctx.rect(-spr.cssW / 2, -totalH * prog - 2, spr.cssW, totalH * prog + 70);
    ctx.clip();
    ctx.globalAlpha = 0.95;
    ctx.drawImage(spr.canvas, -spr.anchorX, -spr.anchorY, spr.cssW, spr.cssH);
    ctx.restore();
    // Gerüst
    ctx.save();
    ctx.strokeStyle = C.woodDark;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    const px = Math.min(hw * 0.7, 38);
    const top = -(30 + 34 * prog);
    ctx.beginPath();
    ctx.moveTo(-px, 4);
    ctx.lineTo(-px, top);
    ctx.moveTo(px, -2);
    ctx.lineTo(px, top - 6);
    ctx.moveTo(-px - 5, top + 8);
    ctx.lineTo(px + 6, top + 2);
    ctx.moveTo(-px, top + 20);
    ctx.lineTo(px, top + 8);
    ctx.stroke();
    ctx.strokeStyle = C.woodLight;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-px + 1, 2);
    ctx.lineTo(-px + 1, top + 1);
    ctx.stroke();
    ctx.restore();
  }

  drawResident(ctx, r, wx, wy, time, zoom) {
    const scale = clamp(0.9 / zoom, 1, 2.2);
    const moving = r.path && r.idx < r.path.length;
    const bob = moving ? Math.abs(Math.sin(time * 7 + r.bob)) * 2.2 : Math.sin(time * 1.5 + r.bob) * 0.5;
    ctx.save();
    ctx.translate(wx, wy);
    ctx.scale(scale * 0.95, scale * 0.95);
    fillEllipse(ctx, 2, 2, 7, 3.2, 'rgba(31,36,71,0.22)');
    ctx.translate(0, -bob);
    const cols = [[C.terra, C.terraDark], [C.teal, C.tealDark], [C.sun, C.sunDark], [C.green, C.greenDark], [C.rose, C.terraDark], [C.purple, C.ink2], [C.cream, C.stoneDark]];
    const pair = cols[r.colorSeed % cols.length];
    const skin = ['#c98a5b', '#8a4b2f', '#e0aa7a', '#b0703f', '#6a3a25'][r.colorSeed % 5];
    // Körper/Gewand
    ctx.beginPath();
    ctx.moveTo(-6, 2);
    ctx.quadraticCurveTo(-7.2, -8, -3.6, -11);
    ctx.quadraticCurveTo(0, -13, 3.6, -11);
    ctx.quadraticCurveTo(7.2, -8, 6, 2);
    ctx.closePath();
    ctx.fillStyle = pair[0];
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(1.5, 2);
    ctx.quadraticCurveTo(6.4, -4, 5, -9);
    ctx.quadraticCurveTo(8.5, -3, 6, 2);
    ctx.closePath();
    ctx.fillStyle = pair[1];
    ctx.globalAlpha = 0.65;
    ctx.fill();
    ctx.globalAlpha = 1;
    // Kopf
    fillEllipse(ctx, 0, -15.6, 4.4, 4.4, skin);
    // Haar / Turban
    fillEllipse(ctx, 0, -18.3, 4.2, 2.8, r.colorSeed % 3 === 0 ? C.creamLight : C.ink2);
    if (r.colorSeed % 4 === 0) rr(ctx, -4.4, -21.4, 8.8, 3, 1.4, C.sun);
    // Umhängetasche
    if (r.mode === 'work' || moving) fillEllipse(ctx, 6.2, -5, 2.6, 3.4, C.woodLight);
    ctx.restore();
  }

  drawCaravan(ctx, c, time, zoom) {
    const scale = clamp(1.0 / zoom, 1, 2.2) * 0.95;
    let dx = 0, dy = 0;
    if (c.path && c.path.length > 1) {
      if (c.idx < c.path.length) {
        dx = c.path[c.idx][0] - c.x;
        dy = c.path[c.idx][1] - c.y;
      } else {
        dx = c.path[c.path.length - 1][0] - c.path[c.path.length - 2][0];
        dy = c.path[c.path.length - 1][1] - c.path[c.path.length - 2][1];
      }
      const l = Math.hypot(dx, dy) || 1;
      if (l < 1e-6) { dx = 0; dy = 0; } else { dx /= l; dy /= l; }
    }
    const moving = c.phase === 'arriving' || c.phase === 'leaving';
    for (let i = 2; i >= 0; i--) {
      const tx = c.x - dx * 0.44 * i;
      const ty = c.y - dy * 0.44 * i;
      // leichte seitliche Versetzung, damit die Kamele nicht exakt hintereinander stehen
      const off = (i === 1 ? 0.1 : i === 2 ? -0.08 : 0);
      const wx = (tx - ty + (dy * off)) * HALF_W;
      const wy = (tx + ty + (-dx * off)) * HALF_H;
      this.drawCamel(ctx, wx, wy, scale, i, time, moving);
    }
  }

  drawCamel(ctx, wx, wy, scale, i, time, moving) {
    ctx.save();
    ctx.translate(wx, wy);
    ctx.scale(scale, scale);
    fillEllipse(ctx, 3, 3, 20, 7.5, 'rgba(31,36,71,0.22)');
    const step = moving ? Math.sin(time * 6 + i * 1.7) * 4 : Math.sin(time * 1.4 + i) * 0.7;
    const bob = moving ? Math.abs(Math.sin(time * 6 + i * 1.7)) * 1.2 : 0;
    ctx.translate(0, -bob);
    const bodyCols = ['#c48a55', '#b97a46', '#a86c3e'];
    const body = bodyCols[i % 3];
    const dark = '#8b5a34';
    // Beine
    ctx.strokeStyle = dark;
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    const legs = [[-11, 1], [-5, -1], [6, 1], [12, -1]];
    legs.forEach(([lx, dir], k) => {
      ctx.beginPath();
      ctx.moveTo(lx, -3);
      ctx.quadraticCurveTo(lx + dir * step * 0.35, 4, lx + dir * step * 0.5, 11);
      ctx.stroke();
    });
    // Körper & Höcker
    fillEllipse(ctx, 0, -11, 16.5, 9, body);
    fillEllipse(ctx, -1, -20.5, 8, 7.5, body);
    fillEllipse(ctx, -3, -22, 4.5, 4, '#d8a36c');
    // Hals & Kopf
    ctx.strokeStyle = body;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(12, -12);
    ctx.quadraticCurveTo(21, -20, 20, -31);
    ctx.stroke();
    fillEllipse(ctx, 23, -33, 6.6, 4.6, body, 0.2);
    fillEllipse(ctx, 27.5, -31.5, 3, 2.4, '#d8a36c', 0.2);
    fillPoly(ctx, [[18, -37], [17, -42], [21, -37]], dark);
    fillEllipse(ctx, 23, -34.5, 1.1, 1.1, C.ink);
    // Satteldecke
    rr(ctx, -8, -20, 16, 13, 3.5, [C.teal, C.terra, C.sun][i % 3]);
    ctx.fillStyle = 'rgba(250,239,217,0.75)';
    ctx.fillRect(-6, -15.5, 12, 2);
    ctx.fillRect(-6, -11.5, 12, 2);
    // Lastballen
    rr(ctx, -15, -19, 8, 9, 2.5, C.creamLight);
    rr(ctx, 5, -24, 7, 7, 2.5, i === 0 ? C.terraLight : C.sunLight);
    ctx.strokeStyle = dark;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-11, -19);
    ctx.lineTo(-11, -10);
    ctx.moveTo(8.5, -24);
    ctx.lineTo(8.5, -17);
    ctx.stroke();
    // Schwanz
    ctx.strokeStyle = dark;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-16, -12);
    ctx.quadraticCurveTo(-22, -7, -20, 0);
    ctx.stroke();
    // Glöckchen
    fillEllipse(ctx, 14, -21, 2.2, 2.6, C.sun);
    ctx.restore();
  }

  drawBirds(ctx, time) {
    const { vw, vh } = this;
    ctx.save();
    ctx.strokeStyle = 'rgba(31,36,71,0.58)';
    ctx.lineWidth = 1.9;
    ctx.lineCap = 'round';
    const count = 5;
    for (let i = 0; i < count; i++) {
      const speed = 22 + i * 9;
      const span = vw + 180;
      const x = ((time * speed + i * 417) % span) - 90;
      const y = 118 + ((i * 61) % Math.max(140, vh - 280)) + Math.sin(time * 0.7 + i * 2.1) * 16;
      if (x < vw * 0.12 && y > 100) continue;
      const flap = Math.sin(time * 7 + i * 1.4) * 4.2;
      const s = 8 + (i % 2) * 3;
      ctx.beginPath();
      ctx.moveTo(x - s, y - flap);
      ctx.quadraticCurveTo(x - s * 0.4, y - 4, x, y);
      ctx.quadraticCurveTo(x + s * 0.4, y - 4, x + s, y - flap);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawLights(ctx, state, darkness, zoom, visible) {
    const lights = this._frameLights ?? [];
    if (!lights.length) return;
    const k = clamp(darkness * 1.9, 0, 1);
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (const l of lights) {
      if (!visible(l.wx, l.wy, l.r + 40, l.r + 120, l.r + 60)) continue;
      const r = l.r;
      const g = ctx.createRadialGradient(l.wx, l.wy, 0, l.wx, l.wy, r);
      const a = (l.strong ? 0.78 : l.soft ? 0.28 : 0.46) * k;
      g.addColorStop(0, `rgba(255,206,120,${a.toFixed(3)})`);
      g.addColorStop(0.45, `rgba(255,176,86,${(a * 0.45).toFixed(3)})`);
      g.addColorStop(1, 'rgba(255,160,70,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(l.wx, l.wy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawWeather(ctx, weatherId, time, hour, darkness) {
    const { vw, vh } = this;
    // Schwebende Staubpartikel bei klarem Wetter
    if (weatherId === 'clear' || weatherId === 'heatwave') {
      ctx.save();
      for (const m of this.motes) {
        const x = ((m.x * vw + time * m.sp) % (vw + 40)) - 20;
        const y = ((m.y * vh + Math.sin(time * 0.4 + m.ph) * 22 + time * m.sp * 0.18) % (vh + 40)) - 20;
        ctx.globalAlpha = (weatherId === 'heatwave' ? 0.26 : 0.16) * (1 - darkness * 0.7);
        ctx.fillStyle = '#f7ecd6';
        ctx.beginPath();
        ctx.arc(x, y, m.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    if (weatherId === 'rain') {
      ctx.save();
      ctx.fillStyle = 'rgba(38,58,92,0.16)';
      ctx.fillRect(0, 0, vw, vh);
      ctx.lineCap = 'round';
      for (const d of this.rain) {
        const speed = 1500 * d.sp;
        const fall = (time * speed + d.y * (vh + 120)) % (vh + 120);
        const windX = 0.32;
        const x = ((d.x * (vw + 200) - fall * windX) % (vw + 200) + (vw + 200)) % (vw + 200) - 100;
        const y = fall - 60;
        ctx.strokeStyle = `rgba(214,236,240,${0.28 + d.w * 0.18})`;
        ctx.lineWidth = d.w;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - d.len * windX, y + d.len);
        ctx.stroke();
      }
      // Pfützen-Glanz unten
      ctx.fillStyle = 'rgba(146,204,212,0.10)';
      ctx.beginPath();
      ctx.ellipse(vw * 0.62, vh * 0.82, vw * 0.26, vh * 0.06, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (weatherId === 'sandstorm') {
      ctx.save();
      ctx.fillStyle = 'rgba(196,120,60,0.26)';
      ctx.fillRect(0, 0, vw, vh);
      // wehende Schleier
      for (let b = 0; b < 3; b++) {
        const yy = vh * (0.28 + b * 0.2) + Math.sin(time * 0.6 + b) * 24;
        const off = (time * (170 + b * 50)) % (vw + 500) - 250;
        ctx.strokeStyle = `rgba(242,199,132,${0.14 + b * 0.04})`;
        ctx.lineWidth = 70 + b * 24;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(off - 400, yy + 40);
        ctx.bezierCurveTo(off - 150, yy - 60, off + 120, yy + 80, off + 380, yy - 10);
        ctx.stroke();
      }
      for (const p of this.storm) {
        const speed = 900 * p.sp;
        const x = ((p.x * (vw + 600) + time * speed) % (vw + 600)) - 300;
        const y = p.y * vh + Math.sin(time * 1.3 + p.x * 9) * 18;
        ctx.strokeStyle = `rgba(243,214,168,${p.a})`;
        ctx.lineWidth = p.w;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + p.len, y - p.len * 0.18);
        ctx.stroke();
      }
      ctx.restore();
    } else if (weatherId === 'heatwave') {
      ctx.save();
      const g = ctx.createRadialGradient(vw * 0.85, 0, 0, vw * 0.85, 0, vh * 1.15);
      g.addColorStop(0, 'rgba(248,205,120,0.34)');
      g.addColorStop(0.5, 'rgba(240,150,60,0.12)');
      g.addColorStop(1, 'rgba(240,150,60,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, vw, vh);
      // Flimmerlinien
      ctx.strokeStyle = 'rgba(250,226,180,0.22)';
      ctx.lineWidth = 2.5;
      ctx.lineCap = 'round';
      for (let i = 0; i < 4; i++) {
        const y0 = vh * (0.55 + i * 0.09);
        const xo = ((time * 28 + i * 137) % (vw + 200)) - 100;
        ctx.beginPath();
        ctx.moveTo(xo, y0);
        ctx.bezierCurveTo(xo + 40, y0 - 12, xo + 80, y0 + 12, xo + 130, y0 - 2);
        ctx.stroke();
      }
      ctx.restore();
    }
    void hour;
  }

  drawSelection(ctx, state, view, zoom) {
    if (!view.selectedId) return;
    const b = state.buildings.find((x) => x.id === view.selectedId);
    if (!b) return;
    const cxT = b.x + (b.w - 1) / 2;
    const cyT = b.y + (b.h - 1) / 2;
    const wx = (cxT - cyT) * HALF_W;
    const wy = (cxT + cyT) * HALF_H;
    const hw = b.w * HALF_W + 4;
    const hh = b.h * HALF_H + 2;
    const pts = [[wx, wy - hh], [wx + hw, wy], [wx, wy + hh], [wx - hw, wy]];
    ctx.save();
    const lw = 3 / zoom;
    ctx.lineJoin = 'round';
    fillPoly(ctx, pts, null, 'rgba(250,239,217,0.9)', lw * 2.4);
    fillPoly(ctx, pts, null, C.ink, lw);
    // Ecken betonen
    for (const p of pts) {
      fillEllipse(ctx, p[0], p[1], 4 / zoom, 4 / zoom, C.sun);
      fillEllipse(ctx, p[0], p[1], 1.8 / zoom, 1.8 / zoom, C.ink);
    }
    ctx.restore();
  }

  drawPreview(ctx, state, view, zoom, time, weatherId) {
    const p = view.preview;
    if (!p) return;
    const def = BUILDINGS[p.type];
    if (!def) return;
    const cxT = p.ox + (p.w - 1) / 2;
    const cyT = p.oy + (p.h - 1) / 2;
    const wx = (cxT - cyT) * HALF_W;
    const wy = (cxT + cyT) * HALF_H;
    const hw = p.w * HALF_W;
    const hh = p.h * HALF_H;
    const pts = [[wx, wy - hh], [wx + hw, wy], [wx, wy + hh], [wx - hw, wy]];
    const ok = p.ok;
    const amber = ok && p.connected === false;
    const fill = ok ? (amber ? 'rgba(242,181,68,0.28)' : 'rgba(47,122,76,0.30)') : 'rgba(201,92,53,0.42)';
    const stroke = ok ? (amber ? '#d18f2c' : '#1e5537') : '#9b3f21';
    fillPoly(ctx, pts, fill, stroke, 3.2 / zoom);
    if (!ok) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < 4; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.closePath();
      ctx.clip();
      ctx.strokeStyle = 'rgba(155,63,33,0.55)';
      ctx.lineWidth = 2.2 / zoom;
      const step = 15;
      const span = hw + hh;
      for (let o = -span; o < span; o += step) {
        ctx.beginPath();
        ctx.moveTo(wx + o - span, wy - span);
        ctx.lineTo(wx + o + span, wy + span);
        ctx.stroke();
      }
      ctx.restore();
      // Kreuz
      ctx.strokeStyle = '#9b3f21';
      ctx.lineWidth = 4.5 / zoom;
      ctx.lineCap = 'round';
      const c = 15;
      ctx.beginPath();
      ctx.moveTo(wx - c, wy - c * 0.55);
      ctx.lineTo(wx + c, wy + c * 0.55);
      ctx.moveTo(wx + c, wy - c * 0.55);
      ctx.lineTo(wx - c, wy + c * 0.55);
      ctx.stroke();
    } else {
      // Geistergebäude
      ctx.save();
      ctx.translate(wx, wy);
      ctx.globalAlpha = 0.74;
      if (isDynamicType(p.type)) {
        if (p.type === 'dattelpalme') drawPalm(ctx, { time, health: 100, seed: 3, wind: 0.8 });
        else drawBuildingArt(ctx, p.type, { time });
      } else {
        const spr = getBuildingSprite(p.type);
        ctx.drawImage(spr.canvas, -spr.anchorX, -spr.anchorY, spr.cssW, spr.cssH);
      }
      ctx.restore();
    }
    void weatherId;
  }

  drawMarkers(ctx, state, zoom, time, visible) {
    const ui = 1 / zoom;
    for (const b of state.buildings) {
      const cxT = b.x + (b.w - 1) / 2;
      const cyT = b.y + (b.h - 1) / 2;
      const wx = (cxT - cyT) * HALF_W;
      const wy = (cxT + cyT) * HALF_H;
      const big = b.w > 1 || b.h > 1;
      const topOffset = big ? 104 : 76;
      if (!visible(wx, wy, 120, 220, 60)) continue;
      if (!b.complete) {
        // Fortschrittsbalken
        ctx.save();
        ctx.translate(wx, wy - topOffset * 0.9);
        ctx.scale(ui, ui);
        rr(ctx, -24, -5, 48, 10, 5, 'rgba(31,36,71,0.55)');
        rr(ctx, -21, -2, 42 * clamp(b.built ?? 0, 0, 1), 4, 2, C.sun);
        fillEllipse(ctx, -24, 0, 8, 8, C.paper);
        // Hammer-Symbol
        ctx.strokeStyle = C.ink;
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-27, 4);
        ctx.lineTo(-21, -2);
        ctx.stroke();
        rr(ctx, -25, -6.5, 8, 4.5, 1.2, C.ink);
        ctx.restore();
        continue;
      }
      const marker = markerForBuilding(b);
      if (!marker) continue;
      const bob = Math.sin(time * 2.4 + b.id) * 2;
      ctx.save();
      ctx.translate(wx, wy - topOffset + bob);
      ctx.scale(ui, ui);
      const bg = marker.tone === 'danger' ? C.terra : marker.tone === 'info' ? C.stoneDark : C.sun;
      fillEllipse(ctx, 2, 3, 12, 12, 'rgba(31,36,71,0.25)');
      fillEllipse(ctx, 0, 0, 12, 12, C.paper);
      fillEllipse(ctx, 0, 0, 9.6, 9.6, bg);
      // Symbol
      if (marker.kind === 'drop') {
        ctx.fillStyle = marker.tone === 'danger' ? C.creamLight : C.ink;
        ctx.beginPath();
        ctx.moveTo(0, -6);
        ctx.bezierCurveTo(4, -2, 5, 1, 3.2, 4);
        ctx.bezierCurveTo(1.2, 6.2, -1.2, 6.2, -3.2, 4);
        ctx.bezierCurveTo(-5, 1, -4, -2, 0, -6);
        ctx.fill();
        if (marker.tone === 'danger') {
          ctx.strokeStyle = C.terraDark;
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(-4.5, -4.5);
          ctx.lineTo(4.5, 5);
          ctx.stroke();
        }
      } else if (marker.kind === 'worker') {
        fillEllipse(ctx, 0, -3, 2.7, 2.7, C.ink);
        ctx.beginPath();
        ctx.arc(0, 5.6, 4.8, Math.PI, 0);
        ctx.fillStyle = C.ink;
        ctx.fill();
      } else if (marker.kind === 'canal') {
        ctx.strokeStyle = C.ink;
        ctx.lineWidth = 1.8;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-5, -2); ctx.quadraticCurveTo(-2, -5, 0, -2); ctx.quadraticCurveTo(2, 1, 5, -2);
        ctx.moveTo(-5, 2); ctx.quadraticCurveTo(-2, -1, 0, 2); ctx.quadraticCurveTo(2, 5, 5, 2);
        ctx.stroke();
      } else {
        // Kiste / Lager voll
        ctx.fillStyle = C.ink;
        rr(ctx, -5, -4, 10, 8, 1.5, C.ink);
        ctx.strokeStyle = bg;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-5, -0.5);
        ctx.lineTo(5, -0.5);
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}

export { buildingIconURL, drawMapPreview };
