// Spielsimulation: Zeit, Wetter, Wasser, Produktion, Bedürfnisse, Bevölkerung, Bewohner

import {
  GRID_W, GM_PER_REAL_SEC, GM_PER_REAL_MIN, MINUTES_PER_DAY, SEASONS, WEATHER,
  WATER_PER_POP, FOOD_PER_POP, KNOWLEDGE_PER_POP, GROWTH_SECONDS, WITHER_SECONDS, RECOVER_SECONDS,
  RESOURCES, RES_NAMES, clamp, getCalendar, chebyshev, tileIndex,
} from './constants.js';
import { BUILDINGS } from './buildings.js';
import { rand } from './rng.js';
import { pushFeed } from './feed.js';
import {
  recomputeDerived, reconcilePopulation, goodsCapFor, isBuildingWatered, homeOccupancy,
  createResident, nextResidentName,
} from './state.js';
import { activeWeather, weatherForecast, rollNewDay, updateCaravan } from './economy.js';
import { checkProgress } from './progress.js';
import { findPath, pickAccessTile, freeTileNear, advanceAlongPath } from './path.js';

const RESIDENT_SPEED = 0.26; // Felder je Spielminute (≈ 1,56 Felder/s bei 1×)

export function getModifiers(state) {
  const cal = getCalendar(state.time.total);
  const weatherId = activeWeather(state);
  const season = SEASONS[cal.seasonIndex];
  const weather = WEATHER[weatherId];
  return {
    cal,
    seasonIdx: cal.seasonIndex,
    season,
    weatherId,
    weather,
    wellMult: season.well * weather.well,
    cropWaterMult: season.cropWater * weather.cropWater,
    plantWaterTech: state.techs.includes('bewaesserung') ? 0.85 : 1,
    knowledgeMult: state.techs.includes('schrift') ? 1.25 : 1,
    heatHarvest: state.techs.includes('sternkunde') && cal.seasonIndex === 1 ? 1.1 : 1,
    handwerk: weather.handwerk,
  };
}

export function weatherHarvestFactor(weatherId, wallProtected, isFarm = false) {
  if (weatherId === 'rain') return isFarm ? WEATHER.rain.farm : WEATHER.rain.harvest;
  if (weatherId === 'heatwave') {
    if (wallProtected) return isFarm ? 0.97 : 0.92;
    return isFarm ? WEATHER.heatwave.farm : WEATHER.heatwave.harvest;
  }
  if (weatherId === 'sandstorm') {
    if (wallProtected) return isFarm ? 0.9 : 0.78;
    return isFarm ? WEATHER.sandstorm.farm : WEATHER.sandstorm.harvest;
  }
  return 1;
}

// ---------- Zeit & Wetter ----------

function startWeather(state, w) {
  w.phase = 'active';
  if (!state.stats.weatherExperienced.includes(w.type)) state.stats.weatherExperienced.push(w.type);
  const info = {
    rain: { title: 'Regen zieht auf', icon: 'rain' },
    heatwave: { title: 'Hitzewelle rollt an', icon: 'heat' },
    sandstorm: { title: 'Sandsturm braut sich zusammen', icon: 'storm' },
  }[w.type] ?? { title: 'Das Wetter ändert sich', icon: 'sun' };
  pushFeed(state, { title: info.title, text: WEATHER[w.type].desc, tone: 'weather', kind: 'weather-start', icon: info.icon });
}

function endWeather(state, w, silent = false) {
  w.phase = 'done';
  state.stats.weatherSurvived[w.type] = true;
  if (silent) return;
  const info = {
    rain: { title: 'Der Regen zieht weiter', text: 'Die Pflanzen haben getrunken. Der Himmel klart auf.' },
    heatwave: { title: 'Die Hitzewelle bricht', text: 'Die Luft kühlt sich langsam ab.' },
    sandstorm: { title: 'Der Sandsturm flaut ab', text: 'Der Staub legt sich. Die Oase atmet auf.' },
  }[w.type] ?? { title: 'Das Wetter klart auf', text: '' };
  pushFeed(state, { title: info.title, text: info.text, tone: 'info', kind: 'weather-end', icon: 'sun' });
}

function morningForecastText(state) {
  return weatherForecast(state).forecast;
}

function advanceClockAndWeather(state, dtGM) {
  const beforeDay = Math.floor(state.time.total / MINUTES_PER_DAY);
  state.time.total += dtGM;
  const afterDay = Math.floor(state.time.total / MINUTES_PER_DAY);
  if (afterDay > beforeDay) {
    if (state.weather && state.weather.phase === 'active') endWeather(state, state.weather, true);
    for (let d = beforeDay + 1; d <= afterDay; d++) {
      const prevCal = getCalendar(d * MINUTES_PER_DAY - 1);
      const newCal = getCalendar(d * MINUTES_PER_DAY + 1);
      rollNewDay(state, d);
      const fc = morningForecastText(state);
      if (prevCal.seasonIndex !== newCal.seasonIndex) {
        pushFeed(state, {
          title: `${newCal.season.name} beginnt`,
          text: `${newCal.season.tagline} Heute: ${fc}.`,
          tone: 'weather', kind: 'season', icon: newCal.season.icon,
        });
      } else {
        pushFeed(state, {
          title: `Tag ${newCal.day} · ${newCal.season.name}`,
          text: `Heute: ${fc}.`,
          tone: 'info', kind: 'day', icon: newCal.season.icon,
        });
      }
    }
  }
  const cal = getCalendar(state.time.total);
  const w = state.weather;
  if (!w || w.dayIndex !== cal.dayIndex) {
    rollNewDay(state, cal.dayIndex);
  }
  const cur = state.weather;
  if (cur.type === 'clear') { cur.phase = 'done'; return; }
  if (cur.phase === 'pending' && cal.minuteOfDay >= cur.startMinute) startWeather(state, cur);
  if (cur.phase === 'active' && cal.minuteOfDay >= cur.startMinute + cur.duration) endWeather(state, cur);
}

