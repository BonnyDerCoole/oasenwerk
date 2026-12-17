// Zentrale Spielkonstanten für OASENWERK

export const GRID_W = 40;
export const GRID_H = 40;
export const TILE_W = 72;
export const TILE_H = 36;

export const SAVE_VERSION = 1;
export const SAVE_PREFIX = 'oasenwerk:v1:';

// Zeit: 1 Spieltag = 240 echte Sekunden bei 1× (6 Spielminuten je Sekunde)
export const MINUTES_PER_DAY = 1440;
export const GM_PER_REAL_SEC = 6;
export const GM_PER_REAL_MIN = 360;
export const DAY_START_MIN = 7 * 60; // Start um 07:00 Uhr
export const SEASON_DAYS = 6;
export const SEASON_COUNT = 3;
export const DAYS_PER_YEAR = SEASON_DAYS * SEASON_COUNT;

// Lagerkapazitäten
export const BASE_GOODS_CAP = 150;
export const BASE_WATER_CAP = 100;

// Verbrauch je Minute (bei 1×)
export const WATER_PER_POP = 0.35;
export const FOOD_PER_POP = 0.28;
export const KNOWLEDGE_PER_POP = 0.08;

export const GROWTH_SECONDS = 30; // echte Sekunden bei 1× mit freiem Wohnraum usw.
export const WITHER_SECONDS = 40;
export const RECOVER_SECONDS = 20;

export const RESOURCES = [
  { id: 'water', name: 'Wasser', color: '#189c96', cap: 'water' },
  { id: 'food', name: 'Nahrung', color: '#c95c35', cap: 'goods' },
  { id: 'clay', name: 'Lehm', color: '#b65e3e', cap: 'goods' },
  { id: 'wood', name: 'Holz', color: '#8b5a34', cap: 'goods' },
  { id: 'pottery', name: 'Tonwaren', color: '#d9774f', cap: 'goods' },
  { id: 'fabric', name: 'Stoff', color: '#1f9d97', cap: 'goods' },
  { id: 'spices', name: 'Gewürze', color: '#e0a12e', cap: 'goods' },
  { id: 'wool', name: 'Wolle', color: '#9a8f7a', cap: 'goods' },
  { id: 'coins', name: 'Münzen', color: '#c8961e', cap: null },
  { id: 'knowledge', name: 'Wissen', color: '#4a4f9a', cap: null },
];

export const GOOD_IDS = ['food', 'clay', 'wood', 'pottery', 'fabric', 'spices', 'wool'];

export const RES_NAMES = Object.fromEntries(RESOURCES.map((r) => [r.id, r.name]));
RES_NAMES.population = 'Bevölkerung';

export const SEASONS = [
  {
    id: 'regen',
    name: 'Regenzeit',
    tagline: 'Die Wüste atmet auf.',
    icon: 'rain',
    color: '#189c96',
    harvest: 1.08,
    well: 1.05,
    cropWater: 0.95,
    happiness: 3,
    desc: 'Milde Tage, gutes Wachstum. Regen fällt häufiger.',
  },
  {
    id: 'hitze',
    name: 'Hitze',
    tagline: 'Die Sonne steht hoch.',
    icon: 'heat',
    color: '#d97b32',
    harvest: 0.9,
    well: 0.95,
    cropWater: 1.25,
    happiness: -2,
    desc: 'Pflanzen dürsten schneller, die Ernte fällt kleiner aus.',
  },
  {
    id: 'sturm',
    name: 'Sandsturm-Saison',
    tagline: 'Der Wind dreht sich.',
    icon: 'storm',
    color: '#b45331',
    harvest: 0.9,
    well: 1.0,
    cropWater: 1.05,
    happiness: -3,
    desc: 'Sandstürme ziehen häufiger auf. Mauern schützen die Ernte.',
  },
];

export const WEATHER = {
  clear: {
    id: 'clear',
    name: 'Klarer Himmel',
    icon: 'sun',
    well: 1,
    cropWater: 1,
    harvest: 1,
    happiness: 0,
    handwerk: 1,
    farm: 1,
    trade: 1,
    desc: 'Ruhiges Wetter. Nichts bremst die Oase.',
  },
  rain: {
    id: 'rain',
    name: 'Regen',
    icon: 'rain',
    well: 1.25,
    cropWater: 0.45,
    harvest: 1.15,
    happiness: 4,
    handwerk: 0.95,
    farm: 1.05,
    trade: 0.9,
    desc: 'Alle Pflanzen sind bewässert. Brunnen +25 %, Ernte +15 %, Zufriedenheit +4.',
  },
  heatwave: {
    id: 'heatwave',
    name: 'Hitzewelle',
    icon: 'heat',
    well: 0.85,
    cropWater: 1.5,
    harvest: 0.85,
    happiness: -7,
    handwerk: 0.95,
    farm: 0.92,
    trade: 1,
    desc: 'Brunnen −15 %, Wasserbedarf +50 %, Ernte −15 %, Zufriedenheit −7.',
  },
  sandstorm: {
    id: 'sandstorm',
    name: 'Sandsturm',
    icon: 'storm',
    well: 0.8,
    cropWater: 1.25,
    harvest: 0.55,
    happiness: -10,
    handwerk: 0.7,
    farm: 0.8,
    trade: 0.8,
    desc: 'Brunnen −20 %, Ernte −45 % (Mauern mildern den Schaden), Handwerk −30 %, Zufriedenheit −10.',
  },
};

