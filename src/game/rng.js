// Deterministische Zufallszahlen (mulberry32)

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashSeed(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return (Math.floor(value) >>> 0) || 1;
  const s = String(value ?? 'oasenwerk');
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) || 1;
}

export function normalizeSeed(value) {
  const n = Number.parseInt(String(value ?? '').replace(/[^0-9]/g, ''), 10);
  if (!Number.isFinite(n)) return 1;
  return Math.min(999999, Math.max(1, n));
}

export function randomSeed() {
  return 1 + Math.floor(Math.random() * 999999);
}

// Zustandsgebundener Zufall (wird im Spielstand gespeichert)
export function rand(state) {
  let a = (state.rngState | 0) + 0x6d2b79f5;
  state.rngState = a | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function randRange(state, lo, hi) {
  return lo + rand(state) * (hi - lo);
}

export function randInt(state, lo, hi) {
  return Math.floor(randRange(state, lo, hi + 1));
}

export function shuffleWith(state, arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand(state) * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