// ---------- Gebäudefortschritt ----------

function progressBuildings(state, dtGM) {
  const completedNow = [];
  for (const b of state.buildings) {
    if (b.complete) continue;
    const def = BUILDINGS[b.type];
    b.built += dtGM / (def.buildTimeSec * GM_PER_REAL_SEC);
    if (b.built >= 1) {
      b.built = 1;
      b.complete = true;
      if (def.mode === 'plant') { b.health = 100; b.wateredNow = false; }
      if (!b.starter) state.stats.builtByPlayer++;
      completedNow.push(b);
    }
  }
  return completedNow;
}

// ---------- Wasser ----------

function computeWaterFlow(state, mods, dtGM) {
  const dtMin = dtGM / GM_PER_REAL_MIN;
  const raining = mods.weatherId === 'rain';
  const der = state.derived;
  const techWell = state.techs.includes('brunnenbau') ? 1.25 : 1;

  let wellRate = 0;
  for (const b of der.wells) {
    const def = BUILDINGS[b.type];
    const eff = b.efficiency ?? 0;
    const tower = der.wellTowerBoost.get(b.id) ? 1 + (BUILDINGS.wasserturm.wellBoost ?? 0.15) : 1;
    const rate = (def.waterProd ?? 0) * eff * mods.wellMult * tower * techWell;
    b.waterRate = rate;
    wellRate += rate;
  }

  const popUse = state.residents.length * WATER_PER_POP;
  let plantUse = 0;
  let farmUse = 0;
  const watering = [];
  for (const b of der.completed) {
    const def = BUILDINGS[b.type];
    if (def.mode === 'plant') {
      const geo = isBuildingWatered(state, b);
      const watered = geo || raining;
      b.wateredNow = watered;
      if (watering.length < 200) watering.push(b.id);
      if (watered) {
        const need = (def.waterNeed ?? 0) * mods.cropWaterMult * mods.plantWaterTech;
        b.waterDemandRate = need;
        plantUse += need;
      } else b.waterDemandRate = 0;
    } else if (def.mode === 'farm') {
      const need = (def.waterNeed ?? 0) * mods.cropWaterMult;
      b.waterDemandRate = need;
      farmUse += need;
    } else {
      b.waterDemandRate = 0;
    }
  }

  const demandRate = popUse + plantUse + farmUse;
  const waterBefore = state.res.water;
  const cap = der.waterCap;
  const available = waterBefore + wellRate * dtMin;
  const demanded = demandRate * dtMin;
  const consumed = Math.min(available, demanded);
  const afterRaw = available - consumed;
  const overflow = Math.max(0, afterRaw - cap);
  state.res.water = clamp(afterRaw, 0, cap);
  const coverage = demanded > 1e-12 ? clamp(consumed / demanded, 0, 1) : 1;
  const shortage = demandRate > 1e-9 && coverage < 0.97;
  state.flow = {
    waterProd: wellRate,
    waterUseTotal: demandRate,
    waterNet: wellRate - demandRate,
    waterBefore,
    waterAfter: state.res.water,
    waterDelta: state.res.water - waterBefore,
    coverage,
    shortage,
    raining,
    breakdown: { population: popUse, plants: plantUse, livestock: farmUse },
    overflow,
    waterCap: cap,
    wateredPlantCount: der.completed.filter((b) => BUILDINGS[b.type].mode === 'plant' && b.wateredNow).length,
    activeCanalCount: der.activeCanalIds.length,
    taxIncome: 0,
    foodUse: 0,
    foodCoverage: 1,
    foodShortage: false,
    passiveKnowledge: 0,
  };
  return state.flow;
}

function updatePlantHealth(state, mods, wf, dtGM) {
  const recoverStep = dtGM / (RECOVER_SECONDS * GM_PER_REAL_SEC);
  const witherStep = dtGM / (WITHER_SECONDS * GM_PER_REAL_SEC);
  for (const b of state.derived.completed) {
    const def = BUILDINGS[b.type];
    if (def.mode !== 'plant') continue;
    const prev = b.health ?? 100;
    const supplied = b.wateredNow && wf.coverage >= 0.95;
    if (supplied) {
      b.health = Math.min(100, prev + recoverStep * 100);
      b.healthTrend = b.health > prev + 0.0001 ? 'up' : 'flat';
    } else {
      const mult = wf.raining ? 0.6 : 1;
      b.health = Math.max(0, prev - witherStep * 100 * mult);
      b.healthTrend = b.health < prev - 0.0001 ? 'down' : 'flat';
      if (prev >= 35 && b.health < 35) {
        state.stats.cropsWithered = (state.stats.cropsWithered ?? 0) + 1;
      }
    }
  }
}

// ---------- Produktion & Verbrauch ----------

function capFor(state, resource) {
  return goodsCapFor(state, resource);
}