export const TERRAIN = {
  sand: { name: 'Sand', buildable: true },
  dune: { name: 'Düne', buildable: true },
  fertile: { name: 'Fruchtbare Erde', buildable: true },
  clay: { name: 'Lehmvorkommen', buildable: true, note: 'Hier kann eine Lehmgrube gebaut werden.' },
  rock: { name: 'Fels', buildable: false },
  water: { name: 'Wasser', buildable: false },
};

export const MAP_NAMES = [
  'Oase am Wendepunkt',
  'Tal der stillen Düne',
  'Roter Sand, blaues Herz',
  'Die kleine Morgenröte',
  'Brunnen der drei Winde',
  'Sandbucht',
  'Palmenwinkel',
  'Dünenklang',
  'Sonnenrast',
  'Weißer Stein, grünes Tal',
  'Karawanenrast',
  'Oase der leisen Quelle',
];

export const RESIDENT_NAMES = [
  'Amina', 'Jamil', 'Layla', 'Noor', 'Tarek', 'Salma', 'Karim', 'Yasmin',
  'Idris', 'Farah', 'Samir', 'Nadia', 'Hakim', 'Rania', 'Zaid', 'Lina',
  'Omar', 'Safiya', 'Malik', 'Dalia', 'Bilal', 'Imani', 'Rashid', 'Mona',
  'Sami', 'Hana', 'Yusuf', 'Alia', 'Nabil', 'Soraya', 'Faris', 'Jamila',
  'Aziz', 'Mariam', 'Khalid', 'Nura', 'Hamza', 'Zahra', 'Ilyas', 'Rosa',
];

export function getCalendar(totalMinutes) {
  const dayIndex = Math.max(0, Math.floor(totalMinutes / MINUTES_PER_DAY));
  const minuteOfDay = totalMinutes - dayIndex * MINUTES_PER_DAY;
  const dayInYear = dayIndex % DAYS_PER_YEAR;
  const year = Math.floor(dayIndex / DAYS_PER_YEAR) + 1;
  const seasonIndex = Math.floor(dayInYear / SEASON_DAYS);
  const dayOfSeason = (dayInYear % SEASON_DAYS) + 1;
  return {
    dayIndex,
    minuteOfDay,
    hour: minuteOfDay / 60,
    day: dayIndex + 1,
    year,
    dayInYear,
    seasonIndex,
    season: SEASONS[seasonIndex],
    dayOfSeason,
    dayOfYear: dayOfSeason,
  };
}

export function seasonDaysLeft(totalMinutes) {
  const cal = getCalendar(totalMinutes);
  return SEASON_DAYS - cal.dayOfSeason;
}

export function formatTime(minutes) {
  const m = Math.max(0, Math.floor(minutes));
  const h = Math.floor(m / 60) % 24;
  const mm = m % 60;
  return `${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function formatDate(totalMinutes) {
  const cal = getCalendar(totalMinutes);
  return `Jahr ${cal.year} · ${cal.season.name} · Tag ${cal.day}`;
}

export function formatRate(n) {
  if (!Number.isFinite(n) || Math.abs(n) < 0.005) return '';
  const s = Math.abs(n) >= 10 ? Math.round(n).toString() : Math.abs(n).toFixed(1).replace('.', ',');
  return `${n > 0 ? '+' : '−'}${s}`;
}

export function formatAmount(n) {
  if (!Number.isFinite(n)) return '0';
  const a = Math.abs(n);
  if (a >= 100) return Math.round(n).toLocaleString('de-DE');
  if (a >= 10) return (Math.round(n * 10) / 10).toLocaleString('de-DE', { maximumFractionDigits: 1 });
  return (Math.round(n * 10) / 10).toLocaleString('de-DE', { maximumFractionDigits: 1 });
}

export function formatInt(n) {
  return Math.round(n).toLocaleString('de-DE');
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function tileIndex(x, y, w = GRID_W) {
  return y * w + x;
}

export function inBounds(x, y, w = GRID_W, h = GRID_H) {
  return x >= 0 && y >= 0 && x < w && y < h;
}

export function chebyshev(ax, ay, bx, by) {
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by));
}
