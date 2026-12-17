// Technologien, Aufträge, Erfolge, Meilensteine und Tutorial-Schritte

export const TECHS = [
  {
    id: 'bewaesserung', name: 'Bewässerungstechnik', branch: 0, tier: 0, icon: 'drop',
    cost: { knowledge: 4, coins: 12 }, requires: [], unlocks: [],
    desc: 'Ausgeklügelte Gräben und Tonröhren versorgen die Felder gleichmäßiger.',
    effects: ['Wassergräben reichen 3 Felder weiter (9 statt 6)', 'Pflanzen brauchen 15 % weniger Wasser'],
  },
  {
    id: 'brunnenbau', name: 'Brunnenbau', branch: 0, tier: 1, icon: 'well',
    cost: { knowledge: 6, coins: 20 }, requires: ['bewaesserung'], unlocks: ['wasserturm'],
    desc: 'Tiefe Schächte, stabile Aufbauten und ein Wasserturm, der die Oase trägt.',
    effects: ['Schaltet den Wasserturm frei', 'Brunnen fördern 25 % mehr Wasser'],
  },
  {
    id: 'lehmofen', name: 'Lehmofen', branch: 1, tier: 0, icon: 'flame',
    cost: { knowledge: 5, coins: 16 }, requires: [], unlocks: ['toepferei'],
    desc: 'Ein heißer Brennofen macht aus feuchtem Lehm haltbare Tonwaren.',
    effects: ['Schaltet die Töpferei frei', 'Töpfereien arbeiten 30 % schneller'],
  },
  {
    id: 'webkunst', name: 'Webkunst', branch: 1, tier: 1, icon: 'fabric',
    cost: { knowledge: 6, coins: 20 }, requires: ['lehmofen'], unlocks: ['weberei'],
    desc: 'Webstühle, Farben aus Pflanzen und geduldige Hände machen aus Wolle Stoff.',
    effects: ['Schaltet die Weberei frei', 'Stoff bringt bei Karawanen hohe Preise'],
  },
  {
    id: 'karawanenrouten', name: 'Karawanenrouten', branch: 2, tier: 1, icon: 'camel',
    cost: { knowledge: 7, coins: 24 }, requires: [], unlocks: ['karawanserei'],
    desc: 'Karten und Verträge mit fernen Händlern sichern sichere Wege durch die Wüste.',
    effects: ['Schaltet die Karawanserei frei', 'Karawanen kommen 10 % häufiger', 'Verkauf +8 %, Einkauf −6 %'],
  },
  {
    id: 'schrift', name: 'Schrift', branch: 3, tier: 0, icon: 'scroll',
    cost: { knowledge: 8, coins: 28 }, requires: [], unlocks: ['schule'],
    desc: 'Auf Ton und Papier festgehaltenes Wissen geht nicht mehr verloren.',
    effects: ['Schaltet die Schule frei', '+25 % Wissensgewinn aus Bevölkerung und Schulen'],
  },
  {
    id: 'sternkunde', name: 'Sternkunde', branch: 3, tier: 1, icon: 'star',
    cost: { knowledge: 10, coins: 36 }, requires: ['schrift'], unlocks: ['tempel'],
    desc: 'Wer die Sterne liest, kennt die Hitze kommen und weiß, wann der Wind dreht.',
    effects: ['Schaltet den Tempel frei', '+10 % Ernte in der Hitze', '+5 % Verkaufspreise bei Karawanen'],
  },
];

export const TECH_BY_ID = Object.fromEntries(TECHS.map((t) => [t.id, t]));
export const TECH_BRANCHES = [
  { title: 'Wasser', ids: ['bewaesserung', 'brunnenbau'] },
  { title: 'Handwerk', ids: ['lehmofen', 'webkunst'] },
  { title: 'Handel', ids: ['karawanenrouten'] },
  { title: 'Geist', ids: ['schrift', 'sternkunde'] },
];

export function completeCount(state, type) {
  let n = 0;
  for (const b of state.buildings) if (b.complete && b.type === type) n++;
  return n;
}

export function techUnlockedName(techId) {
  const t = TECH_BY_ID[techId];
  return t?.name ?? techId;
}

const count = completeCount;