function addResource(state, key, amount) {
  if (!(amount > 0)) return 0;
  const cur = state.res[key] ?? 0;
  const cap = capFor(state, key);
  const next = Math.min(cap, cur + amount);
  const applied = Math.max(0, next - cur);
  state.res[key] = next;
  return applied;
}

function consumeResource(state, key, amount) {
  const cur = state.res[key] ?? 0;
  const used = Math.min(cur, amount);
  state.res[key] = cur - used;
  return used;
}

function resetRuntime(b) {
  if (!b.runtime) b.runtime = {};
  b.runtime.out = {};
  b.runtime.inUsed = {};
  b.runtime.working = false;
  b.runtime.status = 'Bereit';
  b.runtime.tone = 'info';
}

function setStatus(b, status, tone, working = false) {
  b.runtime.status = status;
  b.runtime.tone = tone;
  b.runtime.working = working;
}

function produceOutputs(state, b, outRates, factor, dtMin) {
  // Prüft Lagergrenzen und erzeugt Güter. Gibt {scale, fullKey} zurück.
  let scale = 1;
  let fullKey = null;
  for (const [key, rate] of Object.entries(outRates)) {
    const amount = rate * factor * dtMin;
    if (amount <= 0) continue;
    const cap = capFor(state, key);
    if (!Number.isFinite(cap)) continue;
    const room = cap - (state.res[key] ?? 0);
    const frac = clamp(room / amount, 0, 1);
    if (frac < scale) { scale = frac; fullKey = key; }
  }
  if (scale <= 1e-9) return { scale: 0, fullKey };
  for (const [key, rate] of Object.entries(outRates)) {
    const applied = addResource(state, key, rate * factor * scale * dtMin);
    b.runtime.out[key] = dtMin > 0 ? applied / dtMin : 0;
  }
  return { scale, fullKey };
}

function runConverter(state, b, def, factor, dtMin) {
  const ins = def.in ?? {};
  const outs = def.out ?? {};
  let inScale = 1;
  let missingKey = null;
  for (const [key, rate] of Object.entries(ins)) {
    const need = rate * factor * dtMin;
    if (need <= 1e-12) continue;
    const frac = clamp((state.res[key] ?? 0) / need, 0, 1);
    if (frac < inScale) { inScale = frac; missingKey = key; }
  }
  let outScale = 1;
  let fullKey = null;
  for (const [key, rate] of Object.entries(outs)) {
    const amount = rate * factor * dtMin;
    if (amount <= 1e-12) continue;
    const cap = capFor(state, key);
    if (!Number.isFinite(cap)) continue;
    const room = cap - (state.res[key] ?? 0);
    const frac = clamp(room / amount, 0, 1);
    if (frac < outScale) { outScale = frac; fullKey = key; }
  }
  const inDeficit = inScale < outScale;
  const scale = clamp(Math.min(inScale, outScale), 0, 1);
  if (scale <= 1e-9) {
    if (inScale <= 1e-9 && missingKey) {
      const label = { clay: 'Kein Lehm', wool: 'Keine Wolle', spices: 'Keine Gewürze' }[missingKey] ?? `Kein ${RES_NAMES[missingKey]}`;
      setStatus(b, label, 'warn', false);
    } else {
      setStatus(b, 'Lager voll', 'info', false);
    }
    return;
  }
  for (const [key, rate] of Object.entries(ins)) {
    const used = consumeResource(state, key, rate * factor * scale * dtMin);
    b.runtime.inUsed[key] = dtMin > 0 ? used / dtMin : 0;
  }
  for (const [key, rate] of Object.entries(outs)) {
    const applied = addResource(state, key, rate * factor * scale * dtMin);
    b.runtime.out[key] = dtMin > 0 ? applied / dtMin : 0;
  }
  b.runtime.working = true;
  if (scale < 0.985) {
    if (inDeficit && missingKey) {
      setStatus(b, `Wenig ${RES_NAMES[missingKey]}`, 'warn', true);
    } else {
      setStatus(b, 'Lager voll', 'info', true);
    }
  } else {
    if (def.mode === 'shop') setStatus(b, 'Verkauft', 'good', true);
    else if (def.mode === 'study') setStatus(b, def.temple ? 'Segnet' : 'Lehrt', 'good', true);
    else setStatus(b, 'In Betrieb', 'good', true);
  }
}

