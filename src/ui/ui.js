// Oberfläche: HUD, Baumenü, Infopanel, Tutorial, Auftragsbuch, Modals, Startbildschirm

import {
  RESOURCES, RES_NAMES, WEATHER, SEASONS, GM_PER_REAL_SEC, MINUTES_PER_DAY,
  formatRate, formatAmount, formatInt, formatTime, formatDate, getCalendar, clamp, seasonDaysLeft,
} from '../game/constants.js';
import { BUILDINGS, BUILDING_LIST, CATEGORIES } from '../game/buildings.js';
import {
  TECHS, TECH_BY_ID, TECH_BRANCHES, GOALS, ACHIEVEMENTS, MILESTONES, TUTORIAL,
} from '../game/tech.js';
import {
  buildPreview, previewIrrigationTiles, placeBuilding, demolishBuilding, undoLastBuild,
  canResearch, buyTech, setTaxRate, skipTutorial, markTutorialAction, refundFor, canAfford,
} from '../game/actions.js';
import {
  executeTrade, quoteTrade, maxTradeQty, unitPriceEstimate, tradeModifiers, marketEfficiency,
  weatherForecast, activeWeather, CARAVAN_GOODS, GOODS, hasComplete, caravanInterval,
} from '../game/economy.js';
import { growthStatus, getModifiers } from '../game/sim.js';
import { homeOccupancy } from '../game/state.js';
import { goalProgress, nextGoal } from '../game/progress.js';
import { listSaves, SLOT_LABELS } from '../game/save.js';
import { generateWorld } from '../game/map.js';
import { normalizeSeed, randomSeed } from '../game/rng.js';
import { buildingIconURL } from '../render/sprites.js';
import { buildingAt } from '../game/path.js';
import { icon, resIcon, hasIcon, RES_ICON } from './icons.js';

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function fmtVal(v) {
  const a = Math.abs(v);
  if (a >= 10) return Math.round(v).toString();
  return (Math.round(v * 10) / 10).toLocaleString('de-DE', { maximumFractionDigits: 1 });
}

function fmtSec(sec) {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')} Min.`;
}

function timeAgo(ts) {
  if (!ts) return '';
  const diff = Math.max(0, Date.now() - ts);
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'gerade eben';
  if (min < 60) return `vor ${min} Min.`;
  const h = Math.floor(min / 60);
  if (h < 24) return `vor ${h} Std.`;
  return `vor ${Math.floor(h / 24)} Tagen`;
}

function costChips(cost) {
  return Object.entries(cost ?? {}).map(([k, v]) => `<span class="cost-chip">${resIcon(k)}<span>${v}</span></span>`).join('');
}

function rewardChips(reward, sign = '+') {
  return Object.entries(reward ?? {}).map(([k, v]) => `<span class="reward-chip">${resIcon(k)}<span>${sign}${v} ${RES_NAMES[k] ?? k}</span></span>`).join('');
}

function rateLine(key, rate, sign) {
  return `<span class="flow-${sign > 0 ? 'plus' : 'minus'}">${resIcon(key)}${fmtVal(rate)} ${RES_NAMES[key] ?? key}/Min.</span>`;
}

export class GameUI {
  constructor(app) {
    this.app = app;
    this.state = null;
    this.buildOpen = false;
    this.buildCategory = 'wasser';
    this.buildType = null;
    this.selectedId = null;
    this.overlayWater = false;
    this.modal = null;
    this.modalData = {};
    this.modalInGame = false;
    this.hoverTile = null;
    this.lastPointer = null;
    this.lastPointerType = 'mouse';
    this.preview = null;
    this.previewIrr = null;
    this._previewKey = '';
    this._attemptNote = '';
    this._demolishArm = false;
    this._lastHud = 0;
    this._lastPanelTick = 0;
    this._goalKey = '';
    this._tutKey = '';
    this._infoSig = '';
    this._buildKey = '';
    this._cardEls = new Map();
    this._resEls = {};
    this._tradeQty = { buy: {}, sell: {} };
    this._tradeSig = '';
    this._saveArm = null;
    this._saveArmTimer = 0;
    this._seedTimer = 0;
    this.previewWorld = null;
    this.dom = {};
    this._bind();
    this._buildStaticUI();
  }

  isDrawer() {
    return window.innerWidth <= 1100;
  }

  $(id) {
    return document.getElementById(id);
  }

  // ---------- Initialisierung ----------

  _bind() {
    const ids = [
      'start-screen', 'game-root', 'attract-canvas', 'game-canvas', 'start-sound', 'btn-continue',
      'continue-meta', 'btn-new', 'btn-load-start', 'btn-help-start', 'btn-import-start', 'start-menu',
      'new-game-panel', 'ng-close', 'map-preview', 'map-preview-name', 'seed-input', 'btn-reroll',
      'btn-found', 'hud', 'weather-chip', 'resource-strip', 'btn-sound', 'btn-menu', 'goal-card',
      'tutorial-card', 'build-panel', 'build-close', 'build-cats', 'build-list', 'btn-undo',
      'btn-water-overlay-panel', 'info-panel', 'dock', 'build-hint', 'toasts', 'touch-tip',
      'modal-root', 'modal-card', 'import-file', 'touch-tip',
    ];
    for (const id of ids) this.dom[id.replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = document.getElementById(id);
    const root = this.dom.gameRoot;
    this.dom.modalRoot = this.$('modal-root');
    this.dom.modalCard = this.$('modal-card');
    this.dom.importFile = this.$('import-file');
    this.dom.screen = this.$('start-screen');

    // Startbildschirm
    this.$('btn-continue').addEventListener('click', () => { this.app.audio?.play('click'); this.app.continueGame(); });
    this.$('btn-new').addEventListener('click', () => { this.app.audio?.play('click'); this.openNewGamePanel(); });
    this.$('btn-load-start').addEventListener('click', () => { this.app.audio?.play('click'); this.app.openModal('saves', { mode: 'load' }); });
    this.$('btn-help-start').addEventListener('click', () => { this.app.audio?.play('click'); this.app.openModal('help'); });
    this.$('btn-import-start').addEventListener('click', () => { this.app.audio?.play('click'); this.app.requestImport(); });
    this.$('start-sound').addEventListener('click', () => { this.app.audio?.unlock(); this.app.toggleSound(); });
    this.$('ng-close').addEventListener('click', () => { this.app.audio?.play('click'); this.closeNewGamePanel(); });
    this.$('btn-reroll').addEventListener('click', () => { this.app.audio?.play('click'); this._newSeed(true); });
    this.$('seed-input').addEventListener('input', (e) => {
      e.target.value = e.target.value.replace(/[^0-9]/g, '').slice(0, 6);
      clearTimeout(this._seedTimer);
      this._seedTimer = setTimeout(() => { this._previewSeed(Number(e.target.value)); }, 280);
    });
    this.$('seed-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); this.$('btn-found').click(); } });
    this.$('btn-found').addEventListener('click', () => {
      const seed = normalizeSeed(this.$('seed-input').value);
      this.app.audio?.unlock();
      this.app.audio?.play('place');
      this.app.startNewGame(seed);
    });

    // HUD
    this.$('weather-chip').addEventListener('click', () => { this.app.audio?.play('click'); this.app.openModal('weather'); });
    this.$('btn-sound').addEventListener('click', () => { this.app.audio?.unlock(); this.app.toggleSound(); });
    this.$('btn-menu').addEventListener('click', () => { this.app.audio?.play('click'); this.app.openModal('menu'); });
    this.$$('.speed-btn').forEach((btn) => btn.addEventListener('click', () => {
      this.app.audio?.unlock();
      this.app.setSpeed(Number(btn.dataset.speed));
    }));
    this._buildResourceStrip();
    this.dom.resourceStrip.addEventListener('click', (e) => {
      const chip = e.target.closest('button.res-chip');
      if (!chip) return;
      this.app.audio?.play('click');
      if (chip.dataset.res === 'water') this.app.openModal('water');
      else if (chip.dataset.res === 'population') this.app.openModal('goals', { tab: 'dorf' });
    });

    // Baumenü
    this.$('build-close').addEventListener('click', () => this.closeBuildPanel());
    this.$('btn-undo').addEventListener('click', () => this.doUndo());
    this.$('btn-water-overlay-panel').addEventListener('click', () => this.toggleOverlayWater());
    this.dom.buildCats.addEventListener('click', (e) => {
      const cat = e.target.closest('[data-cat]');
      if (!cat) return;
      this.app.audio?.play('click');
      this.buildCategory = cat.dataset.cat;
      this.renderBuildList(true);
      this._syncBuildCats();
    });
    this.dom.buildList.addEventListener('click', (e) => {
      const card = e.target.closest('.build-card');
      if (!card) return;
      this.onBuildCardClick(card.dataset.build);
    });

    // Zielkarte, Tutorial, Bauhinweis
    this.$('goal-card').addEventListener('click', () => { this.app.audio?.play('click'); this.app.openModal('goals', { tab: 'goals' }); });
    this.dom.tutorialCard.addEventListener('click', (e) => this._onTutorialClick(e));
    this.dom.buildHint.addEventListener('click', (e) => {
      if (e.target.closest('[data-action="cancel-build"]')) this.cancelBuild();
    });

    // Infopanel
    this.dom.infoPanel.addEventListener('click', (e) => this._onInfoClick(e));

    // Dock
    this.dom.dock.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-dock]');
      if (!btn) return;
      this._onDock(btn.dataset.dock);
    });

    // Modal
    this.dom.modalRoot.addEventListener('click', (e) => {
      if (e.target.matches('[data-modal-close]')) { this.app.closeModal(); return; }
      this._onModalClick(e);
    });
    this.dom.modalRoot.addEventListener('input', (e) => this._onModalInput(e));
    this.dom.modalRoot.addEventListener('change', (e) => this._onModalChange(e));