export const GOALS = [
  {
    id: 'g1', title: 'Zwei Beete für den Anfang', reward: { coins: 30, water: 20 },
    desc: 'Lege zwei Gemüsebeete an und gib deiner Oase ein Stück Garten.',
    check: (s) => ({ cur: Math.min(count(s, 'gemuese'), 2), target: 2, label: `${count(s, 'gemuese')}/2 Gemüsebeete` }),
  },
  {
    id: 'g2', title: 'Wasserwege', reward: { coins: 35, knowledge: 4 },
    desc: 'Baue zwei Wassergräben, die an einen Brunnen angeschlossen sind.',
    check: (s) => ({ cur: Math.min(s.derived.activeCanalIds.length, 2), target: 2, label: `${s.derived.activeCanalIds.length}/2 aktive Wassergräben` }),
  },
  {
    id: 'g3', title: 'Ein Zuhause für mehr', reward: { clay: 20, coins: 40, knowledge: 5 },
    desc: 'Schaffe Wohnraum und freie Arbeit, damit neue Bewohner den Weg in deine Oase finden. Erreiche 6 Bewohner.',
    check: (s) => ({ cur: Math.min(s.residents.length, 6), target: 6, label: `${s.residents.length}/6 Bewohner` }),
  },
  {
    id: 'g4', title: 'Grüne Oase', reward: { water: 30, coins: 45, knowledge: 6 },
    desc: 'Pflanze vier Dattelpalmen und lege zwei Oasen-Dekorationen an.',
    check: (s) => {
      const p = count(s, 'dattelpalme');
      const d = count(s, 'oase_deko');
      return { cur: Math.min(p, 4) + Math.min(d, 2), target: 6, label: `${p}/4 Palmen · ${d}/2 Deko` };
    },
  },
  {
    id: 'g5', title: 'Werkstattgeist', reward: { wood: 15, coins: 60, knowledge: 8 },
    desc: 'Erforsche zwei Technologien und errichte eine Töpferei.',
    check: (s) => {
      const t = s.techs.length;
      const p = count(s, 'toepferei');
      return { cur: Math.min(t, 2) + Math.min(p, 1), target: 3, label: `${t}/2 Technologien · ${p}/1 Töpferei` };
    },
  },
  {
    id: 'g6', title: 'Handelswege', reward: { coins: 80, wood: 20, knowledge: 8 },
    desc: 'Handle mit Karawanen: Verkaufe Waren oder kaufe Vorräte. Insgesamt 12 Einheiten.',
    check: (s) => ({ cur: Math.min(Math.floor(s.stats.caravanUnits), 12), target: 12, label: `${Math.floor(s.stats.caravanUnits)}/12 gehandelte Einheiten` }),
  },
  {
    id: 'g7', title: 'Gemeinsam wachsen', reward: { coins: 100, knowledge: 12 },
    desc: 'Erreiche 12 Bewohner und halte die Zufriedenheit bei mindestens 70.',
    check: (s) => {
      const pop = s.residents.length;
      const hap = Math.floor(s.happiness);
      return { cur: Math.min(pop, 12) + Math.min(hap, 70), target: 82, label: `${pop}/12 Bewohner · ${Math.round(s.happiness)}/70 Zufriedenheit` };
    },
  },
  {
    id: 'g8', title: 'Leuchtturm der Wüste', reward: { coins: 250, knowledge: 15 },
    desc: 'Errichte Schule und Tempel und erforsche alle sieben Technologien.',
    check: (s) => {
      const sch = count(s, 'schule');
      const tem = count(s, 'tempel');
      const te = s.techs.length;
      return { cur: Math.min(sch, 1) + Math.min(tem, 1) + Math.min(te, 7), target: 9, label: `${sch}/1 Schule · ${tem}/1 Tempel · ${te}/7 Technologien` };
    },
  },
];

export const MILESTONES = [
  { id: 'm1', pop: 1, title: 'Keimzelle', desc: 'Die ersten Bewohner sind da.' },
  { id: 'm2', pop: 6, title: 'Weiler', desc: 'Aus Zelten werden Häuser.' },
  { id: 'm3', pop: 12, title: 'Dorf', desc: 'Die Oase hat ein Herz.' },
  { id: 'm4', pop: 20, title: 'Stadt', desc: 'Ein Ort, von dem Karawanen erzählen.' },
  { id: 'm5', pop: 35, title: 'Große Oase', desc: 'Die Wüste blüht.' },
];