function runBuildingsProduction(state, mods, wf, dtGM) {
  const dtMin = dtGM / GM_PER_REAL_MIN;
  const weatherId = mods.weatherId;
  const der = state.derived;
  const cap = der.goodsCap;

  for (const b of state.buildings) {
    if (!b.complete) {
      b.runtime = b.runtime || {};
      setStatus(b, `Baustelle – ${Math.floor((b.built || 0) * 100)} %`, 'building', false);
      continue;
    }
    resetRuntime(b);
    const def = BUILDINGS[b.type];
    const eff = b.efficiency ?? (def.jobs > 0 ? 0 : 1);
    const wallProt = der.wallProtected.has(b.id);

    if (b.type === 'brunnen') {
      if (eff <= 0) setStatus(b, 'Keine Arbeiter', 'warn', false);
      else if (state.res.water >= der.waterCap - 0.01 && wf.waterNet > 0) setStatus(b, 'Wasserlager voll', 'info', true);
      else setStatus(b, 'Fördert Wasser', 'good', true);
      b.runtime.out.water = b.waterRate ?? 0;
      continue;
    }
    if (b.type === 'wassergraben') {
      if (b.runtime.activeCanal) setStatus(b, 'Leitet Wasser', 'good', true);
      else setStatus(b, 'Nicht angeschlossen', 'warn', false);
      continue;
    }
    if (def.housing) {
      const occ = homeOccupancy(state, b);
      setStatus(b, occ > 0 ? `Bewohnt (${occ}/${def.housing})` : 'Bezugsbereit', 'good', true);
      continue;
    }
    if (def.wall) { setStatus(b, 'Schützt die Nachbarschaft', 'good', true); continue; }
    if (b.type === 'oase_deko') { setStatus(b, 'Blüht', 'good', true); continue; }
    if (b.type === 'laterne') { setStatus(b, 'Leuchtet', 'good', true); continue; }
    if (b.type === 'lagerhaus') { setStatus(b, 'Lagert Vorräte', 'good', true); continue; }

    if (def.mode === 'plant') {
      const outEntries = Object.entries(def.out);
      if (b.health < 35) {
        setStatus(b, 'Verwelkt', 'danger', false);
        continue;
      }
      if (!b.wateredNow) {
        setStatus(b, 'Dürstet – kein Wasser in Reichweite', 'warn', false);
        continue;
      }
      if (wf.coverage < 0.95) {
        setStatus(b, 'Dürstet – Wassermangel', 'warn', false);
        // Bei leichtem Mangel wächst noch ein kleiner Teil
        if (wf.coverage < 0.6) continue;
      }
      if (eff <= 0) { setStatus(b, 'Keine Arbeiter', 'warn', false); continue; }
      const harvest = mods.season.harvest * weatherHarvestFactor(weatherId, wallProt, false) * mods.heatHarvest;
      const factor = eff * harvest * (b.health / 100) * (wf.coverage < 0.95 ? wf.coverage : 1);
      const res = produceOutputs(state, b, def.out, factor, dtMin);
      if (res.scale <= 1e-9) { setStatus(b, 'Lager voll', 'info', false); continue; }
      b.runtime.working = true;
      if (wf.coverage < 0.95) setStatus(b, 'Dürstet – Wassermangel', 'warn', true);
      else if (res.scale < 0.985) setStatus(b, 'Lager voll', 'info', true);
      else if (b.health < 99) setStatus(b, b.healthTrend === 'up' ? 'Erholt sich' : 'Dürstet', b.health < 80 ? 'warn' : 'info', true);
      else setStatus(b, 'Gedeiht', 'good', true);
      if (def.out.food) state.stats.totalHarvest = (state.stats.totalHarvest ?? 0) + (b.runtime.out.food ?? 0) * dtMin;
      continue;
    }

    if (def.mode === 'farm') {
      if (eff <= 0) { setStatus(b, 'Keine Arbeiter', 'warn', false); continue; }
      const harvest = mods.season.harvest * weatherHarvestFactor(weatherId, wallProt, true);
      const waterFactor = clamp(wf.coverage, 0.3, 1);
      const factor = eff * harvest * waterFactor;
      const res = produceOutputs(state, b, def.out, factor, dtMin);
      if (res.scale <= 1e-9) { setStatus(b, 'Lager voll', 'info', false); continue; }
      b.runtime.working = true;
      if (res.scale < 0.985) setStatus(b, 'Lager voll', 'info', true);
      else if (wf.shortage) setStatus(b, 'Wenig Wasser', 'warn', true);
      else setStatus(b, 'In Betrieb', 'good', true);
      continue;
    }

    if (def.mode === 'mine') {
      if (eff <= 0) { setStatus(b, 'Keine Arbeiter', 'warn', false); continue; }
      const factor = eff * (weatherId === 'sandstorm' ? 0.75 : 1);
      const res = produceOutputs(state, b, def.out, factor, dtMin);
      if (res.scale <= 1e-9) { setStatus(b, 'Lager voll', 'info', false); continue; }
      b.runtime.working = true;
      if (res.scale < 0.985) setStatus(b, 'Lager voll', 'info', true);
      else setStatus(b, weatherId === 'sandstorm' ? 'Arbeitet langsam' : 'Lehmabbau', weatherId === 'sandstorm' ? 'info' : 'good', true);
      continue;
    }

    if (def.mode === 'workshop') {
      if (eff <= 0) { setStatus(b, 'Keine Arbeiter', 'warn', false); continue; }
      let factor = eff * mods.handwerk;
      if (b.type === 'toepferei' && state.techs.includes('lehmofen')) factor *= 1.3;
      runConverter(state, b, def, factor, dtMin);
      continue;
    }

    if (def.mode === 'shop') {
      if (eff <= 0) { setStatus(b, 'Keine Arbeiter', 'warn', false); continue; }
      const factor = eff * (weatherId === 'sandstorm' ? 0.7 : 1);
      runConverter(state, b, def, factor, dtMin);
      continue;
    }

    if (def.mode === 'study') {
      if (eff <= 0) { setStatus(b, 'Keine Arbeiter', 'warn', false); continue; }
      const factor = eff * (weatherId === 'sandstorm' ? 0.8 : 1) * mods.knowledgeMult;
      const res = produceOutputs(state, b, def.out, factor, dtMin);
      if (res.scale <= 1e-9) { setStatus(b, 'Lager voll', 'info', false); continue; }
      b.runtime.working = true;
      setStatus(b, def.temple ? (eff >= 1 ? 'Segnet' : 'Wenig Personal') : 'Lehrt', eff < 1 ? 'info' : 'good', true);
      continue;
    }

    // Gebäude ohne eigene Produktion, aber mit Arbeitsplätzen (Marktplatz, Karawanserei ...)
    if ((def.jobs ?? 0) > 0) {
      if (eff <= 0) setStatus(b, 'Keine Arbeiter', 'warn', false);
      else setStatus(b, eff < 1 ? 'Wenig Personal' : 'In Betrieb', eff < 1 ? 'info' : 'good', true);
    } else {
      setStatus(b, 'Bereit', 'good', true);
    }
    void cap;
  }

  // Nahrungsverbrauch der Bevölkerung
  const pop = state.residents.length;
  const foodNeedRate = pop * FOOD_PER_POP;
  const foodBefore = state.res.food;
  const foodWanted = foodNeedRate * dtMin;
  let foodEaten = 0;
  if (foodWanted > 1e-12) {
    const avail = Math.min(state.res.food, foodWanted);
    foodEaten = consumeResource(state, 'food', avail);
  }
  state.flow.foodUse = foodNeedRate;
  state.flow.foodCoverage = foodWanted > 1e-12 ? clamp(foodEaten / foodWanted, 0, 1) : 1;
  state.flow.foodShortage = foodNeedRate > 1e-9 && state.flow.foodCoverage < 0.97;
  state.flow.foodDelta = state.res.food - foodBefore;

  // Passives Wissen und Steuern
  const knowledgeMult = mods.knowledgeMult;
  const passiveK = pop * KNOWLEDGE_PER_POP * knowledgeMult;
  if (passiveK > 0) addResource(state, 'knowledge', passiveK * dtMin);
  state.flow.passiveKnowledge = passiveK;

  const taxRate = state.economy.taxRate ?? 10;
  const marketEff = der.completed.filter((b) => b.type === 'marktplatz').reduce((s, b) => Math.min(1, s + (b.efficiency ?? 0)), 0);
  const taxPerMin = pop * 0.7 * (taxRate / 100) * (1 + 0.1 * marketEff);
  if (taxPerMin > 0) {
    state.res.coins = (state.res.coins ?? 0) + taxPerMin * dtMin;
    state.economy.taxTotal = (state.economy.taxTotal ?? 0) + taxPerMin * dtMin;
  }
  state.flow.taxIncome = taxPerMin;
  state.flow.knowledgeRate = passiveK + state.derived.completed.reduce((s, b) => {
    if (b.runtime.working && BUILDINGS[b.type].out?.knowledge) return s + (b.runtime.out.knowledge ?? 0);
    return s;
  }, 0);
}

