// Aufträge, Tutorial, Meilensteine und Erfolge prüfen und Belohnungen vergeben

import { RES_NAMES, clamp } from './constants.js';
import { GOALS, ACHIEVEMENTS, MILESTONES, TUTORIAL } from './tech.js';
import { pushFeed } from './feed.js';

function rewardText(state, reward) {
  return Object.entries(reward)
    .map(([k, v]) => `+${v} ${RES_NAMES[k] ?? k}`)
    .join(' · ');
}

export function grantReward(state, reward) {
  for (const [k, v] of Object.entries(reward)) {
    if (k === 'coins' || k === 'knowledge') {
      state.res[k] = (state.res[k] ?? 0) + v;
    } else {
      const cap = k === 'water' ? state.derived.waterCap : state.derived.goodsCap;
      state.res[k] = Math.min(cap, (state.res[k] ?? 0) + v);
    }
  }
  state.stats.maxCoins = Math.max(state.stats.maxCoins ?? 0, state.res.coins);
}

export function updateTutorial(state) {
  const tut = state.tutorial;
  if (!tut || tut.done || tut.skipped) return false;
  let changed = false;
  let guard = 0;
  while (tut.step < TUTORIAL.length && guard++ < 10) {
    const step = TUTORIAL[tut.step];
    let passed = false;
    try { passed = !!step.check(state); } catch { passed = false; }
    if (!passed) break;
    tut.step++;
    changed = true;
  }
  if (tut.step >= TUTORIAL.length && !tut.done) {
    tut.done = true;
    pushFeed(state, {
      title: 'Tutorial abgeschlossen',
      text: 'Du kennst dich aus. Jetzt liegt die Oase ganz in deiner Hand.',
      tone: 'gold', kind: 'tutorial', icon: 'star',
    });
  }
  return changed;
}

export function checkProgress(state) {
  if (!state.goals) state.goals = { index: 0, completed: [] };
  // Aufträge der Reihe nach
  let guard = 0;
  while (state.goals.index < GOALS.length && guard++ < GOALS.length + 1) {
    const goal = GOALS[state.goals.index];
    let chk;
    try { chk = goal.check(state); } catch { break; }
    if (!chk || chk.cur < chk.target) break;
    state.goals.completed.push({ id: goal.id, at: state.time.total });
    state.goals.index++;
    grantReward(state, goal.reward);
    pushFeed(state, {
      title: `Auftrag erfüllt: ${goal.title}`,
      text: `Belohnung: ${rewardText(state, goal.reward)}`,
      tone: 'gold', kind: 'goal', icon: 'scroll',
    });
  }

  // Tutorial
  updateTutorial(state);

  // Meilensteine
  if (!Array.isArray(state.stats.milestonesSeen)) state.stats.milestonesSeen = [];
  for (const m of MILESTONES) {
    if ((state.stats.maxPop ?? 0) >= m.pop && !state.stats.milestonesSeen.includes(m.id)) {
      state.stats.milestonesSeen.push(m.id);
      pushFeed(state, {
        title: `Meilenstein: ${m.title}`,
        text: `${m.desc} (${m.pop} Bewohner)`,
        tone: 'gold', kind: 'achievement', icon: 'people',
      });
    }
  }

  // Erfolge
  if (!Array.isArray(state.achievements)) state.achievements = [];
  for (const a of ACHIEVEMENTS) {
    if (state.achievements.includes(a.id)) continue;
    let ok = false;
    try { ok = !!a.check(state); } catch { ok = false; }
    if (ok) {
      state.achievements.push(a.id);
      pushFeed(state, {
        title: `Erfolg: ${a.title}`,
        text: a.desc,
        tone: 'gold', kind: 'achievement', icon: a.icon,
      });
    }
  }
}

export function goalProgress(state) {
  if (!state.goals || state.goals.index >= GOALS.length) return null;
  const goal = GOALS[state.goals.index];
  let chk;
  try { chk = goal.check(state); } catch { chk = { cur: 0, target: 1, label: '' }; }
  return { goal, ...chk, ratio: clamp(chk.cur / chk.target, 0, 1) };
}

export function nextGoal(state) {
  if (!state.goals) return null;
  const i = state.goals.index + 1;
  return i < GOALS.length ? GOALS[i] : null;
}
