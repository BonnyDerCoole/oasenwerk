// Gebäudedefinitionen für OASENWERK

export const CATEGORIES = [
  { id: 'wohnen', name: 'Wohnen', icon: 'home' },
  { id: 'wasser', name: 'Wasser', icon: 'drop' },
  { id: 'anbau', name: 'Anbau & Rohstoffe', icon: 'sprout' },
  { id: 'handwerk', name: 'Handwerk', icon: 'amphora' },
  { id: 'handel', name: 'Handel', icon: 'shop' },
  { id: 'gemeinde', name: 'Gemeinde', icon: 'star' },
];

export const BUILDING_ORDER = [
  'zelt', 'lehmhaus',
  'brunnen', 'wassergraben', 'wasserturm',
  'dattelpalme', 'gemuese', 'ziegenstall', 'gewuerzbeet', 'lehmgrube',
  'toepferei', 'weberei',
  'gewuerzstand', 'marktplatz', 'lagerhaus', 'karawanserei',
  'schule', 'tempel', 'oase_deko', 'laterne', 'mauer',
];

// out / in: Mengen pro Minute bei 1× und vollem Personal
export const BUILDINGS = {
  zelt: {
    id: 'zelt', name: 'Zelt', category: 'wohnen',
    desc: 'Schnelle Unterkunft aus Zeltplanen. Günstig, leicht zu bauen – aber ohne den Komfort eines Lehmhauses.',
    cost: { clay: 2, wood: 3, coins: 8 }, buildTimeSec: 8, size: [1, 1], jobs: 0,
    housing: 2, comfort: 0.35, effects: ['+2 Wohnplätze', 'Wohnkomfort: einfach'],
  },
  lehmhaus: {
    id: 'lehmhaus', name: 'Lehmhaus', category: 'wohnen',
    desc: 'Ein kühles Haus aus Lehm und Holz. Hier fühlen sich Familien wohl, und die Oase wirkt gleich ein Stück erwachsener.',
    cost: { clay: 12, wood: 4, coins: 16 }, buildTimeSec: 14, size: [1, 1], jobs: 0,
    housing: 4, comfort: 0.7, effects: ['+4 Wohnplätze', 'Wohnkomfort: hoch'],
  },
  brunnen: {
    id: 'brunnen', name: 'Brunnen', category: 'wasser',
    desc: 'Fördert Grundwasser und bewässert Pflanzen im Umkreis von 2 Feldern. Jeder Brunnen braucht einen Arbeiter.',
    cost: { clay: 8, wood: 2, coins: 12 }, buildTimeSec: 10, size: [1, 1], jobs: 1,
    waterProd: 12, effects: ['+12 Wasser/Min.', 'Bewässert Pflanzen im Umkreis von 2 Feldern'],
  },
  wassergraben: {
    id: 'wassergraben', name: 'Wassergraben', category: 'wasser',
    desc: 'Leitet Wasser vom Brunnen weiter. Der Graben muss an einen Brunnen oder einen aktiven Graben anschließen und bewässert alle 8 angrenzenden Felder.',
    cost: { clay: 3, coins: 2 }, buildTimeSec: 3, size: [1, 1], jobs: 0, flat: true,
    effects: ['Bewässert angrenzende Felder', 'Reichweite: 6 Felder ab Brunnen'],
  },
  wasserturm: {
    id: 'wasserturm', name: 'Wasserturm', category: 'wasser',
    desc: 'Ein hoher Speicher aus Lehm und Holz. Er vergrößert das Wasserlager und erhöht den Druck für Brunnen in der Nähe.',
    cost: { clay: 18, wood: 10, coins: 34 }, buildTimeSec: 22, size: [1, 1], jobs: 1,
    unlock: 'brunnenbau', waterCapBonus: 200, wellBoost: 0.15,
    effects: ['+200 Wasserlager', 'Brunnen im Umkreis von 4 Feldern: +15 % Ertrag'],
  },
  dattelpalme: {
    id: 'dattelpalme', name: 'Dattelpalme', category: 'anbau',
    desc: 'Spendet Schatten und liefert süße Datteln. Braucht Wasser in Reichweite von Brunnen oder Graben, sonst dürstet sie.',
    cost: { water: 2, clay: 2, coins: 6 }, buildTimeSec: 7, size: [1, 1], jobs: 1,
    mode: 'plant', waterNeed: 0.45, out: { food: 1.4 }, oasisValue: 2,
    effects: ['+1,4 Nahrung/Min.', 'Braucht Bewässerung', '+2 Oasenwert'],
  },
  gemuese: {
    id: 'gemuese', name: 'Gemüsebeet', category: 'anbau',
    desc: 'Ein sorgsam geharktes Beet mit Möhren, Kräutern und Blattgemüse. Der Grundstein für eine gute Ernte.',
    cost: { clay: 2, coins: 4 }, buildTimeSec: 5, size: [1, 1], jobs: 1,
    mode: 'plant', waterNeed: 0.7, out: { food: 2.2 }, oasisValue: 0.5,
    effects: ['+2,2 Nahrung/Min.', 'Braucht Bewässerung'],
  },
  ziegenstall: {
    id: 'ziegenstall', name: 'Ziegenstall', category: 'anbau',
    desc: 'Ziegen liefern Milch und Wolle. Sie brauchen Wasser, aber keinen Graben – und sie sorgen für Leben im Viertel.',
    cost: { clay: 6, wood: 5, coins: 14 }, buildTimeSec: 11, size: [1, 1], jobs: 1,
    mode: 'farm', waterNeed: 0.6, out: { food: 0.9, wool: 0.45 },
    effects: ['+0,9 Nahrung/Min.', '+0,45 Wolle/Min.', 'Braucht Wasser, keine Bewässerung'],
  },
  gewuerzbeet: {
    id: 'gewuerzbeet', name: 'Gewürzbeet', category: 'anbau',
    desc: 'Safran, Kreuzkümmel und Paprika gedeihen hier. Gewürze sind bei Karawanen begehrt und bringen gutes Geld.',
    cost: { clay: 4, wood: 1, coins: 10 }, buildTimeSec: 8, size: [1, 1], jobs: 1,
    mode: 'plant', waterNeed: 0.6, out: { spices: 0.85 }, oasisValue: 0.5,
    effects: ['+0,85 Gewürze/Min.', 'Braucht Bewässerung'],
  },
  lehmgrube: {
    id: 'lehmgrube', name: 'Lehmgrube', category: 'anbau',
    desc: 'Baut roten Lehm ab. Kann nur auf einem Lehmvorkommen errichtet werden – den dunkleren Flecken im Sand.',
    cost: { wood: 2, coins: 8 }, buildTimeSec: 7, size: [1, 1], jobs: 1,
    mode: 'mine', requiresClay: true, out: { clay: 2.4 },
    effects: ['+2,4 Lehm/Min.', 'Nur auf Lehmvorkommen baubar'],
  },
  toepferei: {
    id: 'toepferei', name: 'Töpferei', category: 'handwerk',
    desc: 'Formt Lehm zu Krügen, Schalen und Fliesen. Tonwaren sind ein beliebtes Handelsgut – und schmücken jedes Fest.',
    cost: { clay: 10, wood: 6, coins: 22 }, buildTimeSec: 16, size: [1, 1], jobs: 2,
    unlock: 'lehmofen', mode: 'workshop', in: { clay: 1.1 }, out: { pottery: 0.9 },
    effects: ['1,1 Lehm/Min. → 0,9 Tonwaren/Min.', 'Mit Lehmofen-Technik +30 % Ertrag'],
  },
  weberei: {
    id: 'weberei', name: 'Weberei', category: 'handwerk',
    desc: 'Verwandelt Ziegenwolle in bunte Stoffe und Teppiche. Stoff erzielt bei Karawanen hohe Preise.',
    cost: { clay: 10, wood: 8, coins: 26 }, buildTimeSec: 17, size: [1, 1], jobs: 2,
    unlock: 'webkunst', mode: 'workshop', in: { wool: 0.45 }, out: { fabric: 0.6 },
    effects: ['0,45 Wolle/Min. → 0,6 Stoff/Min.'],
  },
  gewuerzstand: {
    id: 'gewuerzstand', name: 'Gewürzstand', category: 'handel',
    desc: 'Ein duftender Marktstand, der Gewürze an die Bewohner verkauft. Bringt Münzen und gute Laune.',
    cost: { clay: 4, wood: 4, coins: 18 }, buildTimeSec: 9, size: [1, 1], jobs: 1,
    mode: 'shop', in: { spices: 0.3 }, out: { coins: 2.8 }, serviceHappiness: 2,
    effects: ['0,3 Gewürze/Min. → 2,8 Münzen/Min.', '+2 Zufriedenheit (bei Betrieb)'],
  },
  marktplatz: {
    id: 'marktplatz', name: 'Marktplatz', category: 'handel',
    desc: 'Das bunte Herz der Oase. Händler zahlen hier bessere Preise, und die Bewohner kommen gern zusammen.',
    cost: { clay: 12, wood: 8, coins: 40 }, buildTimeSec: 22, size: [2, 2], jobs: 2,
    tradeBonus: 0.08, taxBonus: 0.1, serviceHappiness: 4, oasisValue: 3,
    effects: ['Karawanenpreise +8 % (mit Personal)', 'Steuern +10 %', '+4 Zufriedenheit', '+3 Oasenwert'],
  },
  lagerhaus: {
    id: 'lagerhaus', name: 'Lagerhaus', category: 'handel',
    desc: 'Kühle Kammern voller Krüge, Säcke und Kisten. Jedes Lagerhaus erweitert deine Vorräte deutlich.',
    cost: { clay: 14, wood: 10, coins: 30 }, buildTimeSec: 18, size: [2, 2], jobs: 1,
    goodsCapBonus: 180, waterCapBonus: 50,
    effects: ['+180 Lagerplatz für alle Güter', '+50 Wasserlager'],
  },
  karawanserei: {
    id: 'karawanserei', name: 'Karawanserei', category: 'handel',
    desc: 'Ein ummauerter Hof für müde Händler und ihre Kamele. Karawanen kommen häufiger und bringen mehr Ware mit.',
    cost: { clay: 20, wood: 14, coins: 55 }, buildTimeSec: 26, size: [2, 2], jobs: 2,
    unlock: 'karawanenrouten', caravanBoost: true, oasisValue: 2,
    effects: ['Karawanen kommen 25 % häufiger', '+30 % Handelsware je Karawane'],
  },
  schule: {
    id: 'schule', name: 'Schule', category: 'gemeinde',
    desc: 'Hier lernen Kinder und Erwachsene Lesen, Rechnen und die Sterne. Wissen wächst schneller, und die Gemeinde blüht auf.',
    cost: { clay: 16, wood: 10, coins: 45 }, buildTimeSec: 24, size: [2, 2], jobs: 1,
    unlock: 'schrift', mode: 'study', out: { knowledge: 1.0 }, serviceHappiness: 2, oasisValue: 2,
    effects: ['+1,0 Wissen/Min.', '+2 Zufriedenheit'],
  },
  tempel: {
    id: 'tempel', name: 'Tempel', category: 'gemeinde',
    desc: 'Ein stiller Ort mit Kuppel und Säulen. Er hebt die Stimmung und lehrt Achtsamkeit für Wasser und Gemeinschaft.',
    cost: { clay: 26, wood: 12, coins: 70 }, buildTimeSec: 34, size: [2, 2], jobs: 1,
    unlock: 'sternkunde', mode: 'study', out: { knowledge: 0.2 }, temple: true, oasisValue: 6,
    effects: ['+3 Zufriedenheit, mit Priester +8', '+0,2 Wissen/Min.', '+6 Oasenwert'],
  },
  oase_deko: {
    id: 'oase_deko', name: 'Oasen-Deko', category: 'gemeinde',
    desc: 'Ein kleines Becken mit Schilf, Seerosen und Steinen. Ein Ort zum Durchatmen – und ein hübscher Blickfang.',
    cost: { water: 2, clay: 2, coins: 6 }, buildTimeSec: 3, size: [1, 1], jobs: 0,
    serviceHappiness: 1.5, happinessCap: 9, oasisValue: 2,
    effects: ['+1,5 Zufriedenheit (max. +9 aus Deko)', '+2 Oasenwert'],
  },
  laterne: {
    id: 'laterne', name: 'Laterne', category: 'gemeinde',
    desc: 'Erhellt abends Wege und Plätze. Je mehr Laternen, desto wohler fühlen sich die Bewohner nach Sonnenuntergang.',
    cost: { clay: 1, wood: 1, coins: 3 }, buildTimeSec: 2, size: [1, 1], jobs: 0,
    serviceHappiness: 0.5, happinessCap: 5,
    effects: ['+0,5 Zufriedenheit (max. +5)', 'Spendet nachts Licht'],
  },
  mauer: {
    id: 'mauer', name: 'Mauer', category: 'gemeinde',
    desc: 'Eine schützende Wand aus Lehm und Stein. Pflanzen und Ställe in den 8 Nachbarfeldern verlieren bei Sandstürmen und Hitzewellen deutlich weniger Ertrag.',
    cost: { clay: 4, coins: 2 }, buildTimeSec: 3, size: [1, 1], jobs: 0, wall: true,
    effects: ['Schützt die 8 Nachbarfelder', 'Sandsturm: 22 % statt 45 % Verlust'],
  },
};

export const BUILDING_LIST = BUILDING_ORDER.map((id) => BUILDINGS[id]);

export function buildingName(type) {
  return BUILDINGS[type]?.name ?? type;
}

export function unlockedBuildings(techs = []) {
  return BUILDING_LIST.filter((b) => !b.unlock || techs.includes(b.unlock));
}

export function isUnlocked(def, techs = []) {
  return !def.unlock || techs.includes(def.unlock);
}

export function formatCost(cost, names) {
  return Object.entries(cost)
    .map(([k, v]) => `${v} ${names[k] ?? k}`)
    .join(', ');
}