// ---------- Bedürfnisse, Zufriedenheit, Bevölkerung ----------

function round1(n) {
  return Math.round(n * 10) / 10;
}

export function growthStatus(state) {
  const pop = state.residents.length;
  const der = state.derived;
  const wf = state.flow;
  const freeHousing = Math.max(0, der.housingCapacity - pop);
  const openJobs = Math.max(0, der.jobsTotal - pop);
  const happy = state.happiness ?? 0;
  const waterOK = pop === 0 || (!wf?.shortage && (state.res.water ?? 0) > 0.05);
  const foodOK = pop === 0 || (!wf?.foodShortage && (state.res.food ?? 0) > 0.05);
  const conditions = [
    { id: 'housing', ok: freeHousing > 0, label: `Freier Wohnraum (${freeHousing})`, hint: 'Baue ein Zelt oder Lehmhaus.' },
    { id: 'jobs', ok: openJobs > 0, label: `Freie Arbeitsplätze (${openJobs})`, hint: 'Baue Betriebe, die Arbeit geben.' },
    { id: 'water', ok: waterOK && state.res.water >= 12, label: `Wasserreserve (mind. 12, jetzt ${Math.floor(state.res.water)})`, hint: 'Baue Brunnen oder Wassergräben.' },
    { id: 'food', ok: foodOK && state.res.food >= 8, label: `Nahrungsreserve (mind. 8, jetzt ${Math.floor(state.res.food)})`, hint: 'Lege Beete an oder halte Ziegen.' },
    { id: 'happiness', ok: happy >= 55, label: `Zufriedenheit ab 55 (${Math.round(happy)})`, hint: 'Weniger Steuern, mehr Deko, Laternen und Dienste.' },
  ];
  const ok = conditions.every((c) => c.ok);
  return {
    pop, freeHousing, openJobs, happy, waterOK, foodOK,
    conditions, ok, progress: clamp(state.population.growthProgress / (GROWTH_SECONDS * GM_PER_REAL_SEC), 0, 1),
    progressSeconds: Math.max(0, (1 - clamp(state.population.growthProgress / (GROWTH_SECONDS * GM_PER_REAL_SEC), 0, 1)) * GROWTH_SECONDS),
  };
}