    // Import
    this.dom.importFile.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      try {
        const text = await file.text();
        this.app.importText(text);
      } catch {
        this.toast({ title: 'Import fehlgeschlagen', text: 'Die Datei konnte nicht gelesen werden.', tone: 'danger', icon: 'info' });
      }
    });

    window.addEventListener('resize', () => {
      if (this.state && !this.isDrawer() && this.buildType) this.refreshHoverFromPointer();
    });
  }

  $$(sel) {
    return [...document.querySelectorAll(sel)];
  }

  _buildResourceStrip() {
    const items = RESOURCES.concat([{ id: 'population', name: 'Bevölkerung' }]);
    this.dom.resourceStrip.innerHTML = items.map((r) => {
      const clickable = r.id === 'water' || r.id === 'population';
      const tag = clickable ? 'button' : 'div';
      return `<${tag} class="res-chip res-${r.id}" data-res="${r.id}" ${clickable ? 'type="button" title="Details öffnen"' : ''}>
        <span class="res-ico">${resIcon(r.id)}</span>
        <span class="res-txt"><b><span class="res-val">–</span><small class="res-cap"></small></b><span class="res-name">${r.name}<em class="res-rate"></em></span></span>
      </${tag}>`;
    }).join('');
    for (const r of items) {
      const chip = this.dom.resourceStrip.querySelector(`[data-res="${r.id}"]`);
      this._resEls[r.id] = { chip, val: chip.querySelector('.res-val'), cap: chip.querySelector('.res-cap'), rate: chip.querySelector('.res-rate') };
    }
  }

  _buildStaticUI() {
    const menuBtn = this.$('btn-menu');
    if (menuBtn) menuBtn.innerHTML = icon('menu');
    this.dom.buildCats.innerHTML = CATEGORIES.map((c) => `<button class="cat-btn" type="button" role="tab" data-cat="${c.id}">${icon(c.icon)}<span>${c.name}</span></button>`).join('');
    const dock = [
      { id: 'build', label: 'Bauen', ic: 'build', title: 'Baumenü (B)' },
      { id: 'water', label: 'Wasser', ic: 'drop', title: 'Wasserflüsse & Wasseransicht' },
      { id: 'goals', label: 'Aufträge', ic: 'scroll', title: 'Auftragsbuch & Dorf (G)' },
      { id: 'tech', label: 'Forschung', ic: 'bulb', title: 'Forschung (T)' },
      { id: 'trade', label: 'Handel', ic: 'camel', title: 'Karawanenhandel (H)' },
      { id: 'achievements', label: 'Erfolge', ic: 'medal', title: 'Erfolge & Meilensteine (E)' },
      { id: 'menu', label: 'Menü', ic: 'menu', title: 'Menü (M)' },
    ];
    this.dom.dock.innerHTML = dock.map((d) => `<button class="dock-btn" type="button" data-dock="${d.id}" title="${d.title}">${icon(d.ic)}<span>${d.label}</span><i class="dock-dot hidden"></i></button>`).join('');
  }

  // ---------- Startbildschirm ----------

  showStart() {
    this.state = null;
    this.dom.screen.classList.remove('hidden');
    this.dom.gameRoot.classList.add('hidden');
    this.closeModalInternal();
    this.dom.newGamePanel?.classList.add('hidden');
    this.$('start-menu')?.classList.remove('hidden');
    this.refreshStart();
    this.syncSoundButtons();
  }

  refreshStart() {
    const saves = listSaves();
    const auto = saves.find((s) => s.slot === 'auto' && !s.empty);
    const latest = saves.filter((s) => !s.empty).sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0))[0];
    const best = auto && latest && auto.slot !== latest.slot ? (latest.savedAt > auto.savedAt ? latest : auto) : (latest || auto);
    const cont = this.$('btn-continue');
    const meta = this.$('continue-meta');
    const newBtn = this.$('btn-new');
    if (best) {
      cont.classList.remove('hidden');
      const m = best.meta;
      meta.textContent = `${m.mapName} · ${m.dateLabel} · ${m.population} Bewohner`;
      cont.classList.add('btn-primary');
      cont.classList.remove('btn-secondary');
      newBtn.classList.remove('btn-primary');
      newBtn.classList.add('btn-secondary');
      this._continueSlot = best.slot;
    } else {
      cont.classList.add('hidden');
      meta.textContent = '';
      this._continueSlot = null;
      newBtn.classList.add('btn-primary');
      newBtn.classList.remove('btn-secondary');
    }
    if (!this.dom.newGamePanel.classList.contains('hidden')) this._newSeed(false);
    this.syncSoundButtons();
  }

  openNewGamePanel() {
    this.$('start-menu').classList.add('hidden');
    this.dom.newGamePanel.classList.remove('hidden');
    this._newSeed(false);
  }

  closeNewGamePanel() {
    this.dom.newGamePanel.classList.add('hidden');
    this.$('start-menu').classList.remove('hidden');
  }

  _newSeed(forceDifferent) {
    let seed = randomSeed();
    if (forceDifferent && seed === Number(this.$('seed-input').value)) seed = (seed % 999999) + 1;
    this.$('seed-input').value = String(seed);
    this._previewSeed(seed);
  }

  _previewSeed(seedInput) {
    const v = Number(seedInput);
    if (!Number.isFinite(v) || v < 1 || v > 999999) {
      this.$('map-preview-name').textContent = 'Bitte 1–999999 eingeben';
      return;
    }
    const world = generateWorld(v);
    this.previewWorld = world;
    this.$('map-preview-name').textContent = `${world.name} · Samen ${world.seed}`;
    requestAnimationFrame(() => {
      const c = this.$('map-preview');
      if (c && world && !this.dom.newGamePanel.classList.contains('hidden')) {
        try { window.__drawPreview?.(c, world); } catch { /* ignore */ }
      }
    });
  }

  syncSoundButtons() {
    const on = this.app.settings?.soundOn !== false;
    const html = icon(on ? 'soundOn' : 'soundOff');
    const s1 = this.$('start-sound');
    const s2 = this.$('btn-sound');
    if (s1) { s1.innerHTML = html; s1.setAttribute('aria-label', on ? 'Ton ausschalten' : 'Ton einschalten'); s1.classList.toggle('is-off', !on); }
    if (s2) { s2.innerHTML = html; s2.setAttribute('aria-label', on ? 'Ton ausschalten' : 'Ton einschalten'); s2.classList.toggle('is-off', !on); }
  }

  // ---------- Spiel betreten/verlassen ----------

  enterGame(state) {
    this.state = state;
    this.dom.screen.classList.add('hidden');
    this.dom.gameRoot.classList.remove('hidden');
    this.buildOpen = !this.isDrawer();
    this.buildCategory = 'wasser';
    this.buildType = null;
    this.selectedId = null;
    this.overlayWater = false;
    this._demolishArm = false;
    this._infoSig = '';
    this._buildKey = '';
    this._previewKey = '';
    this.preview = null;
    this.previewIrr = null;
    this.previewWorld = null;
    this.lastPointer = null;
    this.lastPointerType = 'mouse';
    this._attemptNote = '';
    this._saveArm = null;
    this.dom.infoPanel.classList.add('hidden');
    this.closeModalInternal();
    this.dom.toasts.innerHTML = '';
    this.renderBuildList(true);
    this._syncBuildCats();
    this.syncRootClasses();
    this.updateBuildHint();
    this.updateLive(true);
    this.renderInfoPanel(true);
    this.syncSoundButtons();
  }

  leaveGame() {
    this.state = null;
    this.cancelBuild();
    this.closeInfo();
    this.closeModalInternal();
    this.dom.toasts.innerHTML = '';
    this.dom.buildHint.classList.add('hidden');
  }

  syncRootClasses() {
    const root = this.dom.gameRoot;
    root.classList.toggle('build-open', !!this.buildOpen);
    root.classList.toggle('info-open', !!this.selectedId);
    root.classList.toggle('build-mode', !!this.buildType);
    root.classList.toggle('water-overlay', !!this.overlayWater);
  }

  // ---------- HUD ----------

  updateLive(force = false) {
    if (!this.state) return;
    const now = performance.now();
    if (!force && now - this._lastHud < 140) return;
    this._lastHud = now;
    this.updateHudValues();
    this.updateSpeedButtons();
    this.updateGoalCard();
    this.updateTutorial();
    this.updateBuildAffordability();
    this.updateDock();
    this.updateUndoButton();
    if (now - this._lastPanelTick > 420 || force) {
      this._lastPanelTick = now;
      if (this.selectedId) this.renderInfoPanel();
    }
    if (this.modal === 'trade') this.refreshTradeModalIfNeeded();
    if (this.buildType && this.lastPointer && this.lastPointerType === 'mouse' && !this.app.isDragging?.()) {
      this.refreshHoverFromPointer();
    }
  }

  updateHudValues() {
    const s = this.state;
    if (!s || !s.derived) return;
    const der = s.derived;
    for (const r of RESOURCES) {
      const el = this._resEls[r.id];
      if (!el) continue;
      const val = s.res[r.id] ?? 0;
      let cap = null;
      if (r.id === 'water') cap = der.waterCap;
      else if (r.cap === 'goods') cap = der.goodsCap;
      const shown = r.id === 'water' ? Math.floor(val + 1e-6) : formatAmount(val);
      el.val.textContent = shown;
      el.cap.textContent = cap != null ? `/${Math.round(cap)}` : '';
      const rate = s.rates?.[r.id] ?? 0;
      const rt = formatRate(rate);
      el.rate.textContent = rt ? ` ${rt}` : '';
      el.rate.className = `res-rate ${rate > 0.005 ? 'up' : rate < -0.005 ? 'down' : ''}`;
      el.chip.classList.toggle('is-low', (r.id === 'water' || r.id === 'food') && val < Math.max(8, (cap ?? 100) * 0.15));
      el.chip.classList.toggle('is-full', cap != null && r.id === 'water' && val >= cap - 0.05);
      el.chip.title = `${r.name}: ${shown}${cap != null ? ' / ' + Math.round(cap) : ''}${rt ? ` · ${rt} pro Minute` : ''}`;
    }
    const pop = s.residents.length;
    const pe = this._resEls.population;
    if (pe) {
      pe.val.textContent = String(pop);
      pe.cap.textContent = `/${der.housingCapacity}`;
      pe.rate.textContent = pop > der.housingCapacity ? ' kein Dach' : '';
      pe.rate.className = `res-rate ${pop > der.housingCapacity ? 'down' : ''}`;
      pe.chip.classList.toggle('is-low', pop > der.housingCapacity);
      pe.chip.title = `${pop} Bewohner · ${der.jobsTotal} Arbeitsplätze · ${der.housingCapacity} Wohnplätze`;
    }
  }

  updateSpeedButtons() {
    const sp = this.app.speed;
    for (const btn of this.$$('.speed-btn')) {
      const active = Number(btn.dataset.speed) === sp;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      if (btn.dataset.speed === '0') btn.innerHTML = icon(sp > 0 ? 'pause' : 'play');
    }
    this.dom.gameRoot.classList.toggle('is-paused', sp === 0);
  }

  updateWeatherChip() {
    const s = this.state;
    if (!s) return;
    const cal = getCalendar(s.time.total);
    const fc = weatherForecast(s);
    const active = activeWeather(s);
    const chip = this.dom.weatherChip;
    const html = `<span class="wc-ico">${icon(active === 'clear' && fc.planned ? WEATHER[fc.planned].icon : fc.icon)}</span>
      <span class="wc-text"><b>${formatDate(s.time.total)}</b><small>${formatTime(cal.minuteOfDay)} Uhr · ${esc(fc.forecast)}</small></span>`;
    if (chip.dataset.sig !== html) { chip.innerHTML = html; chip.dataset.sig = html; }
    chip.dataset.weather = active;
  }

  updateGoalCard() {
    const s = this.state;
    if (!s) return;
    this.updateWeatherChip();
    const gp = goalProgress(s);
    const total = GOALS.length;
    let html;
    if (!gp) {
      html = `<span class="eyebrow">Auftragsbuch</span><b class="goal-title">Alle Aufträge erfüllt</b><span class="goal-label">Deine Oase ist eine kleine Legende. Baue weiter, träume größer.</span>`;
    } else {
      html = `<span class="eyebrow">Auftrag ${s.goals.index + 1} von ${total} ${icon('scroll')}</span>
        <b class="goal-title">${esc(gp.goal.title)}</b>
        <span class="goal-label">${esc(gp.label)}</span>
        <span class="bar"><i style="width:${Math.round(gp.ratio * 100)}%"></i></span>
        <span class="goal-reward">${rewardChips(gp.goal.reward)}</span>`;
    }
    if (this._goalKey !== html) { this._goalKey = html; this.dom.goalCard.innerHTML = html; }
  }

  tutorialText(step) {
    const s = this.state;
    if (step.id === 'trade') {
      const c = s.caravan;
      if (c && c.phase === 'trading') return { text: step.text, extra: `${c.name} wartet beim Marktplatz.` };
      const remain = Math.max(0, Math.round((s.economy.nextCaravanAt - s.time.total) / GM_PER_REAL_SEC));
      return { text: step.text, extra: `Nächste Karawane in ca. ${fmtSec(remain)} (bei 1×).` };
    }
    return { text: step.text, extra: '' };
  }

  updateTutorial() {
    const s = this.state;
    if (!s) return;
    const tut = s.tutorial;
    const card = this.dom.tutorialCard;
    if (!tut || tut.done || tut.skipped || tut.step >= TUTORIAL.length) {
      if (this._tutKey !== 'hidden') { this._tutKey = 'hidden'; card.classList.add('hidden'); card.innerHTML = ''; }
      return;
    }
    const step = TUTORIAL[tut.step];
    const info = this.tutorialText(step);
    let actionHtml;
    if (!step.action) actionHtml = `<button class="btn btn-mini btn-primary" type="button" data-tut-action="1" data-kind="done">Alles klar</button>`;
    else if (step.action.kind === 'build') actionHtml = `<button class="btn btn-mini btn-primary" type="button" data-tut-action="1" data-kind="build" data-id="${step.action.id}">${esc(step.action.label)}</button>`;
    else actionHtml = `<button class="btn btn-mini btn-primary" type="button" data-tut-action="1" data-kind="modal" data-id="${step.action.id}">${esc(step.action.label)}</button>`;
    const dots = TUTORIAL.map((_, i) => `<i class="${i < tut.step ? 'done' : i === tut.step ? 'now' : ''}"></i>`).join('');
    const key = `${tut.step}|${info.extra}|${step.id}`;
    if (key === this._tutKey) return;
    this._tutKey = key;
    card.classList.remove('hidden');
    card.innerHTML = `<div class="tut-head"><span class="tut-badge">${icon('sparkle')} Schritt ${tut.step + 1} von ${TUTORIAL.length}</span><span class="tut-dots">${dots}</span></div>
      <b class="tut-title">${esc(step.title)}</b>
      <p class="tut-text">${esc(info.text)}</p>
      ${info.extra ? `<p class="tut-extra">${esc(info.extra)}</p>` : ''}
      <div class="tut-actions">${actionHtml}<button class="link-btn tut-skip" type="button" data-tut-skip="1">Überspringen</button></div>`;
  }

  _onTutorialClick(e) {
    const s = this.state;
    if (!s) return;
    if (e.target.closest('[data-tut-skip]')) {
      skipTutorial(s);
      this.updateTutorial();
      this.updateGoalCard();
      return;
    }
    const btn = e.target.closest('[data-tut-action]');
    if (!btn) return;
    this.app.audio?.unlock();
    this.app.audio?.play('click');
    const kind = btn.dataset.kind;
    const id = btn.dataset.id;
    if (kind === 'build') this.startBuild(id);
    else if (kind === 'modal') this.app.openModal(id);
    else if (kind === 'done') { markTutorialAction(s, 'camera'); this.updateTutorial(); }
  }

  updateDock() {
    const s = this.state;
    if (!s) return;
    for (const btn of this.dom.dock.querySelectorAll('.dock-btn')) {
      const id = btn.dataset.dock;
      let active = false;
      let dot = '';
      if (id === 'build') active = this.buildOpen || !!this.buildType;
      if (id === 'water') active = this.overlayWater;
      if (id === 'trade') {
        if (s.caravan?.phase === 'trading') dot = 'alert';
        else if (s.caravan?.phase === 'arriving') dot = 'soft';
      }
      btn.classList.toggle('is-active', active);
      const d = btn.querySelector('.dock-dot');
      if (d) { d.className = `dock-dot ${dot ? dot : 'hidden'}`; }
    }
  }

  updateUndoButton() {
    const s = this.state;
    const n = s?.undoStack?.length ?? 0;
    const btn = this.$('btn-undo');
    btn.disabled = n === 0;
    btn.innerHTML = `${icon('undo')} Rückgängig${n ? ` (${n})` : ''}`;
    this.$('btn-water-overlay-panel').classList.toggle('is-active', this.overlayWater);
  }

  // ---------- Baumenü ----------

  _syncBuildCats() {
    for (const btn of this.dom.buildCats.querySelectorAll('.cat-btn')) {
      const active = btn.dataset.cat === this.buildCategory;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    }
  }

  renderBuildList(force = false) {
    const s = this.state;
    if (!s) return;
    const key = `${s.seed}|${s.mapName}|${this.buildCategory}|${s.techs.join(',')}`;
    if (!force && key === this._buildKey) return;
    this._buildKey = key;
    const list = BUILDING_LIST.filter((b) => b.category === this.buildCategory);
    this.dom.buildList.innerHTML = list.map((def) => {
      const locked = def.unlock && !s.techs.includes(def.unlock);
      return `<button class="build-card${locked ? ' is-locked' : ''}${this.buildType === def.id ? ' is-active' : ''}" data-build="${def.id}" type="button">
        <span class="bc-ico"><img src="${buildingIconURL(def.id)}" alt="" draggable="false"></span>
        <span class="bc-body">
          <span class="bc-top"><b>${esc(def.name)}</b>${locked ? `<span class="bc-lock">${icon('lock')}${esc(TECH_BY_ID[def.unlock]?.name ?? '')}</span>` : ''}</span>
          <span class="bc-effect">${locked ? 'Erst erforschen' : esc(def.effects[0] ?? '')}</span>
          <span class="bc-cost">${costChips(def.cost)}<span class="bc-time">${icon('clock')}${def.buildTimeSec} s</span></span>
        </span>
      </button>`;
    }).join('');
    this._cardEls = new Map([...this.dom.buildList.querySelectorAll('.build-card')].map((el) => [el.dataset.build, el]));
    this.updateBuildAffordability();
  }

  updateBuildAffordability() {
    const s = this.state;
    if (!s) return;
    for (const [id, el] of this._cardEls) {
      const def = BUILDINGS[id];
      const locked = def.unlock && !s.techs.includes(def.unlock);
      const afford = canAfford(s, def.cost);
      el.classList.toggle('is-poor', !locked && !afford.ok);
      el.classList.toggle('is-locked', !!locked);
      el.classList.toggle('is-active', this.buildType === id);
    }
  }

  onBuildCardClick(id) {
    const s = this.state;
    const def = BUILDINGS[id];
    if (!def) return;
    this.app.audio?.unlock();
    if (def.unlock && !s.techs.includes(def.unlock)) {
      this.app.audio?.play('error');
      this.toast({ title: 'Noch gesperrt', text: `Erst Technologie »${TECH_BY_ID[def.unlock]?.name}« erforschen.`, tone: 'info', icon: 'lock' });
      this.app.openModal('tech');
      return;
    }
    if (this.buildType === id) { this.cancelBuild(); return; }
    this.startBuild(id);
  }

  startBuild(type) {
    const s = this.state;
    const def = BUILDINGS[type];
    if (!s || !def) return;
    if (def.unlock && !s.techs.includes(def.unlock)) {
      this.toast({ title: 'Noch gesperrt', text: `Erst Technologie »${TECH_BY_ID[def.unlock]?.name}« erforschen.`, tone: 'info', icon: 'lock' });
      return;
    }
    this.buildType = type;
    this.buildCategory = def.category;
    this.buildOpen = true;
    this._attemptNote = '';
    this.closeInfo();
    if (this.isDrawer()) this.buildOpen = false;
    this._syncBuildCats();
    this.renderBuildList();
    this.syncRootClasses();
    this.app.audio?.play('select');
    if (this.lastPointer && this.lastPointerType === 'mouse') this.refreshHoverFromPointer();
    else { this.preview = null; this.previewIrr = null; this._previewKey = ''; }
    this.updateBuildHint(true);
    this.updateDock();
    this.updateBuildAffordability();
  }

  cancelBuild() {
    if (!this.buildType) return;
    this.buildType = null;
    this.preview = null;
    this.previewIrr = null;
    this._previewKey = '';
    this._attemptNote = '';
    this.updateBuildHint();
    this.syncRootClasses();
    this.updateBuildAffordability();
    this.updateDock();
  }

  toggleBuildPanel() {
    this.buildOpen = !this.buildOpen;
    if (this.buildOpen) {
      if (this.isDrawer()) this.closeInfo();
      this.renderBuildList();
      this._syncBuildCats();
      this.app.audio?.play('click');
    } else {
      this.app.audio?.play('click');
    }
    this.syncRootClasses();
    this.updateDock();
  }

  closeBuildPanel() {
    this.app.audio?.play('click');
    this.buildOpen = false;
    this.syncRootClasses();
    this.updateDock();
  }

  toggleOverlayWater() {
    this.overlayWater = !this.overlayWater;
    this.app.audio?.play('click');
    this.syncRootClasses();
    this.updateDock();
    this.updateUndoButton();
  }

  doUndo() {
    const s = this.state;
    if (!s) return;
    const res = undoLastBuild(s);
    if (!res.ok) {
      this.app.audio?.play('error');
      this.toast({ title: 'Nichts rückgängig zu machen', text: 'Es gibt keinen Bau, der sich zurücknehmen lässt.', tone: 'info', icon: 'undo' });
      return;
    }
    this.app.audio?.play('place');
    if (this.selectedId && !s.buildings.some((b) => b.id === this.selectedId)) this.closeInfo();
    this._previewKey = '';
    this.markBuildDirty();
    const applied = Object.entries(res.refund ?? {}).filter(([, v]) => v > 0).map(([k, v]) => `+${v} ${RES_NAMES[k] ?? k}`).join(' · ');
    this.toast({ title: 'Bau rückgängig gemacht', text: applied ? `Zurückerstattet: ${applied}` : 'Das Feld ist wieder frei.', tone: 'info', icon: 'undo' });
    this.updateLive(true);
    if (this.buildType && this.lastPointer) this.refreshHoverFromPointer();
    this.app.autosave?.('soon');
  }

  markBuildDirty() {
    this._buildKey = '';
    this._infoSig = '';
  }

  // ---------- Bauvorschau & Platzieren ----------

  clearPreview() {
    this.preview = null;
    this.previewIrr = null;
    this._previewKey = '';
    this.updateBuildHint();
  }

  setPreviewFor(tile) {
    const s = this.state;
    if (!s || !this.buildType || !tile || !tile.inside) {
      this.preview = null;
      this.previewIrr = null;
      this._previewKey = '';
      this.updateBuildHint();
      return;
    }
    const p = buildPreview(s, this.buildType, tile);
    this.preview = p;
    const key = `${this.buildType}:${p.ox}:${p.oy}:${s.buildings.length}:${s.derived.activeCanalIds.length}:${s.techs.join(',')}`;
    if (key !== this._previewKey) {
      this._previewKey = key;
      this.previewIrr = previewIrrigationTiles(s, this.buildType, p.ox, p.oy);
    }
    this.updateBuildHint();
  }

  refreshHoverFromPointer() {
    if (!this.state || !this.buildType || !this.lastPointer || this.lastPointerType !== 'mouse') return;
    const tile = this.app.renderer?.clientToTile(this.lastPointer.x, this.lastPointer.y);
    if (!tile) return;
    this.setPreviewFor(tile);
  }

  handleHover(clientX, clientY) {
    this.lastPointer = { x: clientX, y: clientY };
    this.lastPointerType = 'mouse';
    if (this.buildType) this.refreshHoverFromPointer();
  }

  updateBuildHint(force = false) {
    const s = this.state;
    const hint = this.dom.buildHint;
    if (!s || !this.buildType) {
      hint.classList.add('hidden');
      hint.innerHTML = '';
      return;
    }
    const def = BUILDINGS[this.buildType];
    let tone = 'info';
    let text;
    if (this._attemptNote) { tone = 'error'; text = this._attemptNote; }
    else if (this.preview) {
      if (this.preview.ok) {
        tone = this.preview.connected === false ? 'warn' : 'ok';
        text = this.preview.note || `${def.name} setzen · ${costChips(def.cost)}`;
      } else {
        tone = 'error';
        text = this.preview.reason;
      }
    } else {
      text = `${def.name}: ${def.effects[0] ?? ''} — ${this.isDrawer() ? 'Tippe auf ein freies Feld.' : 'Klicke auf ein freies Feld.'}`;
    }
    const html = `<span class="bh-dot"></span><span class="bh-text">${text}</span><button class="bh-cancel" type="button" data-action="cancel-build">${icon('close')} Abbrechen</button>`;
    if (hint.dataset.sig === html + tone) return;
    hint.dataset.sig = html + tone;
    hint.className = `build-hint tone-${tone}`;
    hint.innerHTML = html;
  }

  handleTap(clientX, clientY, opts = {}) {
    const s = this.state;
    if (!s) return;
    const renderer = this.app.renderer;
    this.lastPointer = { x: clientX, y: clientY };
    this.lastPointerType = opts.touch ? 'touch' : 'mouse';
    const tile = renderer.clientToTile(clientX, clientY);
    if (this.buildType) {
      if (!tile.inside) {
        this._attemptNote = 'Dieses Feld liegt außerhalb der Karte.';
        this.updateBuildHint(true);
        this.app.audio?.play('error');
        return;
      }
      this.setPreviewFor(tile);
      if (!this.preview) return;
      this._attemptNote = '';
      const res = placeBuilding(s, this.buildType, this.preview.ox, this.preview.oy);
      if (res.ok) {
        this.app.audio?.play('place');
        this.markBuildDirty();
        this._previewKey = '';
        this.app.autosave?.('soon');
        if (this.isDrawer() || this.lastPointerType === 'touch') {
          this.cancelBuild();
        } else {
          this.refreshHoverFromPointer();
        }
        this.updateLive(true);
        if (this.selectedId) this.renderInfoPanel(true);
      } else {
        this.app.audio?.play('error');
        this._attemptNote = res.error;
        this.updateBuildHint(true);
        hintShake(this.dom.buildHint);
      }
      return;
    }
    // Karawane antippen
    const c = s.caravan;
    if (c && c.phase !== 'leaving') {
      const wx = (c.x - c.y) * 36;
      const wy = (c.x + c.y) * 18;
      const pos = renderer.worldToClient(wx, wy);
      if (Math.hypot(clientX - pos.x, clientY - pos.y) < 48) {
        this.app.audio?.play('click');
        this.app.openModal('trade');
        return;
      }
    }
    if (tile.inside) {
      const b = buildingAt(s, tile.x, tile.y);
      if (b) { this.selectBuilding(b.id); return; }
    }
    this.closeInfo();
  }

  // ---------- Infopanel ----------

  selectBuilding(id) {
    const s = this.state;
    if (!s) return;
    this.cancelBuild();
    this.app.audio?.play('select');
    this.selectedId = id;
    this._infoSig = '';
    this._demolishArm = false;
    if (this.isDrawer()) this.buildOpen = false;
    this.syncRootClasses();
    this.renderInfoPanel(true);
    this.updateDock();
  }

  closeInfo() {
    this.selectedId = null;
    this._infoSig = '';
    this._demolishArm = false;
    this.dom.infoPanel.classList.add('hidden');
    this.dom.infoPanel.innerHTML = '';
    this.syncRootClasses();
    this.updateDock();
  }

  renderInfoPanel(force = false) {
    const s = this.state;
    if (!s || !this.selectedId) return;
    const b = s.buildings.find((x) => x.id === this.selectedId);
    if (!b) { this.closeInfo(); return; }
    const def = BUILDINGS[b.type];
    const rt = b.runtime ?? { out: {}, inUsed: {} };
    const status = rt.status || (b.complete ? 'Bereit' : 'Baustelle');
    const tone = rt.tone || 'info';
    const pct = b.complete ? 100 : Math.round((b.built ?? 0) * 100);
    let extra = '';
    const flows = [];
    if (!b.complete) {
      extra += `<div class="ip-block"><div class="bar-row"><span>Baufortschritt</span><b>${pct} %</b></div><div class="bar bar-build"><i style="width:${pct}%"></i></div><p class="muted">Noch etwa ${Math.max(0, Math.ceil((1 - (b.built ?? 0)) * def.buildTimeSec))} s (bei 1×).</p></div>`;
    } else {
      if (def.mode === 'plant') {
        const h = Math.round(b.health ?? 100);
        const cls = h < 35 ? 'danger' : h < 80 ? 'warn' : 'good';
        extra += `<div class="ip-block"><div class="bar-row"><span>Pflanzengesundheit</span><b>${h} %</b></div><div class="bar bar-${cls}"><i style="width:${h}%"></i></div><p class="muted">${b.wateredNow ? (def.mode === 'plant' && (b.health ?? 100) >= 99 ? 'Gut bewässert und gesund.' : 'Bewässert – die Pflanze erholt sich.') : 'Kein Wasser in Reichweite. Die Pflanze dürstet und welkt bald.'}</p></div>`;
      }
      if (def.housing) extra += `<p class="ip-line">${icon('people')} Belegt: <b>${homeOccupancy(s, b)}</b> von ${def.housing} Plätzen</p>`;
      if ((def.jobs ?? 0) > 0) {
        const names = s.residents.filter((r) => r.jobId === b.id).map((r) => r.name);
        extra += `<p class="ip-line">${icon('user')} Personal: <b>${b.staff ?? 0}</b> von ${def.jobs}${names.length ? ` · ${esc(names.join(', '))}` : ' · niemand eingeteilt'}</p>`;
      }
      const out = rt.out ?? {};
      const inU = rt.inUsed ?? {};
      for (const [k, v] of Object.entries(out)) if (v > 0.0001) flows.push(rateLine(k, v, 1));
      for (const [k, v] of Object.entries(inU)) if (v > 0.0001) flows.push(rateLine(k, v, -1));
      if (flows.length) extra += `<div class="ip-flows">${flows.join('')}</div>`;
      if (def.mode === 'plant') extra += `<p class="muted ip-waternote">Wasserbedarf: ${fmtVal(b.waterDemandRate ?? 0)} Wasser/Min. ${b.wateredNow ? '· gedeckt' : '· ungedeckt'}</p>`;
      if (b.type === 'wassergraben') extra += `<p class="muted ip-waternote">${b.runtime?.activeCanal ? `Angeschlossen · Wasser reicht ${b.runtime?.canalDist ?? '?'} Feld(er) weit in den Graben.` : 'Nicht an einen Brunnen angeschlossen. Baue den Graben direkt neben einen Brunnen.'}</p>`;
    }
    const effectList = (def.effects ?? []).map((e) => `<li>${esc(e)}</li>`).join('');
    const refund = refundFor(def);
    const refundTxt = Object.entries(refund).map(([k, v]) => `${v} ${RES_NAMES[k] ?? k}`).join(' · ') || 'keine Rohstoffe';
    const demolish = this._demolishArm
      ? `<div class="ip-confirm"><span>Wirklich abreißen? Rückerstattung: ${esc(refundTxt)}.</span><div class="ip-confirm-btns"><button class="btn btn-small btn-danger" type="button" data-action="demolish-confirm">Ja, abreißen</button><button class="btn btn-small btn-paper" type="button" data-action="demolish-cancel">Behalten</button></div></div>`
      : `<button class="btn btn-small btn-danger-ghost" type="button" data-action="demolish">${icon('trash')} Abreißen</button>`;
    const sig = [b.id, status, tone, pct, b.staff, Math.round(b.health ?? 0), b.wateredNow ? 1 : 0, flows.join('|'), this._demolishArm ? 1 : 0, def.housing ? homeOccupancy(s, b) : 0, b.type === 'wassergraben' ? b.runtime?.activeCanal : ''].join('~');
    if (!force && sig === this._infoSig) return;
    this._infoSig = sig;
    const cat = CATEGORIES.find((c) => c.id === def.category)?.name ?? '';
    this.dom.infoPanel.innerHTML = `
      <div class="panel-head info-head">
        <div class="info-title"><span class="info-ico"><img src="${buildingIconURL(b.type)}" alt="" draggable="false"></span>
          <div><p class="eyebrow">${esc(cat)}</p><h2>${esc(def.name)}</h2></div>
        </div>
        <button class="icon-btn panel-close" type="button" data-action="close-info" aria-label="Infopanel schließen">${icon('close')}</button>
      </div>
      <div class="info-scroll">
        <div class="status-pill tone-${tone}"><i></i>${esc(status)}</div>
        <p class="info-desc">${esc(def.desc)}</p>
        ${extra}
        ${effectList ? `<div class="ip-block"><h3 class="mini-head">Wirkung</h3><ul class="effect-list">${effectList}</ul></div>` : ''}
        <div class="ip-actions">${demolish}</div>
      </div>`;
    this.dom.infoPanel.classList.remove('hidden');
    this.dom.gameRoot.classList.add('info-open');
  }

  _onInfoClick(e) {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const s = this.state;
    const action = btn.dataset.action;
    if (action === 'close-info') { this.app.audio?.play('click'); this.closeInfo(); return; }
    if (action === 'demolish') {
      this._demolishArm = true;
      this.app.audio?.play('click');
      this.renderInfoPanel(true);
      return;
    }
    if (action === 'demolish-cancel') {
      this._demolishArm = false;
      this.app.audio?.play('click');
      this.renderInfoPanel(true);
      return;
    }
    if (action === 'demolish-confirm') {
      const id = this.selectedId;
      const res = demolishBuilding(s, id);
      this._demolishArm = false;
      if (res.ok) {
        this.app.audio?.play('demolish');
        this.markBuildDirty();
        this.closeInfo();
        this._previewKey = '';
        this.updateLive(true);
        if (this.buildType) this.clearPreview();
        this.app.autosave?.('soon');
      } else {
        this.app.audio?.play('error');
        this.toast({ title: 'Abreißen fehlgeschlagen', text: res.error, tone: 'warning', icon: 'info' });
      }
    }
  }

  // ---------- Dock ----------

  _onDock(id) {
    this.app.audio?.unlock();
    this.app.audio?.play('click');
    if (id === 'build') this.toggleBuildPanel();
    else if (id === 'water') this.app.openModal('water');
    else if (id === 'goals') this.app.openModal('goals', { tab: 'goals' });
    else if (id === 'tech') this.app.openModal('tech');
    else if (id === 'trade') this.app.openModal('trade');
    else if (id === 'achievements') this.app.openModal('achievements');
    else if (id === 'menu') this.app.openModal('menu');
  }

  // ---------- Toasts ----------

  toast(entry) {
    const host = this.dom.toasts;
    if (!host) return;
    const el = document.createElement('div');
    el.className = `toast tone-${entry.tone ?? 'info'}`;
    const ic = entry.icon && hasIcon(entry.icon) ? entry.icon : (entry.tone === 'danger' || entry.tone === 'warning' ? 'info' : 'sparkle');
    el.innerHTML = `<span class="toast-ico">${icon(ic)}</span><span class="toast-body"><b>${esc(entry.title ?? '')}</b>${entry.text ? `<span>${esc(entry.text)}</span>` : ''}</span><button class="toast-x" type="button" aria-label="Schließen">${icon('close')}</button>`;
    el.querySelector('.toast-x').addEventListener('click', () => remove());
    const remove = () => {
      if (!el.isConnected) return;
      el.classList.add('is-leaving');
      setTimeout(() => el.remove(), 220);
    };
    host.appendChild(el);
    while (host.children.length > 4) host.firstElementChild.remove();
    const ttl = entry.tone === 'gold' ? 6500 : entry.kind === 'weather-start' || entry.kind === 'day' || entry.kind === 'season' ? 4200 : 4800;
    setTimeout(remove, ttl);
  }

  // ---------- Modalsteuerung ----------

  setModal(name, data = {}, inGame = true) {
    this.modal = name;
    this.modalData = data || {};
    this.modalInGame = inGame;
    this._saveArm = null;
    this._tradeSig = '';
    if (name === 'trade') this._tradeQty = { buy: {}, sell: {} };
    this.renderModal();
    this.dom.modalRoot.classList.remove('hidden');
    document.body.classList.add('modal-open');
  }

  closeModalInternal() {
    this.modal = null;
    this.modalData = {};
    this._saveArm = null;
    this.dom.modalRoot.classList.add('hidden');
    this.dom.modalCard.innerHTML = '';
    this.dom.modalCard.className = 'modal-card';
    document.body.classList.remove('modal-open');
  }

  renderModal() {
    if (!this.modal) return;
    const builders = {
      goals: () => this.modalGoals(), tech: () => this.modalTech(), trade: () => this.modalTrade(),
      achievements: () => this.modalAchievements(), weather: () => this.modalWeather(), water: () => this.modalWater(),
      saves: () => this.modalSaves(), menu: () => this.modalMenu(), help: () => this.modalHelp(), confirm: () => this.modalConfirm(),
    };
    const fn = builders[this.modal];
    if (!fn) { this.app.closeModal(); return; }
    const html = fn();
    this.dom.modalCard.className = `modal-card modal-${this.modal}`;
    this.dom.modalCard.innerHTML = html;
    // Fokus auf den Dialog setzen (Barrierefreiheit)
    if (!this.dom.modalRoot.contains(document.activeElement) || document.activeElement === document.body) {
      const first = this.dom.modalCard.querySelector('button:not([disabled]), input, [tabindex]');
      if (first) first.focus({ preventScroll: true });
    }
  }

  modalHead(eyebrow, title, extra = '') {
    return `<div class="modal-head"><div><p class="eyebrow">${esc(eyebrow)}</p><h2>${title}</h2></div>
      <div class="modal-head-actions">${extra}<button class="icon-btn" type="button" data-action="close-modal" aria-label="Schließen">${icon('close')}</button></div></div>`;
  }

  // ---------- Modal: Aufträge & Dorf ----------

  modalGoals() {
    const s = this.state;
    const tab = this.modalData.tab === 'dorf' ? 'dorf' : 'goals';
    const tabs = `<div class="modal-tabs">
      <button class="modal-tab${tab === 'goals' ? ' is-active' : ''}" type="button" data-action="switch-goal-tab" data-tab="goals">${icon('scroll')} Aufträge</button>
      <button class="modal-tab${tab === 'dorf' ? ' is-active' : ''}" type="button" data-action="switch-goal-tab" data-tab="dorf">${icon('people')} Dorf &amp; Steuern</button>
    </div>`;
    return this.modalHead('Oasenverwaltung', tab === 'goals' ? 'Auftragsbuch' : 'Dorf & Steuern') + tabs +
      (tab === 'goals' ? this._goalsTabHtml(s) : this._dorfTabHtml(s));
  }

  _goalsTabHtml(s) {
    const gp = goalProgress(s);
    let html = '';
    if (gp) {
      html += `<div class="goal-hero">
        <div class="goal-hero-top"><span class="goal-num">Auftrag ${s.goals.index + 1} von ${GOALS.length}</span><span class="goal-badge">${icon('target')} Aktiv</span></div>
        <h3>${esc(gp.goal.title)}</h3>
        <p>${esc(gp.goal.desc)}</p>
        <div class="bar-row"><span>${esc(gp.label)}</span><b>${Math.round(gp.ratio * 100)} %</b></div>
        <div class="bar bar-good"><i style="width:${Math.round(gp.ratio * 100)}%"></i></div>
        <div class="reward-row"><span class="reward-label">Belohnung</span>${rewardChips(gp.goal.reward)}</div>
      </div>`;
    } else {
      html += `<div class="goal-hero done"><h3>Alle Aufträge erfüllt!</h3><p>Du hast aus einer Handvoll Sand eine blühende Oase gemacht. Jetzt darfst du frei weiterbauen – die Wüste ist geduldig.</p></div>`;
    }
    const completed = s.goals.completed ?? [];
    if (completed.length) {
      html += `<h3 class="section-title">Erledigt (${completed.length})</h3><ul class="simple-list done-list">` + completed.map((c) => {
        const g = GOALS.find((x) => x.id === c.id);
        return g ? `<li>${icon('check')}<span><b>${esc(g.title)}</b>${rewardChips(g.reward)}</span></li>` : '';
      }).join('') + '</ul>';
    }
    const upcoming = GOALS.slice(s.goals.index + 1);
    if (upcoming.length) {
      html += `<h3 class="section-title">Als Nächstes</h3><ol class="simple-list upcoming-list">` + upcoming.map((g) => `<li><span class="up-num">${icon('lock')}</span><span><b>${esc(g.title)}</b><small>${esc(g.desc)}</small><span class="up-reward">${rewardChips(g.reward)}</span></span></li>`).join('') + '</ol>';
    }
    return `<div class="modal-body">${html}</div>`;
  }

  _dorfTabHtml(s) {
    const g = growthStatus(s);
    const rate = s.economy.taxRate ?? 10;
    const marketEff = marketEfficiency(s);
    const income = s.residents.length * 0.7 * (rate / 100) * (1 + 0.1 * marketEff);
    const penalty = rate > 10 ? -(rate - 10) * 0.6 : 0;
    const parts = s.happinessParts ?? [];
    const maxAbs = Math.max(10, ...parts.map((p) => Math.abs(p.value)));
    const happy = Math.round(s.happiness ?? 0);
    const partsHtml = parts.map((p) => {
      const w = Math.min(100, (Math.abs(p.value) / maxAbs) * 100);
      return `<div class="mood-row"><div class="mood-label"><b>${esc(p.label)}</b>${p.detail ? `<small>${esc(p.detail)}</small>` : ''}</div><span class="mood-val ${p.value >= 0 ? 'pos' : 'neg'}">${p.value > 0 ? '+' : ''}${fmtVal(p.value)}</span><div class="mood-bar"><i class="${p.value >= 0 ? 'pos' : 'neg'}" style="width:${w}%"></i></div></div>`;
    }).join('');
    const condHtml = g.conditions.map((c) => `<li class="${c.ok ? 'ok' : 'miss'}">${icon(c.ok ? 'check' : 'close')}<span><b>${esc(c.label)}</b>${c.ok ? '' : `<small>${esc(c.hint)}</small>`}</span></li>`).join('');
    const ms = MILESTONES.map((m) => {
      const reached = (s.stats.maxPop ?? 0) >= m.pop;
      return `<div class="ms-chip${reached ? ' reached' : ''}">${icon(reached ? 'medal' : 'lock')}<b>${esc(m.title)}</b><small>${m.pop} Bewohner</small></div>`;
    }).join('');
    return `<div class="modal-body dorf-grid">
      <section class="card-box tax-box">
        <h3>${icon('coin')} Steuern</h3>
        <p class="muted">Steuern bringen regelmäßig Münzen. Über 10 % sinkt die Zufriedenheit spürbar.</p>
        <div class="tax-value"><b>${rate} %</b><span id="tax-income">${income >= 0 ? '+' : ''}${fmtVal(income)} Münzen/Min.</span></div>
        <input id="tax-range" class="range" type="range" min="0" max="25" step="1" value="${rate}" aria-label="Steuersatz">
        <div class="tax-presets">
          ${[0, 5, 10, 15, 20, 25].map((v) => `<button type="button" class="chip-btn${v === rate ? ' is-active' : ''}" data-action="tax-preset" data-rate="${v}">${v} %</button>`).join('')}
        </div>
        <p class="muted" id="tax-mood">${penalty === 0 ? 'Das freut die Bewohner.' : `Zufriedenheit ${fmtVal(penalty)} durch Steuerlast.`}</p>
      </section>
      <section class="card-box">
        <h3>${icon('sparkle')} Zufriedenheit <span class="happy-badge h-${happy >= 70 ? 'good' : happy >= 45 ? 'mid' : 'low'}">${happy} / 100</span></h3>
        <div class="mood-list">${partsHtml || '<p class="muted">Noch keine Daten – die Simulation startet gleich.</p>'}</div>
      </section>
      <section class="card-box">
        <h3>${icon('people')} Bevölkerungsentwicklung</h3>
        <p class="muted">${s.residents.length} Bewohner · ${s.derived.housingCapacity} Wohnplätze · ${s.derived.jobsTotal} Arbeitsplätze</p>
        <ul class="cond-list">${condHtml}</ul>
        <div class="bar-row"><span>${g.ok ? 'Nächster Bewohner kommt in…' : 'Wachstum pausiert, bis alles stimmt.'}</span><b>${g.ok ? fmtSec(g.progressSeconds) : '0 %'}</b></div>
        <div class="bar bar-good"><i style="width:${Math.round(g.progress * 100)}%"></i></div>
        <p class="muted">Bei akutem Mangel an Wasser oder Nahrung verlassen Bewohner nach einiger Zeit die Oase.</p>
      </section>
      <section class="card-box wide">
        <h3>${icon('medal')} Meilensteine</h3>
        <div class="ms-row">${ms}</div>
      </section>
    </div>`;
  }

  // ---------- Modal: Forschung ----------

  modalTech() {
    const s = this.state;
    const wallet = `<span class="wallet-chip">${resIcon('knowledge')}${formatAmount(s.res.knowledge)} Wissen</span><span class="wallet-chip">${resIcon('coins')}${formatAmount(s.res.coins)} Münzen</span>`;
    const card = (tech) => {
      const chk = canResearch(s, tech);
      const cls = chk.state === 'done' ? 'is-done' : chk.state === 'available' ? 'is-available' : chk.state === 'poor' ? 'is-poor' : 'is-locked';
      const unlocks = (tech.unlocks ?? []).map((u) => BUILDINGS[u]?.name).filter(Boolean);
      const reqs = (tech.requires ?? []).map((r) => TECH_BY_ID[r]?.name ?? r);
      let btn;
      if (chk.state === 'done') btn = `<span class="tech-done-stamp">${icon('check')} Erforscht</span>`;
      else if (chk.state === 'available') btn = `<button class="btn btn-small btn-primary" type="button" data-action="research" data-tech="${tech.id}">Erforschen</button>`;
      else btn = `<button class="btn btn-small btn-paper" type="button" disabled>${chk.state === 'locked' ? 'Gesperrt' : 'Zu wenig Mittel'}</button>`;
      return `<article class="tech-card ${cls}">
        <div class="tech-top"><span class="tech-ico">${icon(tech.icon)}</span><div><h4>${esc(tech.name)}</h4>${reqs.length ? `<small class="tech-req">${icon('lock')} Benötigt: ${esc(reqs.join(', '))}</small>` : '<small class="tech-req free">Basis-Technologie</small>'}</div></div>
        <p class="tech-desc">${esc(tech.desc)}</p>
        <ul class="tech-effects">${tech.effects.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>
        ${unlocks.length ? `<div class="tech-unlock">${icon('build')} Schaltet frei: <b>${esc(unlocks.join(', '))}</b></div>` : ''}
        <div class="tech-foot"><span class="tech-cost">${costChips(tech.cost)}</span>${btn}</div>
        ${chk.state === 'poor' || chk.state === 'locked' ? `<small class="tech-why">${esc(chk.reason)}</small>` : ''}
      </article>`;
    };
    const branches = TECH_BRANCHES.map((b) => `<div class="tech-branch"><div class="tech-branch-head">${esc(b.title)}</div>${b.ids.map((id) => card(TECH_BY_ID[id])).join('')}</div>`).join('');
    return this.modalHead('Wissen der Oase', 'Forschung', wallet) +
      `<div class="modal-body"><p class="modal-lede">Wissen wächst mit jedem Bewohner und besonders in der Schule. Forsche Technologien, um neue Gebäude und bessere Erträge freizuschalten.</p><div class="tech-grid">${branches}</div></div>`;
  }

  // ---------- Modal: Handel ----------

  _marketTableHtml(s) {
    return `<div class="market-grid">` + CARAVAN_GOODS.map((g) => {
      const f = s.market?.factors?.[g] ?? 1;
      const tr = s.market?.trend?.[g] ?? 'flat';
      const arrow = tr === 'up' ? '▲' : tr === 'down' ? '▼' : '•';
      return `<div class="market-row"><span class="mk-name">${resIcon(g)}${GOODS[g].name}</span><span class="mk-bar"><i style="width:${Math.round(clamp((f - 0.7) / 0.65, 0, 1) * 100)}%"></i></span><b class="mk-factor">×${f.toFixed(2)}</b><span class="mk-trend tr-${tr}">${arrow}</span></div>`;
    }).join('') + '</div>';
  }

  _emptyTradeHtml(s, title, text) {
    const remainGM = Math.max(0, (s.economy.nextCaravanAt ?? s.time.total) - s.time.total);
    const seconds = remainGM / GM_PER_REAL_SEC;
    return `<div class="modal-body">
      <div class="trade-wait card-box"><span class="trade-wait-ico">${icon('camel')}</span><div><h3>${esc(title)}</h3><p>${esc(text)}</p>
        <p class="trade-eta">Nächste Karawane: <b>${formatTime((s.economy.nextCaravanAt ?? s.time.total) % MINUTES_PER_DAY)} Uhr</b> · noch ca. <b>${fmtSec(seconds)}</b> (bei 1×)</p></div></div>
      <div class="card-box"><h3>${icon('coin')} Tageskurse</h3><p class="muted">Die Marktpreise schwanken täglich. Ein großes Lager drückt den Verkaufspreis, knappe Vorräte verteuern den Einkauf.</p>${this._marketTableHtml(s)}</div>
      <p class="muted center">Karawanen bringen Holz und eine weitere Ware mit und suchen Handwerksgüter, Nahrung und Gewürze. Der Handel lohnt sich besonders mit Tonwaren, Stoff und Gewürzen.</p>
    </div>`;
  }

  _tradeRow(s, side, good) {
    const c = s.caravan;
    const cfg = GOODS[good];
    const entry = side === 'buy' ? c.offers[good] : c.demands[good];
    const avail = side === 'buy' ? entry.qty - entry.traded : entry.max - entry.traded;
    const maxQ = maxTradeQty(s, side, good);
    const stored = this._tradeQty[side][good] ?? 1;
    const qty = clamp(stored, 1, Math.max(1, maxQ));
    const q = quoteTrade(s, side, good, qty);
    const unit = unitPriceEstimate(s, side, good);
    const cap = s.derived.goodsCap;
    const stock = s.res[good] ?? 0;
    const info = side === 'buy'
      ? `Lager: ${fmtVal(stock)}/${Math.round(cap)} · Karawane hat noch ${avail}`
      : `Lager: ${fmtVal(stock)} · Karawane nimmt noch ${avail}`;
    const pref = side === 'buy' ? `Angebotsfaktor ×${entry.factor.toFixed(2)}` : `Nachfrage ×${entry.factor.toFixed(2)}`;
    const canTrade = q.ok && maxQ > 0;
    return `<div class="trade-row ${canTrade ? '' : 'is-off'}">
      <div class="tr-main"><span class="tr-ico">${resIcon(good)}</span><div class="tr-info"><b>${cfg.name}</b><small>${info}</small><small class="tr-pref">${pref}</small></div><div class="tr-price"><b>${unit != null ? formatAmount(unit) : '–'}</b><small>Münzen / Stück</small></div></div>
      <div class="tr-deal">
        <div class="stepper">
          <button type="button" class="step-btn" data-action="trade-qty" data-dir="dec" data-side="${side}" data-good="${good}" ${qty <= 1 ? 'disabled' : ''} aria-label="Weniger">${icon('minus')}</button>
          <span class="step-val">${qty}</span>
          <button type="button" class="step-btn" data-action="trade-qty" data-dir="inc" data-side="${side}" data-good="${good}" ${qty >= maxQ ? 'disabled' : ''} aria-label="Mehr">${icon('plus')}</button>
          <button type="button" class="step-max" data-action="trade-qty" data-dir="max" data-side="${side}" data-good="${good}" ${maxQ <= 0 ? 'disabled' : ''}>Max ${maxQ}</button>
        </div>
        <button type="button" class="btn btn-small ${side === 'buy' ? 'btn-primary' : 'btn-teal'} tr-exec" data-action="trade-exec" data-side="${side}" data-good="${good}" ${canTrade ? '' : 'disabled'}>${side === 'buy' ? 'Kaufen' : 'Verkaufen'}${canTrade ? ` · ${formatAmount(q.total)}` : ''}</button>
      </div>
      ${!canTrade && q.error ? `<small class="tr-error">${esc(q.error)}</small>` : ''}
    </div>`;
  }

  modalTrade() {
    const s = this.state;
    const c = s.caravan;
    const head = this.modalHead('Karawanenhandel', 'Handel');
    if (!c) return head + this._emptyTradeHtml(s, 'Keine Karawane in Sicht', 'Die Wüste ist weit. Bald zieht wieder eine Karawane mit Kamelen, Waren und Neuigkeiten heran.');
    if (c.phase === 'arriving') {
      const pct = c.path?.length ? Math.round(clamp(c.idx / c.path.length, 0, 1) * 100) : 0;
      return this.modalHead('Karawanenhandel', 'Handel') + `<div class="modal-body">
        <div class="trade-wait card-box"><span class="trade-wait-ico">${icon('camel')}</span><div><h3>${esc(c.name)} ist im Anmarsch</h3><p>Die Karawane ist zu ${pct} % unterwegs. Das Spiel läuft weiter, bis sie eintrifft – dann pausiert es automatisch für dich.</p><div class="bar bar-build"><i style="width:${pct}%"></i></div></div></div>
        <div class="card-box"><h3>${icon('coin')} Tageskurse</h3>${this._marketTableHtml(s)}</div></div>`;
    }
    if (c.phase === 'leaving') {
      return this.modalHead('Karawanenhandel', 'Handel') + this._emptyTradeHtml(s, 'Die Karawane bricht auf', `${c.name} belädt ihre Kamele und zieht zurück in die Wüste. Beim nächsten Besuch gibt es neue Waren und Preise.`);
    }
    this._tradeSig = this._tradeSignature(s);
    const tm = tradeModifiers(s);
    const remainSec = Math.max(0, (c.departAt - s.time.total) / GM_PER_REAL_SEC);
    const wx = weatherForecast(s);
    const buyGoods = Object.keys(c.offers);
    const sellGoods = Object.keys(c.demands);
    return head + `<div class="modal-body trade-body">
      <div class="trade-banner">
        <div class="trade-banner-main"><span class="trade-avatar">${icon('camel')}</span><div><b>${esc(c.name)}</b><small>Bleibt noch ca. <b>${fmtSec(remainSec)}</b> (bei 1×) · ${wx.active !== 'clear' ? `Wetter: ${esc(wx.label)}` : 'Ruhiges Wetter zum Handeln'}</small></div></div>
        <div class="trade-wallet"><span class="wallet-chip">${resIcon('coins')}${formatAmount(s.res.coins)} Münzen</span><span class="wallet-chip">${resIcon('wood')}Lager ${Math.round(s.derived.goodsCap)}</span></div>
      </div>
      <div class="trade-mods">
        <span class="mod-chip">Verkauf ×${tm.sellBonus.toFixed(2)}</span>
        <span class="mod-chip">Einkauf ×${tm.buyDiscount.toFixed(2)}</span>
        <span class="mod-chip">Marktplatz ${Math.round(tm.marketEff * 100)} %</span>
        ${activeWeather(s) !== 'clear' ? `<span class="mod-chip warn">Wetter: Verkauf ×${WEATHER[activeWeather(s)].trade.toFixed(2)}</span>` : ''}
      </div>
      <div class="trade-columns">
        <section class="trade-section"><h3>${icon('camel')} Karawane bietet an</h3>${buyGoods.map((g) => this._tradeRow(s, 'buy', g)).join('')}</section>
        <section class="trade-section"><h3>${icon('coin')} Karawane sucht</h3>${sellGoods.map((g) => this._tradeRow(s, 'sell', g)).join('')}</section>
      </div>
      <div class="card-box market-box"><h3>${icon('sparkle')} Tageskurse</h3>${this._marketTableHtml(s)}<p class="muted">Verkaufspreise sinken mit jedem weiteren Stück und bei vollem Lager. Einkaufspreise steigen, wenn du knapp bei Kasse oder Vorrat bist.</p></div>
    </div>`;
  }

  _tradeSignature(s) {
    const c = s.caravan;
    if (!c) return 'none';
    return [c.id, c.phase, c.offers.wood?.traded, c.offers.food?.traded, c.offers.clay?.traded, c.offers.pottery?.traded, c.offers.fabric?.traded, Object.values(c.demands).map((d) => d.traded).join(','), Math.floor(s.res.coins), CARAVAN_GOODS.map((g) => Math.floor(s.res[g] ?? 0)).join(','), c.phase === 'trading' ? Math.ceil((c.departAt - s.time.total) / GM_PER_REAL_SEC / 10) : ''].join('|');
  }

  refreshTradeModalIfNeeded() {
    if (this.modal !== 'trade' || !this.state) return;
    const sig = this._tradeSignature(this.state);
    if (sig !== this._tradeSig) {
      this._tradeSig = sig;
      // Nur neu zeichnen, wenn kein Bedienelement fokussiert ist
      const active = document.activeElement;
      if (active && active.closest && active.closest('#modal-card') && active.tagName === 'INPUT') return;
      this.renderModal();
    }
  }

  // ---------- Modal: Erfolge ----------

  modalAchievements() {
    const s = this.state;
    const done = s.achievements ?? [];
    const ms = MILESTONES.map((m) => {
      const reached = (s.stats.maxPop ?? 0) >= m.pop;
      return `<div class="ms-chip${reached ? ' reached' : ''}">${icon(reached ? 'medal' : 'lock')}<b>${esc(m.title)}</b><small>${m.pop} Bewohner · ${esc(m.desc)}</small></div>`;
    }).join('');
    const ach = ACHIEVEMENTS.map((a) => {
      const ok = done.includes(a.id);
      return `<div class="ach-card${ok ? ' is-done' : ''}"><span class="ach-ico">${icon(ok ? a.icon : 'lock')}</span><div><b>${esc(a.title)}</b><small>${esc(a.desc)}</small></div>${ok ? `<span class="ach-check">${icon('check')}</span>` : ''}</div>`;
    }).join('');
    return this.modalHead('Fortschritt', 'Erfolge &amp; Meilensteine', `<span class="wallet-chip">${icon('medal')}${done.length}/${ACHIEVEMENTS.length}</span>`) +
      `<div class="modal-body"><h3 class="section-title">Meilensteine</h3><div class="ms-row">${ms}</div>
        <h3 class="section-title">Erfolge</h3><div class="ach-grid">${ach}</div></div>`;
  }

  // ---------- Modal: Wetter ----------

  modalWeather() {
    const s = this.state;
    const cal = getCalendar(s.time.total);
    const fc = weatherForecast(s);
    const mods = getModifiers(s);
    const active = activeWeather(s);
    const wdef = WEATHER[active];
    const daysLeft = seasonDaysLeft(s.time.total);
    const nextSeason = SEASONS[(cal.seasonIndex + 1) % SEASONS.length];
    const effectRows = [
      ['Brunnenertrag', `×${mods.wellMult.toFixed(2)}`],
      ['Wasserbedarf der Pflanzen', `×${(mods.cropWaterMult * mods.plantWaterTech).toFixed(2)}`],
      ['Erntefaktor (Basis)', `×${(mods.season.harvest * mods.heatHarvest * weatherHarvestForDisplay(active, false, false, s)).toFixed(2)}`],
      ['Zufriedenheit', `${mods.season.happiness + wdef.happiness >= 0 ? '+' : ''}${mods.season.happiness + wdef.happiness}`],
      ['Handwerk', `×${mods.handwerk.toFixed(2)}`],
    ].map(([k, v]) => `<div class="eff-row"><span>${k}</span><b>${v}</b></div>`).join('');
    const seasonCards = SEASONS.map((se) => `<div class="wx-card${se.id === cal.season.id ? ' is-now' : ''}"><div class="wx-head">${icon(se.icon)}<b>${se.name}</b>${se.id === cal.season.id ? '<span class="now-tag">Jetzt</span>' : ''}</div><p>${esc(se.tagline)} ${esc(se.desc)}</p><div class="wx-nums"><span>Ernte ×${se.harvest}</span><span>Wasser ×${se.cropWater}</span><span>Laune ${se.happiness >= 0 ? '+' : ''}${se.happiness}</span></div></div>`).join('');
    const weatherCards = Object.values(WEATHER).map((w) => `<div class="wx-card${w.id === active ? ' is-now' : ''}"><div class="wx-head">${icon(w.icon)}<b>${w.name}</b>${w.id === active ? '<span class="now-tag">Jetzt</span>' : ''}</div><p>${esc(w.desc)}</p></div>`).join('');
    return this.modalHead('Himmel über der Oase', 'Wetter &amp; Jahreszeit') + `<div class="modal-body">
      <div class="weather-hero">
        <div class="weather-hero-ico">${icon(active === 'clear' && fc.planned ? WEATHER[fc.planned].icon : fc.icon)}</div>
        <div><p class="eyebrow">${formatDate(s.time.total)} · ${formatTime(cal.minuteOfDay)} Uhr</p><h3>${esc(fc.label)}</h3><p>${esc(fc.desc)}</p>
        <div class="weather-forecast">${icon('clock')}${esc(fc.forecast)} · ${esc(cal.season.name)} endet in ${daysLeft === 0 ? 'weniger als einem Tag' : daysLeft === 1 ? '1 Tag' : `${daysLeft} Tagen`} · danach: ${esc(nextSeason.name)}</div></div>
      </div>
      <div class="card-box"><h3>${icon('target')} Aktuelle Werte</h3><div class="eff-grid">${effectRows}</div><p class="muted">Mauern schützen Pflanzen und Ställe in den 8 Nachbarfeldern: Bei Sandsturm verlieren sie nur 22 % statt 45 %, bei Hitzewellen 8 % statt 15 %.</p></div>
      <h3 class="section-title">Jahreszeiten</h3><div class="wx-grid">${seasonCards}</div>
      <h3 class="section-title">Wetterereignisse</h3><div class="wx-grid">${weatherCards}</div>
    </div>`;
  }

  // ---------- Modal: Wasser ----------

  modalWater() {
    const s = this.state;
    const wf = s.flow ?? {};
    const cap = s.derived.waterCap;
    const water = s.res.water ?? 0;
    const pct = Math.round(clamp(water / cap, 0, 1) * 100);
    const prod = wf.waterProd ?? 0;
    const use = wf.waterUseTotal ?? 0;
    const net = prod - use;
    const bd = wf.breakdown ?? { population: 0, plants: 0, livestock: 0 };
    const plants = s.derived.completed.filter((b) => BUILDINGS[b.type].mode === 'plant');
    const dry = plants.filter((b) => !b.wateredNow).length;
    const wells = s.derived.wells.length;
    const maxLen = s.derived.maxCanalDist;
    return this.modalHead('Lebensadern', 'Wasser', `<span class="wallet-chip">${resIcon('water')}${Math.floor(water)} / ${cap}</span>`) + `<div class="modal-body">
      <div class="water-gauge card-box">
        <div class="water-gauge-head"><span class="wg-drop">${icon('drop')}</span><div><b>${Math.floor(water)} von ${cap} Litern</b><small>Wasserlager der Oase${water >= cap - 0.05 ? ' · randvoll' : ''}</small></div><span class="wg-pct">${pct} %</span></div>
        <div class="bar bar-water"><i style="width:${pct}%"></i></div>
        <div class="flow-cards">
          <div class="flow-card"><small>Förderung</small><b class="pos">+${fmtVal(prod)}</b><small>Wasser/Min.</small></div>
          <div class="flow-card"><small>Verbrauch</small><b class="neg">−${fmtVal(use)}</b><small>Wasser/Min.</small></div>
          <div class="flow-card"><small>Bilanz</small><b class="${net >= 0 ? 'pos' : 'neg'}">${net >= 0 ? '+' : ''}${fmtVal(net)}</b><small>Wasser/Min.</small></div>
        </div>
        <h4 class="mini-head">Wofür das Wasser gebraucht wird</h4>
        <div class="eff-grid">
          <div class="eff-row"><span>Bevölkerung (${s.residents.length} × 0,35)</span><b>${fmtVal(bd.population)} /Min.</b></div>
          <div class="eff-row"><span>Bewässerte Pflanzen</span><b>${fmtVal(bd.plants)} /Min.</b></div>
          <div class="eff-row"><span>Ziegenställe</span><b>${fmtVal(bd.livestock)} /Min.</b></div>
        </div>
        ${wf.shortage ? `<p class="warn-box">${icon('info')} Wassermangel! Brunnen bauen, Gräben prüfen oder Verbrauch senken. Pflanzen dürsten, Bewohner werden unzufrieden.</p>` : ''}
      </div>
      <div class="water-grid">
        <div class="card-box"><h3>${icon('well')} Brunnen &amp; Gräben</h3><div class="eff-grid">
          <div class="eff-row"><span>Brunnen in Betrieb</span><b>${wells}</b></div>
          <div class="eff-row"><span>Aktive Wassergräben</span><b>${s.derived.activeCanalIds.length} / ${s.derived.canals.length}</b></div>
          <div class="eff-row"><span>Maximale Grabenlänge</span><b>${maxLen} Felder</b></div>
          <div class="eff-row"><span>Brunnen-Reichweite</span><b>2 Felder im Umkreis</b></div>
        </div>
        <p class="muted">Wassergräben müssen waagerecht oder senkrecht an einen Brunnen oder einen aktiven Graben anschließen. Sie bewässern alle 8 angrenzenden Felder.</p></div>
        <div class="card-box"><h3>${icon('sprout')} Pflanzen</h3><div class="eff-grid">
          <div class="eff-row"><span>Pflanzen insgesamt</span><b>${plants.length}</b></div>
          <div class="eff-row"><span>Mit Wasser versorgt</span><b>${plants.length - dry}</b></div>
          <div class="eff-row"><span>Ohne Wasser</span><b class="${dry ? 'neg' : ''}">${dry}</b></div>
          <div class="eff-row"><span>Regen bewässert alle</span><b>${wf.raining ? 'Ja' : '–'}</b></div>
        </div>
        <p class="muted">Bei Regen sind alle Pflanzen bewässert und brauchen deutlich weniger Wasser. Bei anhaltendem Mangel welken sie und liefern keinen Ertrag mehr.</p></div>
      </div>
      <div class="modal-foot-row"><button class="btn btn-primary" type="button" data-action="toggle-water-overlay">${icon('waterView')} Wasseransicht ${this.overlayWater ? 'schließen' : 'öffnen'}</button><span class="muted">Tipp: Mit Q schaltest du die Bewässerungsansicht direkt auf der Karte um.</span></div>
    </div>`;
  }

  // ---------- Modal: Spielstände ----------

  modalSaves() {
    const mode = this.modalData.mode === 'save' && this.modalInGame ? 'save' : 'load';
    const saves = listSaves();
    const slots = mode === 'save' ? saves.filter((s) => s.slot !== 'auto') : saves;
    const cards = slots.map((sl) => {
      const occupied = !sl.empty;
      const m = sl.meta;
      const armed = this._saveArm && this._saveArm.slot === sl.slot && this._saveArm.action === (mode === 'save' ? 'save' : 'del');
      let meta = '<span class="slot-empty">Leer – hier ist noch Platz für eine Oase.</span>';
      if (occupied) {
        meta = `<b>${esc(m.mapName ?? 'Oase')}</b><span>${esc(m.dateLabel ?? '')} · ${m.population} Bewohner · ${formatInt(m.coins)} Münzen</span><small>Samen ${m.seed} · ${timeAgo(sl.savedAt)}</small>`;
      }
      let buttons = '';
      if (mode === 'save') {
        const label = armed ? 'Wirklich überschreiben?' : occupied ? 'Überschreiben' : 'Speichern';
        buttons += `<button class="btn btn-small ${armed ? 'btn-danger' : 'btn-primary'}" type="button" data-action="save-slot" data-slot="${sl.slot}">${icon('save')} ${label}</button>`;
        if (occupied) buttons += `<button class="btn btn-small btn-paper" type="button" data-action="delete-slot" data-slot="${sl.slot}" ${this._saveArm?.slot === sl.slot && this._saveArm?.action === 'del' ? 'data-armed="1"' : ''}>${this._saveArm?.slot === sl.slot && this._saveArm?.action === 'del' ? 'Wirklich löschen?' : icon('trash')}</button>`;
      } else {
        buttons += `<button class="btn btn-small btn-primary" type="button" data-action="load-slot" data-slot="${sl.slot}" ${occupied ? '' : 'disabled'}>${icon('load')} Laden</button>`;
        if (occupied) buttons += `<button class="btn btn-small btn-paper" type="button" data-action="delete-slot" data-slot="${sl.slot}">${this._saveArm?.slot === sl.slot && this._saveArm?.action === 'del' ? 'Wirklich löschen?' : icon('trash')}</button>`;
      }
      return `<div class="slot-card${occupied ? ' is-occupied' : ''}${sl.slot === 'auto' ? ' is-auto' : ''}">
        <div class="slot-label"><span class="slot-ico">${icon(sl.slot === 'auto' ? 'refresh' : 'map')}</span><b>${SLOT_LABELS[sl.slot]}</b></div>
        <div class="slot-meta">${meta}</div>
        <div class="slot-buttons">${buttons}</div>
      </div>`;
    }).join('');
    const footer = `<div class="modal-foot-row">
      ${this.modalInGame ? `<button class="btn btn-small btn-paper" type="button" data-action="export-save">${icon('download')} Als JSON exportieren</button><button class="btn btn-small btn-paper" type="button" data-action="import-save">${icon('upload')} JSON importieren</button>` : `<button class="btn btn-small btn-paper" type="button" data-action="import-save">${icon('upload')} JSON importieren</button>`}
      <span class="muted">Spielstände liegen nur lokal in diesem Browser.</span></div>`;
    return this.modalHead(mode === 'save' ? 'Spiel speichern' : 'Spielstände', mode === 'save' ? 'Oase sichern' : 'Oase laden') +
      `<div class="modal-body"><p class="modal-lede">${mode === 'save' ? 'Wähle einen Platz für deine Oase. Der Autosave überschreibt sich von selbst.' : 'Wähle eine gespeicherte Oase oder importiere eine JSON-Datei.'}</p><div class="slots">${cards}</div>${footer}</div>`;
  }

  // ---------- Modal: Menü ----------

  modalMenu() {
    const s = this.state;
    const on = this.app.settings.soundOn !== false;
    const vol = Math.round((this.app.settings.volume ?? 0.65) * 100);
    const item = (action, ic, label, sub, cls = '', modal = '', mode = '') => `<button class="menu-item ${cls}" type="button" data-action="${action}"${modal ? ` data-modal="${modal}"` : ''}${mode ? ` data-mode="${mode}"` : ''}><span class="mi-ico">${icon(ic)}</span><span><b>${label}</b>${sub ? `<small>${sub}</small>` : ''}</span></button>`;
    return this.modalHead('Pause', 'Menü') + `<div class="modal-body">
      <div class="menu-summary"><span class="menu-map">${icon('map')}<b>${esc(s.mapName ?? 'Oase')}</b></span><span>${formatDate(s.time.total)}</span><span>${s.residents.length} Bewohner</span><span>${formatInt(s.res.coins)} Münzen</span></div>
      <div class="menu-grid">
        ${item('close-modal', 'play', 'Weiterspielen', 'Zurück zur Oase', 'primary')}
        ${item('open-modal', 'save', 'Speichern', 'In einen Spielstand-Platz', '', 'saves', 'save')}
        ${item('open-modal', 'load', 'Laden', 'Spielstand oder JSON-Datei', '', 'saves', 'load')}
        ${item('export-save', 'download', 'Exportieren', 'Als JSON-Datei herunterladen', '')}
        ${item('import-save', 'upload', 'Importieren', 'JSON-Spielstand einlesen', '')}
        ${item('open-modal', 'help', 'Steuerung &amp; Hilfe', 'Tasten, Touch und Tipps', '', 'help')}
        ${item('confirm-new', 'refresh', 'Neues Spiel', 'Neue Karte, neue Oase', '')}
        ${item('go-start', 'exit', 'Zur Startseite', 'Autosave wird angelegt', '')}
      </div>
      <div class="menu-sound card-box">
        <div><b>${icon(on ? 'soundOn' : 'soundOff')} Ton</b><small>Umgebung, Wind, Vögel und Klicks werden live erzeugt.</small></div>
        <button class="switch${on ? ' is-on' : ''}" type="button" data-action="toggle-sound" role="switch" aria-checked="${on}"><i></i><span>${on ? 'An' : 'Aus'}</span></button>
      </div>
      <div class="menu-sound card-box"><div><b>${icon('settings')} Lautstärke</b><small>Gilt für alle Klänge.</small></div><input id="volume-range" class="range" type="range" min="0" max="100" step="5" value="${vol}" aria-label="Lautstärke"></div>
    </div>`;
  }

  // ---------- Modal: Hilfe ----------

  modalHelp() {
    return this.modalHead('So spielst du', 'Steuerung &amp; Tipps') + `<div class="modal-body help-body">
      <div class="card-box"><h3>${icon('target')} Dein Ziel</h3><p>Baue aus einer kleinen Wüstenoase eine blühende Gemeinschaft. Wasser ist der Anfang von allem: Brunnen fördern es, Wassergräben leiten es weiter, und nur Pflanzen in Reichweite gedeihen. Bewohner brauchen Wasser, Nahrung, ein Dach, Arbeit und gute Laune – dann wächst die Oase von allein.</p></div>
      <div class="help-cols">
        <div class="card-box"><h3>${icon('build')} Maus</h3><ul class="help-list">
          <li><b>Ziehen:</b> Karte schwenken</li><li><b>Mausrad:</b> Zoomen</li><li><b>Klick auf freies Feld:</b> Gebäude bauen (im Baumodus)</li><li><b>Klick auf Gebäude:</b> Infos, Wirkung, Abreißen</li><li><b>Rechtsklick:</b> Baumodus beenden</li><li><b>Klick auf Karawane:</b> Handeln</li></ul></div>
        <div class="card-box"><h3>${icon('people')} Touch</h3><ul class="help-list">
          <li><b>Mit einem Finger ziehen:</b> Karte schwenken</li><li><b>Mit zwei Fingern:</b> Zoomen</li><li><b>Tippen:</b> Gebäude bauen oder auswählen</li><li>Nach dem Bauen schließt sich der Baumodus auf Touch-Geräten automatisch.</li></ul></div>
      </div>
      <div class="card-box"><h3>${icon('settings')} Tastatur</h3><div class="keys-grid">
        <span><kbd>Leertaste</kbd> Pause / Weiter</span><span><kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> Zeitgeschwindigkeit</span>
        <span><kbd>B</kbd> Baumenü</span><span><kbd>Q</kbd> Wasseransicht</span>
        <span><kbd>G</kbd> Aufträge</span><span><kbd>T</kbd> Forschung</span>
        <span><kbd>H</kbd> Handel</span><span><kbd>E</kbd> Erfolge</span>
        <span><kbd>M</kbd> oder <kbd>Esc</kbd> Menü / Abbrechen</span><span><kbd>Strg</kbd>+<kbd>Z</kbd> Bau rückgängig</span>
        <span><kbd>W A S D</kbd> / Pfeile: Karte bewegen</span><span><kbd>+</kbd> <kbd>−</kbd> Zoomen · <kbd>Pos1</kbd> Oase finden · <kbd>F</kbd> ganze Karte</span>
        <span><kbd>Entf</kbd> ausgewähltes Gebäude abreißen</span>
      </div></div>
      <div class="card-box"><h3>${icon('sparkle')} Fünf Tipps für den Anfang</h3><ol class="tips-list">
        <li><b>Wasser sichtbar machen:</b> Mit <kbd>Q</kbd> siehst du, welche Felder bewässert sind.</li>
        <li><b>Graben statt Gießkanne:</b> Ein Graben an einem Brunnen bewässert alle 8 angrenzenden Felder und reicht bis zu 9 Felder weit (mit Forschung).</li>
        <li><b>Arbeit schafft Wachstum:</b> Neue Bewohner kommen nur, wenn Wohnraum, freie Arbeit, Wasser, Nahrung und Laune stimmen.</li>
        <li><b>Handel lohnt sich:</b> Tonwaren, Stoff und Gewürze bringen bei Karawanen das meiste Geld. Holz bekommst du nur über Karawanen.</li>
        <li><b>Vor dem Sturm:</b> Mauern schützen Felder in der Nachbarschaft. Bei Sandsturm und Hitzewelle sinkt die Ernte sonst deutlich.</li>
      </ol></div>
    </div>`;
  }

  modalConfirm() {
    const d = this.modalData;
    return this.modalHead(d.eyebrow ?? 'Bitte bestätigen', esc(d.title ?? 'Sicher?')) + `<div class="modal-body">
      <p class="confirm-text">${esc(d.text ?? '')}</p>
      <div class="modal-foot-row end"><button class="btn btn-paper" type="button" data-action="close-modal">${esc(d.cancelLabel ?? 'Abbrechen')}</button><button class="btn btn-primary" type="button" data-action="confirm-accept">${esc(d.confirmLabel ?? 'Weiter')}</button></div>
    </div>`;
  }

  // ---------- Modal-Ereignisse ----------

  _onModalClick(e) {
    const btn = e.target.closest('[data-action]');
    if (!btn || btn.disabled) return;
    const a = btn.dataset.action;
    const s = this.state;
    if (a === 'close-modal') { this.app.audio?.play('click'); this.app.closeModal(); return; }
    if (a === 'open-modal') {
      const name = btn.dataset.modal;
      this.app.audio?.play('click');
      this.app.openModal(name, btn.dataset.mode ? { mode: btn.dataset.mode } : {});
      return;
    }
    if (!s && a !== 'load-slot' && a !== 'delete-slot' && a !== 'import-save') return;
    this.app.audio?.unlock();
    switch (a) {
      case 'switch-goal-tab':
        this.app.audio?.play('click');
        this.modalData = { ...this.modalData, tab: btn.dataset.tab };
        this.renderModal();
        break;
      case 'tax-preset':
        setTaxRate(s, Number(btn.dataset.rate));
        this.app.audio?.play('click');
        this.renderModal();
        this.updateLive(true);
        this.app.autosave?.('soon');
        break;
      case 'research': {
        const res = buyTech(s, btn.dataset.tech);
        if (res.ok) {
          this.app.audio?.play('tech');
          this.markBuildDirty();
          this._previewKey = '';
          this.renderBuildList(true);
          this.updateLive(true);
          this.app.autosave?.('soon');
        } else {
          this.app.audio?.play('error');
          this.toast({ title: 'Forschung nicht möglich', text: res.error, tone: 'warning', icon: 'bulb' });
        }
        this.renderModal();
        break;
      }
      case 'trade-qty': {
        const side = btn.dataset.side;
        const good = btn.dataset.good;
        const dir = btn.dataset.dir;
        const maxQ = Math.max(0, maxTradeQty(s, side, good));
        let cur = this._tradeQty[side][good] ?? 1;
        if (dir === 'max') cur = Math.max(1, maxQ);
        else if (dir === 'inc') cur = Math.min(Math.max(1, maxQ), cur + 1);
        else if (dir === 'dec') cur = Math.max(1, cur - 1);
        this._tradeQty[side][good] = cur;
        this.app.audio?.play('click');
        this.renderModal();
        break;
      }
      case 'trade-exec': {
        const side = btn.dataset.side;
        const good = btn.dataset.good;
        const qty = this._tradeQty[side][good] ?? 1;
        const res = executeTrade(s, side, good, qty);
        if (res.ok) {
          this.app.audio?.play('coin');
          this._tradeQty[side][good] = 1;
          this._tradeSig = '';
          this.updateLive(true);
          this.app.autosave?.('soon');
          this.renderModal();
        } else {
          this.app.audio?.play('error');
          this.toast({ title: 'Handel nicht möglich', text: res.error ?? 'Unbekannter Fehler.', tone: 'warning', icon: 'camel' });
          this.renderModal();
        }
        break;
      }
      case 'toggle-water-overlay':
        this.toggleOverlayWater();
        this.app.closeModal();
        break;
      case 'save-slot': {
        const slot = Number(btn.dataset.slot);
        const saves = listSaves();
        const target = saves.find((x) => x.slot === slot);
        const occupied = target && !target.empty;
        if (occupied && !(this._saveArm && this._saveArm.slot === slot && this._saveArm.action === 'save')) {
          this._setSaveArm(slot, 'save');
          this.renderModal();
          return;
        }
        this._saveArm = null;
        const res = this.app.saveToSlot(slot);
        this.renderModal();
        void res;
        break;
      }
      case 'load-slot': {
        const slot = btn.dataset.slot === 'auto' ? 'auto' : Number(btn.dataset.slot);
        this.app.loadFromSlot(slot);
        break;
      }
      case 'delete-slot': {
        const slot = btn.dataset.slot === 'auto' ? 'auto' : Number(btn.dataset.slot);
        if (!(this._saveArm && this._saveArm.slot === slot && this._saveArm.action === 'del')) {
          this._setSaveArm(slot, 'del');
          this.renderModal();
          return;
        }
        this._saveArm = null;
        const res = this.app.deleteSlot(slot);
        this.renderModal();
        void res;
        break;
      }
      case 'export-save':
        this.app.exportCurrent();
        break;
      case 'import-save':
        this.app.requestImport();
        break;
      case 'confirm-new':
        this.app.openModal('confirm', {
          eyebrow: 'Neues Spiel', title: 'Neue Oase beginnen?',
          text: 'Der aktuelle Spielstand wird vorher automatisch gesichert. Du kannst ihn in den Spielständen unter „Automatisch“ wieder laden.',
          confirmLabel: 'Neues Spiel', cancelLabel: 'Weiterbauen', confirmAction: 'new-game',
        });
        break;
      case 'confirm-accept': {
        const act = this.modalData.confirmAction;
        this.app.closeModal();
        if (act === 'new-game') this.app.goToStart({ openNewGame: true });
        break;
      }
      case 'go-start':
        this.app.goToStart({});
        break;
      case 'toggle-sound':
        this.app.toggleSound();
        this.renderModal();
        break;
      default:
        break;
    }
  }

  _setSaveArm(slot, action) {
    this._saveArm = { slot, action };
    clearTimeout(this._saveArmTimer);
    this._saveArmTimer = setTimeout(() => {
      if (this._saveArm && this._saveArm.slot === slot && this.modal === 'saves') {
        this._saveArm = null;
        this.renderModal();
      }
    }, 4500);
  }

  _onModalInput(e) {
    const t = e.target;
    if (t.id === 'tax-range' && this.state) {
      const v = setTaxRate(this.state, Number(t.value));
      const s = this.state;
      const marketEff = marketEfficiency(s);
      const income = s.residents.length * 0.7 * (v / 100) * (1 + 0.1 * marketEff);
      const penalty = v > 10 ? -(v - 10) * 0.6 : 0;
      const inc = this.dom.modalCard.querySelector('.tax-value b');
      const incEl = this.$('tax-income');
      const moodEl = this.$('tax-mood');
      if (inc) inc.textContent = `${v} %`;
      if (incEl) incEl.textContent = `${income >= 0 ? '+' : ''}${fmtVal(income)} Münzen/Min.`;
      if (moodEl) moodEl.textContent = penalty === 0 ? 'Das freut die Bewohner.' : `Zufriedenheit ${fmtVal(penalty)} durch Steuerlast.`;
      for (const b of this.dom.modalCard.querySelectorAll('[data-action="tax-preset"]')) b.classList.toggle('is-active', Number(b.dataset.rate) === v);
      this.updateLive(true);
    } else if (t.id === 'volume-range') {
      this.app.setVolume(Number(t.value) / 100);
    }
  }

  _onModalChange(e) {
    const t = e.target;
    if (t.id === 'tax-range' && this.state) {
      this.app.autosave?.('soon');
      this.renderModal();
    } else if (t.id === 'volume-range') {
      this.renderModal();
    }
  }

  // ---------- Export-Hilfen für App ----------

  getView() {
    return {
      buildType: this.buildType,
      preview: this.preview,
      previewIrr: this.previewIrr,
      selectedId: this.selectedId,
      overlayWater: this.overlayWater,
    };
  }
}

function hintShake(el) {
  el.classList.remove('shake');
  void el.offsetWidth;
  el.classList.add('shake');
}

function weatherHarvestForDisplay(weatherId, wallProtected, isFarm, state) {
  // Für die Wetterübersicht: Basis-Erntefaktor des Wetters
  if (weatherId === 'rain') return 1.15;
  if (weatherId === 'heatwave') return 0.85;
  if (weatherId === 'sandstorm') return 0.55;
  return 1;
  void state; void wallProtected; void isFarm;
}