export const ACHIEVEMENTS = [
  { id: 'erster_bau', title: 'Der erste Stein', desc: 'Stelle dein erstes eigenes Gebäude fertig.', icon: 'hammer', check: (s) => s.stats.builtByPlayer >= 1 },
  { id: 'gruener_daumen', title: 'Grüner Daumen', desc: 'Habe gleichzeitig 6 bewässerte Nutzpflanzen.', icon: 'sprout', check: (s) => s.stats.maxWateredPlants >= 6 },
  { id: 'wasserwege', title: 'Wasser marsch!', desc: 'Betreibe 6 aktive Wassergräben zugleich.', icon: 'waves', check: (s) => s.derived.activeCanalIds.length >= 6 },
  { id: 'erster_handel', title: 'Karawanenfreund', desc: 'Schließe deinen ersten Handel mit einer Karawane ab.', icon: 'camel', check: (s) => s.stats.trades >= 1 },
  { id: 'seidenstrasse', title: 'Seidenstraße', desc: 'Handle insgesamt 40 Einheiten mit Karawanen.', icon: 'shop', check: (s) => s.stats.caravanUnits >= 40 },
  { id: 'regenmacher', title: 'Regenmacher', desc: 'Erlebe einen Regenschauer in der Oase.', icon: 'rain', check: (s) => s.stats.weatherExperienced.includes('rain') },
  { id: 'hitzefest', title: 'Hitzefest', desc: 'Überstehe eine Hitzewelle.', icon: 'heat', check: (s) => !!s.stats.weatherSurvived.heatwave },
  { id: 'sturmfest', title: 'Sturmfest', desc: 'Überstehe einen Sandsturm.', icon: 'storm', check: (s) => !!s.stats.weatherSurvived.sandstorm },
  { id: 'gelehrter', title: 'Gelehrter', desc: 'Erforsche deine erste Technologie.', icon: 'scroll', check: (s) => s.techs.length >= 1 },
  { id: 'alle_meister', title: 'Alle Meister', desc: 'Erforsche alle sieben Technologien.', icon: 'star', check: (s) => s.techs.length >= TECHS.length },
  { id: 'baumeister', title: 'Baumeister', desc: 'Stelle insgesamt 25 eigene Gebäude fertig.', icon: 'build', check: (s) => s.stats.builtByPlayer >= 25 },
  { id: 'wohlstand', title: 'Schatzkammer', desc: 'Habe 500 Münzen zugleich.', icon: 'coin', check: (s) => s.stats.maxCoins >= 500 },
  { id: 'oasenkoenig', title: 'Oasenkönig', desc: 'Habe 8 Dattelpalmen und 6 Oasen-Deko zugleich.', icon: 'palm', check: (s) => count(s, 'dattelpalme') >= 8 && count(s, 'oase_deko') >= 6 },
];

export const TUTORIAL = [
  {
    id: 'camera', title: 'Schau dich um',
    text: 'Ziehe die Karte mit der Maus oder einem Finger. Zoome mit dem Mausrad oder mit zwei Fingern.',
    action: null, check: (s) => !!s.stats.cameraMoved,
  },
  {
    id: 'field', title: 'Ein Beet für den Anfang',
    text: 'Wähle ein Gemüsebeet und setze es in die Nähe des Brunnens. Blaue Felder sind bewässert.',
    action: { label: 'Gemüsebeet wählen', kind: 'build', id: 'gemuese' }, check: (s) => count(s, 'gemuese') >= 1,
  },
  {
    id: 'canal', title: 'Wasserwege',
    text: 'Baue einen Wassergraben direkt an den Brunnen. Er leitet Wasser bis zu 6 Felder weit.',
    action: { label: 'Wassergraben wählen', kind: 'build', id: 'wassergraben' }, check: (s) => s.derived.activeCanalIds.length >= 1,
  },
  {
    id: 'palm', title: 'Schatten spenden',
    text: 'Pflanze eine weitere Dattelpalme in Reichweite von Brunnen oder Graben.',
    action: { label: 'Dattelpalme wählen', kind: 'build', id: 'dattelpalme' }, check: (s) => count(s, 'dattelpalme') >= 3,
  },
  {
    id: 'tech', title: 'Wissen säen',
    text: 'Öffne die Forschung und erforsche deine erste Technologie.',
    action: { label: 'Forschung öffnen', kind: 'modal', id: 'tech' }, check: (s) => s.techs.length >= 1,
  },
  {
    id: 'trade', title: 'Die Karawane naht',
    text: 'Sobald eine Karawane eingetroffen ist: Öffne den Handel und kaufe oder verkaufe etwas.',
    action: { label: 'Handel öffnen', kind: 'modal', id: 'trade' }, check: (s) => s.stats.trades >= 1,
  },
];