function updatePopulation(state, mods, wf, dtGM) {
  const der = state.derived;
  const pop = state.residents.length;
  const weatherId = mods.weatherId;
  const byId = new Map(state.buildings.map((b) => [b.id, b]));
  const completed = der.completed;
  const dtMin = dtGM / GM_PER_REAL_MIN;

  // Unterkunft
  let housed = 0;
  let comfortSum = 0;
  for (const r of state.residents) {
    const hb = r.homeId != null ? byId.get(r.homeId) : null;
    if (hb && hb.complete && BUILDINGS[hb.type].housing) {
      housed++;
      comfortSum += BUILDINGS[hb.type].comfort ?? 0.5;
    }
  }
  const avgComfort = pop > 0 ? comfortSum / pop : 0;
  const homeless = Math.max(0, pop - housed);

  // Dienste
  let decoH = 0, lanternH = 0, marketH = 0, standH = 0, schoolH = 0, templeH = 0;
  for (const b of completed) {
    const def = BUILDINGS[b.type];
    if (!def.serviceHappiness) continue;
    if (b.type === 'oase_deko') decoH += def.serviceHappiness;
    else if (b.type === 'laterne') lanternH += def.serviceHappiness;
    else if (b.type === 'marktplatz') marketH += def.serviceHappiness * (b.efficiency ?? 0);
    else if (b.type === 'gewuerzstand') standH += b.runtime.working ? def.serviceHappiness * (b.efficiency ?? 0) : 0;
    else if (b.type === 'schule') schoolH += b.runtime.working ? def.serviceHappiness * (b.efficiency ?? 0) : 0;
    else if (b.type === 'tempel') templeH += 3 + 5 * (b.efficiency ?? 0);
    else if ((def.jobs ?? 0) === 0) {
      // generische Dekoration mit Obergrenze
      if (b.type === 'oase_deko') decoH += def.serviceHappiness;
    }
  }
  decoH = Math.min(9, decoH);
  lanternH = Math.min(5, lanternH);
  schoolH = Math.min(4, schoolH);
  const servicesRaw = decoH + lanternH + marketH + standH + schoolH + templeH;
  const services = Math.min(24, servicesRaw);

  const waterOK = pop === 0 || (!wf.shortage && state.res.water > 0.05);
  const foodOK = pop === 0 || (!wf.foodShortage && state.res.food > 0.05);
  const employed = completed.reduce((s, b) => s + (b.staff ?? 0), 0);
  const unemployed = Math.max(0, pop - Math.min(pop, der.jobsTotal));
  const taxRate = state.economy.taxRate ?? 10;
  const taxPenalty = taxRate > 10 ? -(taxRate - 10) * 0.6 : 0;
  const unempPenalty = -Math.min(6, unemployed * 1.5);

  const parts = [
    { key: 'base', label: 'Grundstimmung', value: 50 },
    { key: 'housing', label: 'Unterkunft', value: round1(avgComfort * 14), detail: `${housed}/${pop} Bewohner mit Dach` },
  ];
  if (homeless > 0) parts.push({ key: 'homeless', label: 'Obdachlosigkeit', value: -15, detail: `${homeless} ohne Dach` });
  parts.push({ key: 'water', label: 'Wasserversorgung', value: waterOK ? 6 : -14, detail: waterOK ? 'Alle haben genug zu trinken' : 'Wassermangel!' });
  parts.push({ key: 'food', label: 'Nahrung', value: foodOK ? 6 : -14, detail: foodOK ? 'Vorräte reichen' : 'Hungersnot!' });
  parts.push({
    key: 'services', label: 'Dienste & Schmuck', value: round1(services),
    detail: [
      decoH ? `Deko +${round1(decoH)}` : '', lanternH ? `Laternen +${round1(lanternH)}` : '',
      marketH ? `Markt +${round1(marketH)}` : '', standH ? `Gewürzstand +${round1(standH)}` : '',
      schoolH ? `Schule +${round1(schoolH)}` : '', templeH ? `Tempel +${round1(templeH)}` : '',
    ].filter(Boolean).join(', ') || 'Noch keine Dienste',
  });
  if (taxPenalty !== 0) parts.push({ key: 'tax', label: 'Steuerlast', value: round1(taxPenalty), detail: `${taxRate} % Steuern` });
  if (unempPenalty !== 0) parts.push({ key: 'unemployed', label: 'Fehlende Arbeit', value: round1(unempPenalty), detail: `${unemployed} ohne Arbeit` });
  parts.push({ key: 'season', label: `Jahreszeit (${mods.season.name})`, value: mods.season.happiness });
  if (WEATHER[weatherId].happiness !== 0) parts.push({ key: 'weather', label: `Wetter (${WEATHER[weatherId].name})`, value: WEATHER[weatherId].happiness });

  const rawHappy = parts.reduce((s, p) => s + p.value, 0);
  const happiness = clamp(rawHappy, 0, 100);
  state.happiness = happiness;
  state.happinessParts = parts;
  state.happinessRaw = rawHappy;

  // Bedürfnisse und Wachstumsbedingungen sichern
  state.needs = {
    waterOK, foodOK, housed, homeless, freeHousing: Math.max(0, der.housingCapacity - pop),
    comfortAvg: avgComfort, employed, unemployed, services: round1(services), taxPenalty,
  };

  // Bevölkerungswachstum
  const growth = growthStatus(state);
  let grew = false;
  if (growth.ok) {
    state.population.growthProgress += dtGM;
    if (state.population.growthProgress >= GROWTH_SECONDS * GM_PER_REAL_SEC) {
      state.population.growthProgress = 0;
      // Freies Bett suchen
      const home = completed.find((b) => (BUILDINGS[b.type].housing ?? 0) > 0 && homeOccupancy(state, b) < BUILDINGS[b.type].housing);
      if (home) {
        const name = nextResidentName(state);
        const pos = pickAccessTile(state, home, state.nextId + 3);
        const r = createResident(state, name, home, { pos });
        r.mode = 'home';
        r.hidden = true;
        state.residents.push(r);
        reconcilePopulation(state);
        grew = true;
        state.stats.maxPop = Math.max(state.stats.maxPop ?? 0, state.residents.length);
        pushFeed(state, {
          title: `${name} ist angekommen!`,
          text: `Die Oase wächst auf ${state.residents.length} Bewohner.`,
          tone: 'success', kind: 'pop', icon: 'people',
        });
      }
    }
  } else {
    state.population.growthProgress = Math.max(0, state.population.growthProgress - dtGM * 0.25);
  }

  // Abwanderung bei schwerer Krise
  const crisis = pop > 0 && ((wf.shortage && state.res.water <= 0.01) || (wf.foodShortage && state.res.food <= 0.01));
  state.population.declineCooldown = Math.max(0, (state.population.declineCooldown ?? 0) - dtGM);
  if (crisis) {
    state.population.crisisMinutes = (state.population.crisisMinutes ?? 0) + dtGM;
    if (state.population.crisisMinutes >= 150 && state.population.declineCooldown <= 0 && state.residents.length > 1) {
      state.population.crisisMinutes = 0;
      state.population.declineCooldown = 240;
      // Bevorzugt einen Arbeitslosen, sonst den zuletzt hinzugezogenen Bewohner
      let idx = state.residents.findIndex((r) => r.jobId == null);
      if (idx < 0) idx = state.residents.length - 1;
      const [gone] = state.residents.splice(idx, 1);
      reconcilePopulation(state);
      pushFeed(state, {
        title: `${gone.name} verlässt die Oase`,
        text: 'Zu wenig Wasser oder Nahrung. Die Stimmung ist auf dem Tiefpunkt.',
        tone: 'warning', kind: 'pop-left', icon: 'people',
      });
    }
  } else {
    state.population.crisisMinutes = Math.max(0, (state.population.crisisMinutes ?? 0) - dtGM * 0.5);
  }

  // Statistik
  const wateredPlants = completed.filter((b) => BUILDINGS[b.type].mode === 'plant' && b.wateredNow && (b.health ?? 0) >= 35).length;
  state.stats.maxWateredPlants = Math.max(state.stats.maxWateredPlants ?? 0, wateredPlants);
  state.stats.maxPop = Math.max(state.stats.maxPop ?? 0, state.residents.length);
  state.stats.maxHappiness = Math.max(state.stats.maxHappiness ?? 0, Math.round(happiness));
  state.stats.maxCoins = Math.max(state.stats.maxCoins ?? 0, state.res.coins);
  state.stats.caravansTraded = state.economy.caravansTraded;
  void dtMin; void grew; void unempPenalty; void employed;
}

// ---------- Sichtbare Bewegung der Bewohner ----------

function findBuildingById(state, id) {
  if (id == null) return null;
  const b = state.buildings.find((x) => x.id === id);
  return b && b.complete ? b : null;
}

function moveTargetFor(state, b, r) {
  return pickAccessTile(state, b, r.id * 7 + r.colorSeed + Math.floor(r.x + r.y));
}

function sendResident(state, r, target, dest, mode) {
  const from = { x: clamp(Math.round(r.x), 0, state.map.w - 1), y: clamp(Math.round(r.y), 0, state.map.h - 1) };
  let path = findPath(state, from, target);
  if (!path || path.length < 1) path = [[from.x, from.y], [target.x, target.y]];
  r.path = path;
  r.idx = 1;
  r.mode = mode;
  r.dest = dest;
  r.hidden = false;
  if (path.length <= 1) {
    r.idx = path.length;
    arriveResident(state, r);
  }
}

function arriveResident(state, r) {
  if (r.mode === 'toWork') {
    r.mode = 'work';
    r.wait = 150 + rand(state) * 120;
  } else if (r.mode === 'toLeisure') {
    r.mode = 'leisure';
    r.wait = 70 + rand(state) * 90;
  } else if (r.mode === 'toWell') {
    r.mode = 'well';
    r.wait = 22 + rand(state) * 16;
  } else if (r.mode === 'toHome') {
    r.mode = 'home';
    r.hidden = true;
    r.wait = 0;
    r.path = [];
    r.idx = 0;
  }
}

function pickLeisureSpot(state, r) {
  const serviceTypes = ['marktplatz', 'gewuerzstand', 'tempel', 'oase_deko', 'schule', 'karawanserei'];
  const specials = state.derived.completed.filter((b) => serviceTypes.includes(b.type));
  if (specials.length && rand(state) < 0.72) {
    const b = specials[Math.floor(rand(state) * specials.length)];
    const tiles = [];
    for (let i = 0; i < 8; i++) {
      const t = pickAccessTile(state, b, r.id * 5 + i + r.colorSeed);
      if (t) tiles.push(t);
    }
    if (tiles.length) return tiles[Math.floor(rand(state) * tiles.length)];
  }
  const near = freeTileNear(state, state.map.cx + (rand(state) - 0.5) * 5, state.map.cy + (rand(state) - 0.5) * 5, 6, true);
  return near ?? { x: state.map.cx, y: state.map.cy };
}

function goToWork(state, r, job) {
  const target = moveTargetFor(state, job, r);
  sendResident(state, r, target, { kind: 'job', id: job.id }, 'toWork');
}

function goLeisure(state, r) {
  const target = pickLeisureSpot(state, r);
  sendResident(state, r, target, { kind: 'leisure' }, 'toLeisure');
}

function goHome(state, r, home) {
  const target = moveTargetFor(state, home, r);
  sendResident(state, r, target, { kind: 'home', id: home.id }, 'toHome');
}

function updateResidents(state, dtGM) {
  const hour = getCalendar(state.time.total).hour;
  const night = hour >= 20 || hour < 6;
  const wells = state.derived.wells;

  for (const r of state.residents) {
    const job = findBuildingById(state, r.jobId);
    const home = findBuildingById(state, r.homeId);

    // Bewegung entlang des Pfades
    if (r.mode && r.mode.startsWith('to')) {
      const arrived = advanceAlongPath(r, RESIDENT_SPEED * dtGM);
      if (arrived) arriveResident(state, r);
    } else {
      r.wait = Math.max(0, (r.wait ?? 0) - dtGM);
    }

    // Ziel ungültig geworden?
    if ((r.mode === 'toWork' || r.mode === 'work') && !job) {
      r.mode = 'idle';
      r.path = [];
      r.idx = 0;
    }
    if ((r.mode === 'toWell' || r.mode === 'well') && wells.length === 0) {
      r.mode = 'idle';
      r.path = [];
      r.idx = 0;
    }
    if (r.mode === 'toHome' && !home) {
      r.mode = 'home';
      r.hidden = true;
      r.path = [];
      r.idx = 0;
    }

    if (night) {
      if (r.mode !== 'home' && r.mode !== 'toHome') {
        if (home) goHome(state, r, home);
        else { r.mode = 'home'; r.hidden = true; r.path = []; r.idx = 0; }
      } else if (r.mode === 'home') {
        r.hidden = true;
      }
      continue;
    }

    // Tag
    if (r.mode === 'home') {
      if (job) goToWork(state, r, job);
      else goLeisure(state, r);
    } else if (r.mode === 'idle') {
      if (job) goToWork(state, r, job);
      else goLeisure(state, r);
    } else if (r.mode === 'work') {
      if (r.wait <= 0) {
        if (wells.length && rand(state) < 0.4) {
          const well = wells[Math.floor(rand(state) * wells.length)];
          const target = moveTargetFor(state, well, r);
          sendResident(state, r, target, { kind: 'well', id: well.id }, 'toWell');
        } else goLeisure(state, r);
      }
    } else if (r.mode === 'leisure') {
      if (r.wait <= 0) {
        if (job) goToWork(state, r, job);
        else goLeisure(state, r);
      }
    } else if (r.mode === 'well') {
      if (r.wait <= 0) {
        if (job) goToWork(state, r, job);
        else goLeisure(state, r);
      }
    } else if (r.mode === 'toHome') {
      // Kommt tagsüber heim (z. B. nach Schichtwechsel) – zu Hause angekommen geht es weiter zur Arbeit
    }
  }
}

// ---------- Raten ----------

function updateRates(state, before, dtGM) {
  const dtMin = dtGM / GM_PER_REAL_MIN;
  if (dtMin <= 1e-12) return;
  const alpha = 0.12;
  for (const r of RESOURCES) {
    const delta = (state.res[r.id] ?? 0) - (before[r.id] ?? 0);
    const inst = delta / dtMin;
    const prev = state.rates[r.id] ?? 0;
    state.rates[r.id] = prev + alpha * (inst - prev);
  }
  state.flow.waterDeltaRate = ((state.res.water ?? 0) - (before.water ?? 0)) / dtMin;
}

// ---------- Hauptsimulation ----------

export function simulate(state, dtGM) {
  if (!(dtGM > 0)) return state;
  if (!state.derived || state.dirty) recomputeDerived(state);
  if (!Array.isArray(state.feed)) state.feed = [];
  const before = {};
  for (const r of RESOURCES) before[r.id] = state.res[r.id] ?? 0;

  advanceClockAndWeather(state, dtGM);
  if (state.dirty && !state.derived) recomputeDerived(state);

  // Baufortschritt
  const completedNow = progressBuildings(state, dtGM);
  if (completedNow.length) {
    recomputeDerived(state);
    reconcilePopulation(state);
    for (const b of completedNow) {
      const def = BUILDINGS[b.type];
      pushFeed(state, {
        title: `${def.name} fertiggestellt`,
        text: def.category === 'wasser' ? 'Wasserwege wachsen. Prüfe die Bewässerung.' : 'Das Gebäude nimmt seinen Betrieb auf.',
        tone: 'success', kind: 'complete', icon: def.mode === 'plant' ? 'sprout' : 'hammer',
      });
    }
  }

  const mods = getModifiers(state);
  state.lastMods = {
    seasonId: mods.season.id, weatherId: mods.weatherId, wellMult: mods.wellMult,
    cropWaterMult: mods.cropWaterMult, harvestMult: mods.season.harvest,
  };

  const wf = computeWaterFlow(state, mods, dtGM);
  updatePlantHealth(state, mods, wf, dtGM);
  runBuildingsProduction(state, mods, wf, dtGM);
  // Wasserverbrauch der Pflanzen kann sich durch Nachwachsen nicht ändern; Fluss steht.
  updatePopulation(state, mods, wf, dtGM);
  updateRates(state, before, dtGM);
  updateCaravan(state, dtGM);
  updateResidents(state, dtGM);
  checkProgress(state);
  return state;
}

// Echte Sekunden × Geschwindigkeit in Spielminuten umsetzen (mit Unterteilung)
export function advance(state, realSeconds, speed) {
  if (!(speed > 0) || !(realSeconds > 0)) return;
  let gm = Math.min(realSeconds, 0.25) * speed * GM_PER_REAL_SEC;
  let guard = 0;
  while (gm > 1e-9 && guard++ < 24) {
    const step = Math.min(1.25, gm);
    simulate(state, step);
    gm -= step;
  }
}
