// OASENWERK – Einstiegspunkt: App-Logik, Renderloop, Eingaben, Speichern/Laden

import '@fontsource-variable/fraunces';
import '@fontsource-variable/dm-sans';
import './styles.css';

import { createNewGame } from './game/state.js';
import { advance } from './game/sim.js';
import { checkProgress } from './game/progress.js';
import { activeWeather } from './game/economy.js';
import { getCalendar, clamp } from './game/constants.js';
import {
  saveGame, loadGame, deleteSave, downloadExport, parseImport, loadSettings, saveSettings,
  mostRecentSave,
} from './game/save.js';
import { GameUI } from './ui/ui.js';
import { GameRenderer, AttractScene } from './render/renderer.js';
import { drawMapPreview } from './render/sprites.js';
import { AudioEngine, FEED_SOUND } from './audio.js';

const DRAG_THRESHOLD = 6;
const PAN_SPEED = 760; // Bildschirmpixel je Sekunde bei Tastatursteuerung
const AUTOSAVE_INTERVAL = 25000;
const AUTOSAVE_DEBOUNCE = 3500;

function isTextTarget(t) {
  if (!t || !t.tagName) return false;
  const tag = t.tagName.toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t.isContentEditable;
}

class App {
  constructor() {
    this.settings = loadSettings();
    this.audio = new AudioEngine(this.settings);
    this.speed = 1;
    this.lastRunSpeed = 1;
    this.state = null;
    this.screen = 'start';
    this.modalHold = false;
    this.renderer = new GameRenderer(document.getElementById('game-canvas'));
    this.ui = new GameUI(this);
    this.attract = null;

    this.feedSeen = 0;
    this.pointers = new Map();
    this.dragging = false;
    this.pinch = null;
    this.keys = new Set();
    this.pointerDownInfo = null;

    this._lastTs = 0;
    this._lastAmbient = 0;
    this._lastAuto = 0;
    this._autoTimer = 0;
    this._autosaveDirty = false;
    this._ambientSig = '';
    this._birdTimer = 0;
    this._frame = this.frame.bind(this);

    this._bindGlobal();
    this._bindCanvas();
    this._initStart();
    requestAnimationFrame(this._frame);
  }

  // ---------- Start ----------

  _initStart() {
    try {
      this.attract = new AttractScene(document.getElementById('attract-canvas'));
      this.attract.resize();
      if (this.state) this.attract.start();
    } catch {
      this.attract = null;
    }
    this.audio.updateAmbient({ scene: 'start', active: false, weather: 'clear', night: false });
    this.ui.showStart();
    this._setAmbientAudio(true);
  }

  _setAmbientAudio(force = false) {
    const now = performance.now();
    if (!force && now - this._lastAmbient < 400) return;
    this._lastAmbient = now;
    if (this.screen === 'start') {
      const sig = 'start';
      if (sig !== this._ambientSig) {
        this._ambientSig = sig;
        this.audio.updateAmbient({ scene: 'start', active: false, weather: 'clear', night: false });
      }
      return;
    }
    if (!this.state) return;
    const cal = getCalendar(this.state.time.total);
    const hour = cal.hour;
    const night = hour >= 19.5 || hour < 5.5;
    const weather = activeWeather(this.state);
    const sig = `game|${weather}|${night ? 1 : 0}`;
    if (sig !== this._ambientSig) {
      this._ambientSig = sig;
      this.audio.updateAmbient({ scene: 'game', active: true, weather, night });
    }
  }

  // ---------- Sitzung ----------

  startNewGame(seed) {
    let state;
    try {
      state = createNewGame(seed);
    } catch (err) {
      this.showFatal(`Die Karte konnte nicht erzeugt werden: ${err.message}`);
      return;
    }
    this.beginSession(state, { fresh: true });
  }

  beginSession(state, { fresh = false } = {}) {
    this.stopAttract();
    this.state = state;
    this.screen = 'game';
    this.speed = 1;
    this.lastRunSpeed = 1;
    this.modalHold = false;
    this.feedSeen = Array.isArray(state.feed) ? state.feed.length : 0;
    this.dragging = false;
    this.pointers.clear();
    this.pinch = null;
    this.keys.clear();
    this.pointerDownInfo = null;
    this._ambientSig = '';

    this.renderer.resize();
    this.renderer.setState(state);
    this.ui.enterGame(state);

    const offsetX = !this.ui.isDrawer() && this.ui.buildOpen ? 150 : 0;
    this.renderer.focusOasis(state, { initial: true, offsetX });

    this._lastAuto = Date.now();
    this._autosaveDirty = false;
    clearTimeout(this._autoTimer);

    if (fresh) {
      this.ui.toast({
        title: 'Willkommen in deiner Oase',
        text: 'Ziehe die Karte, um dich umzusehen. Baue ein Gemüsebeet in Brunnennähe – der grüne Daumen wartet schon.',
        tone: 'info', icon: 'sparkle',
      });
      this.autosave('now');
    }

    const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    if (coarse && !this.settings.touchTipSeen) {
      const tip = document.getElementById('touch-tip');
      if (tip) {
        tip.textContent = 'Mit einem Finger ziehen: Karte bewegen · Zwei Finger: zoomen · Tippen: bauen & auswählen';
        tip.classList.remove('hidden');
        clearTimeout(this._touchTipTimer);
        this._touchTipTimer = setTimeout(() => tip.classList.add('hidden'), 6500);
      }
      this.settings.touchTipSeen = true;
      saveSettings(this.settings);
    }
  }

  loadFromSlot(slot, opts = {}) {
    const res = loadGame(slot);
    if (!res.ok) {
      if (this.screen === 'game') {
        this.ui.toast({ title: 'Laden fehlgeschlagen', text: res.error, tone: 'danger', icon: 'info' });
      } else {
        this.showStartMessage(res.error);
      }
      return false;
    }
    this.beginSession(res.state, { fresh: false });
    const label = slot === 'auto' ? 'Automatischer Spielstand' : `Spielstand ${slot}`;
    this.ui.toast({ title: 'Spielstand geladen', text: `${label} · ${res.state.mapName}`, tone: 'success', icon: 'load' });
    this.autosave('now');
    return true;
  }

  continueGame() {
    const slot = this.ui._continueSlot ?? mostRecentSave()?.slot ?? 'auto';
    if (!listHasSlot(slot)) {
      this.ui.openNewGamePanel();
      return;
    }
    this.loadFromSlot(slot, { fromStart: true });
  }

  saveToSlot(slot) {
    if (!this.state) return { ok: false, error: 'Kein Spielstand aktiv.' };
    const res = saveGame(this.state, slot);
    if (res.ok) {
      this.audio.play('goal');
      this.ui.toast({
        title: `Gespeichert: Platz ${slot}`,
        text: `${this.state.mapName} · ${res.meta.population} Bewohner`,
        tone: 'success', icon: 'save',
      });
    } else {
      this.audio.play('error');
      this.ui.toast({ title: 'Speichern fehlgeschlagen', text: res.error, tone: 'danger', icon: 'info' });
    }
    return res;
  }

  deleteSlot(slot) {
    const res = deleteSave(slot);
    if (res.ok) {
      this.audio.play('click');
      const msg = slot === 'auto' ? 'Der automatische Spielstand wurde gelöscht.' : `Platz ${slot} ist jetzt leer.`;
      if (this.screen === 'game') this.ui.toast({ title: 'Spielstand gelöscht', text: msg, tone: 'info', icon: 'trash' });
      else this.showStartMessage(msg);
      if (this.screen === 'start') this.ui.refreshStart();
    } else if (this.screen === 'game') {
      this.ui.toast({ title: 'Löschen fehlgeschlagen', text: res.error, tone: 'danger', icon: 'info' });
    }
    return res;
  }

  exportCurrent() {
    if (!this.state) return false;
    const ok = downloadExport(this.state);
    if (ok) {
      this.audio.play('coin');
      this.ui.toast({
        title: 'Spielstand exportiert',
        text: 'Die JSON-Datei wurde heruntergeladen. Bewahre sie gut auf.',
        tone: 'success', icon: 'download',
      });
    } else {
      this.ui.toast({ title: 'Export fehlgeschlagen', text: 'Der Download konnte nicht gestartet werden.', tone: 'danger', icon: 'info' });
    }
    return ok;
  }

  requestImport() {
    const input = document.getElementById('import-file');
    if (!input) return;
    input.value = '';
    input.click();
  }

  importText(text) {
    const res = parseImport(text);
    if (!res.ok) {
      if (this.screen === 'game') {
        this.ui.toast({ title: 'Import fehlgeschlagen', text: res.error, tone: 'danger', icon: 'info' });
      } else {
        this.showStartMessage(res.error);
      }
      return false;
    }
    this.beginSession(res.state, { fresh: false });
    this.ui.toast({
      title: 'Spielstand importiert',
      text: `${res.state.mapName} · ${res.state.residents.length} Bewohner`,
      tone: 'success', icon: 'upload',
    });
    this.autosave('now');
    return true;
  }

  goToStart(opts = {}) {
    if (this.screen === 'game' && this.state) this.autosave('now');
    clearTimeout(this._autoTimer);
    this.state = null;
    this.screen = 'start';
    this.speed = 1;
    this.modalHold = false;
    this.dragging = false;
    this.pointers.clear();
    this.keys.clear();
    this._ambientSig = '';
    this.ui.leaveGame();
    this.ui.showStart();
    this.renderer.setState(null);
    if (this.attract) {
      this.attract.resize();
      this.attract.start();
    }
    this._setAmbientAudio(true);
    if (opts.openNewGame) this.ui.openNewGamePanel();
  }

  stopAttract() {
    if (this.attract) this.attract.stop();
  }

  // ---------- Geschwindigkeit, Ton, Einstellungen ----------

  setSpeed(s) {
    const v = clamp(Math.round(Number(s) || 0), 0, 3);
    if (this.screen === 'game') this.audio.play('click');
    this.speed = v;
    if (v > 0) this.lastRunSpeed = v;
    this.ui.updateSpeedButtons();
    if (this.ui.modalInGame) this.ui.syncRootClasses();
  }

  toggleSpeedPause() {
    this.setSpeed(this.speed === 0 ? this.lastRunSpeed || 1 : 0);
  }

  toggleSound() {
    this.settings.soundOn = this.settings.soundOn === false;
    this.audio.setEnabled(this.settings.soundOn);
    saveSettings(this.settings);
    this.ui.syncSoundButtons();
    if (this.settings.soundOn) {
      this.audio.unlock();
      this.audio.play('click');
    }
    return this.settings.soundOn;
  }

  setVolume(v) {
    this.settings.volume = clamp(Number(v) || 0, 0, 1);
    this.audio.setVolume(this.settings.volume);
    saveSettings(this.settings);
  }

  // ---------- Modals mit Pause ----------

  openModal(name, data = {}) {
    const inGame = this.screen === 'game' && !!this.state;
    const allowedOnStart = name === 'saves' || name === 'help' || name === 'confirm';
    if (!inGame && !allowedOnStart) return;
    this.audio.unlock();
    const wasOpen = !!this.ui.modal;
    if (wasOpen) this.ui.closeModalInternal();
    void wasOpen;
    this.ui.setModal(name, data, inGame);
    this.modalHold = false;
    if (inGame) {
      if (name !== 'trade') this.modalHold = true;
      else this.modalHold = this.state.caravan?.phase === 'trading';
    }
    if (inGame) this.ui.syncRootClasses();
  }

  closeModal() {
    if (!this.ui.modal) return;
    const wasInGame = this.ui.modalInGame;
    this.ui.closeModalInternal();
    this.modalHold = false;
    if (wasInGame && this.screen === 'game') {
      this.ui.updateLive(true);
      this.ui.syncRootClasses();
    }
  }

  // ---------- Autosave ----------

  autosave(mode = 'soon') {
    if (this.screen !== 'game' || !this.state) return;
    if (mode === 'now') {
      this._autosaveDirty = false;
      clearTimeout(this._autoTimer);
      this._autoTimer = 0;
      this._lastAuto = Date.now();
      saveGame(this.state, 'auto');
      return;
    }
    this._autosaveDirty = true;
    if (this._autoTimer) return;
    const since = Date.now() - this._lastAuto;
    const wait = since >= AUTOSAVE_INTERVAL ? 600 : AUTOSAVE_DEBOUNCE;
    this._autoTimer = setTimeout(() => {
      this._autoTimer = 0;
      if (this.screen === 'game' && this.state) {
        this._autosaveDirty = false;
        this._lastAuto = Date.now();
        saveGame(this.state, 'auto');
      }
    }, wait);
  }

  // ---------- Meldungen ----------

  drainFeed() {
    const s = this.state;
    if (!s || !Array.isArray(s.feed)) return;
    if (s.feed.length < this.feedSeen) this.feedSeen = 0;
    if (this.feedSeen === s.feed.length) return;
    const fresh = s.feed.slice(this.feedSeen);
    this.feedSeen = s.feed.length;
    for (const entry of fresh) {
      this.ui.toast(entry);
      const snd = FEED_SOUND[entry.kind];
      if (snd) this.audio.play(snd);
      else if (entry.kind === 'trade') this.audio.play('coin');
    }
  }

  showStartMessage(text) {
    const el = document.getElementById('boot-error');
    if (!el) return;
    el.textContent = text;
    el.classList.remove('hidden');
    el.classList.add('soft');
    clearTimeout(this._startMsgTimer);
    this._startMsgTimer = setTimeout(() => {
      el.classList.add('hidden');
      el.classList.remove('soft');
    }, 4500);
  }

  showFatal(text) {
    const el = document.getElementById('boot-error');
    if (!el) return;
    el.textContent = text;
    el.classList.remove('hidden', 'soft');
  }

  // ---------- Renderloop ----------

  frame(ts) {
    requestAnimationFrame(this._frame);
    const dt = this._lastTs ? Math.min(0.1, Math.max(0, (ts - this._lastTs) / 1000)) : 0;
    this._lastTs = ts;

    if (this.screen !== 'game' || !this.state) return;
    const s = this.state;
    const now = performance.now();

    // Handelsfenster: Spiel pausiert automatisch, sobald die Karawane eingetroffen ist
    if (this.ui.modal === 'trade' && !this.modalHold && s.caravan?.phase === 'trading') {
      this.modalHold = true;
    }
    const effSpeed = this.modalHold ? 0 : this.speed;

    // Tastatur-Kamerabewegung
    if (!this.ui.modal && this.keys.size) {
      let vx = 0;
      let vy = 0;
      if (this.keys.has('arrowleft')) vx -= 1;
      if (this.keys.has('arrowright')) vx += 1;
      if (this.keys.has('arrowup')) vy -= 1;
      if (this.keys.has('arrowdown')) vy += 1;
      if (vx || vy) {
        const len = Math.hypot(vx, vy) || 1;
        const dist = (PAN_SPEED * dt) / len;
        this.renderer.panByPixels(-vx * dist, -vy * dist);
        this.markCameraMoved();
      }
    }

    if (effSpeed > 0) {
      advance(s, dt, effSpeed);
    }

    this.drainFeed();

    // Audio-Umgebung
    this._setAmbientAudio(false);
    if (now - this._birdTimer > 1300) {
      this._birdTimer = now;
      this.audio.tickBirds();
    }

    // Autosave
    if (now - this._lastAuto > AUTOSAVE_INTERVAL || (this._autosaveDirty && !this._autoTimer && now - this._lastAuto > 6000)) {
      this._autosaveDirty = false;
      this._lastAuto = now;
      saveGame(s, 'auto');
    }

    this.renderer.render(s, ts / 1000, this.ui.getView());
    this.ui.updateLive();
  }

  markCameraMoved() {
    const s = this.state;
    if (!s) return;
    if (!s.stats.cameraMoved) {
      s.stats.cameraMoved = true;
      checkProgress(s);
    }
  }

  isDragging() {
    return this.dragging;
  }

  // ---------- Canvas-Eingaben (Maus, Touch, Stift) ----------

  _bindCanvas() {
    const canvas = document.getElementById('game-canvas');

    canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (this.screen !== 'game' || this.ui.modal) return;
      if (this.ui.buildType) {
        this.audio.play('click');
        this.ui.cancelBuild();
      } else if (this.ui.selectedId) {
        this.ui.closeInfo();
      }
    });

    canvas.addEventListener('wheel', (e) => {
      if (this.screen !== 'game' || !this.state) return;
      if (this.ui.modal) return;
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 240 : 1;
      const factor = Math.exp(-e.deltaY * unit * 0.0013);
      this.renderer.zoomAtScreen(e.clientX, e.clientY, clamp(factor, 0.75, 1.35));
      if (this.ui.buildType && this.ui.lastPointerType === 'mouse') this.ui.refreshHoverFromPointer();
      this.markCameraMoved();
    }, { passive: false });

    canvas.addEventListener('pointerdown', (e) => {
      if (this.screen !== 'game' || this.ui.modal) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      this.audio.unlock();
      try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 1) {
        this.pointerDownInfo = {
          id: e.pointerId, x: e.clientX, y: e.clientY, lastX: e.clientX, lastY: e.clientY,
          moved: false, t: performance.now(), type: e.pointerType,
        };
        this.dragging = false;
      } else if (this.pointers.size === 2) {
        this._startPinch();
      }
    });

    canvas.addEventListener('pointermove', (e) => {
      if (this.screen !== 'game' || !this.state) return;
      const p = this.pointers.get(e.pointerId);
      if (!p) {
        // Nur schweben (Maus)
        if (e.pointerType === 'mouse' && !this.ui.modal) this.ui.handleHover(e.clientX, e.clientY);
        return;
      }
      p.x = e.clientX;
      p.y = e.clientY;

      if (this.pointers.size >= 2) {
        this._movePinch();
        this.markCameraMoved();
        return;
      }

      const info = this.pointerDownInfo;
      if (!info || info.id !== e.pointerId) return;
      const totalDx = e.clientX - info.x;
      const totalDy = e.clientY - info.y;
      if (!info.moved && Math.hypot(totalDx, totalDy) > DRAG_THRESHOLD) {
        info.moved = true;
        this.dragging = true;
        canvas.classList.add('is-dragging');
        if (this.ui.buildType) this.ui.clearPreview();
      }
      if (info.moved) {
        const dx = e.clientX - info.lastX;
        const dy = e.clientY - info.lastY;
        this.renderer.panByPixels(dx, dy);
        info.lastX = e.clientX;
        info.lastY = e.clientY;
        this.markCameraMoved();
      }
    });

    const endPointer = (e, cancelled = false) => {
      if (!this.pointers.has(e.pointerId)) return;
      this.pointers.delete(e.pointerId);
      try { canvas.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
      const info = this.pointerDownInfo;
      if (this.pointers.size === 1) {
        // Pinch beendet: verbleibenden Finger weiter als Ziehen behandeln
        const [id, p] = [...this.pointers.entries()][0];
        this.pinch = null;
        this.pointerDownInfo = {
          id, x: p.x, y: p.y, lastX: p.x, lastY: p.y, moved: true, t: performance.now(), type: e.pointerType,
        };
        this.dragging = true;
        return;
      }
      if (this.pointers.size > 1) return;
      this.pinch = null;
      this.dragging = false;
      canvas.classList.remove('is-dragging');
      this.pointerDownInfo = null;
      if (cancelled || !info || info.id !== e.pointerId) return;
      if (this.ui.modal) return;
      if (!info.moved) {
        this.ui.handleTap(e.clientX, e.clientY, { touch: info.type !== 'mouse' });
      } else if (this.ui.buildType && info.type === 'mouse') {
        this.ui.refreshHoverFromPointer();
      }
    };

    canvas.addEventListener('pointerup', (e) => endPointer(e, false));
    canvas.addEventListener('pointercancel', (e) => endPointer(e, true));
    canvas.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse' && !this.pointers.has(e.pointerId) && this.ui.buildType) {
        this.ui.clearPreview();
      }
    });
  }

  _startPinch() {
    const pts = [...this.pointers.values()];
    const [a, b] = pts;
    this.pinch = {
      dist: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)),
      midX: (a.x + b.x) / 2,
      midY: (a.y + b.y) / 2,
    };
    if (this.ui.buildType) this.ui.clearPreview();
  }

  _movePinch() {
    if (this.pointers.size < 2) return;
    const pts = [...this.pointers.values()];
    const [a, b] = pts;
    const dist = Math.max(10, Math.hypot(a.x - b.x, a.y - b.y));
    const midX = (a.x + b.x) / 2;
    const midY = (a.y + b.y) / 2;
    if (!this.pinch) {
      this._startPinch();
      return;
    }
    const ratio = clamp(dist / this.pinch.dist, 0.7, 1.4);
    this.renderer.zoomAtScreen(midX, midY, ratio);
    this.renderer.panByPixels(midX - this.pinch.midX, midY - this.pinch.midY);
    this.pinch = { dist, midX, midY };
  }

  // ---------- Tastatur & Fensterereignisse ----------

  _bindGlobal() {
    window.addEventListener('keydown', (e) => this.onKeyDown(e));
    window.addEventListener('keyup', (e) => {
      const k = keyName(e);
      this.keys.delete(k);
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.pointers.clear();
      this.dragging = false;
      document.getElementById('game-canvas')?.classList.remove('is-dragging');
    });

    window.addEventListener('resize', () => {
      this.renderer.resize();
      if (this.attract && this.screen === 'start') this.attract.resize();
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.screen === 'game') this.autosave('now');
      this._lastTs = 0;
    });
    window.addEventListener('pagehide', () => {
      if (this.screen === 'game') this.autosave('now');
    });
    window.addEventListener('beforeunload', () => {
      if (this.screen === 'game') this.autosave('now');
    });
  }

  _trapModalFocus(e) {
    const card = document.getElementById('modal-card');
    if (!card) return;
    const focusables = [...card.querySelectorAll('button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])')]
      .filter((el) => el.offsetParent !== null || el === document.activeElement);
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === first || !card.contains(active))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (active === last || !card.contains(active))) {
      e.preventDefault();
      first.focus();
    }
  }

  onKeyDown(e) {
    const key = keyName(e);
    const inModal = !!this.ui.modal;

    if (inModal) {
      if (key === 'escape') {
        e.preventDefault();
        this.audio.play('click');
        this.closeModal();
      } else if (key === 'tab') {
        this._trapModalFocus(e);
      }
      return;
    }

    if (this.screen === 'start') {
      if (key === 'escape' && !document.getElementById('new-game-panel')?.classList.contains('hidden')) {
        this.ui.closeNewGamePanel();
      }
      return;
    }
    if (this.screen !== 'game' || !this.state) return;
    if (isTextTarget(e.target)) return;

    const mod = e.ctrlKey || e.metaKey;
    if (mod) {
      if (key === 'z') {
        e.preventDefault();
        this.ui.doUndo();
      }
      return;
    }
    if (e.altKey) return;

    // Bewegungstasten werden im Frame fortlaufend angewendet
    if (key === 'arrowleft' || key === 'arrowright' || key === 'arrowup' || key === 'arrowdown' || key === 'w' || key === 'a' || key === 's' || key === 'd') {
      e.preventDefault();
      this.keys.add(key === 'w' ? 'arrowup' : key === 'a' ? 'arrowleft' : key === 's' ? 'arrowdown' : key === 'd' ? 'arrowright' : key);
      return;
    }

    switch (key) {
      case ' ':
        e.preventDefault();
        this.toggleSpeedPause();
        break;
      case '1': this.setSpeed(1); break;
      case '2': this.setSpeed(2); break;
      case '3': this.setSpeed(3); break;
      case 'b':
        e.preventDefault();
        this.audio.unlock();
        this.ui.toggleBuildPanel();
        break;
      case 'q':
        this.audio.unlock();
        this.audio.play('click');
        this.ui.toggleOverlayWater();
        break;
      case 'g': this.audio.unlock(); this.audio.play('click'); this.openModal('goals', { tab: 'goals' }); break;
      case 't': this.audio.unlock(); this.audio.play('click'); this.openModal('tech'); break;
      case 'h': this.audio.unlock(); this.audio.play('click'); this.openModal('trade'); break;
      case 'e': this.audio.unlock(); this.audio.play('click'); this.openModal('achievements'); break;
      case 'm': this.audio.unlock(); this.audio.play('click'); this.openModal('menu'); break;
      case 'escape':
        e.preventDefault();
        if (this.ui.buildType) { this.audio.play('click'); this.ui.cancelBuild(); }
        else if (this.ui.selectedId) { this.audio.play('click'); this.ui.closeInfo(); }
        else if (this.ui.isDrawer() && this.ui.buildOpen) this.ui.closeBuildPanel();
        else { this.audio.unlock(); this.audio.play('click'); this.openModal('menu'); }
        break;
      case 'delete':
        if (this.ui.selectedId) {
          e.preventDefault();
          const panel = document.getElementById('info-panel');
          const confirmBtn = panel?.querySelector('[data-action="demolish-confirm"]');
          const armBtn = panel?.querySelector('[data-action="demolish"]');
          (confirmBtn || armBtn)?.click();
        }
        break;
      case '+':
      case '=': {
        const r = this.renderer;
        const rect = r.canvas.getBoundingClientRect();
        r.zoomAtScreen(rect.left + r.vw / 2, rect.top + r.vh / 2, 1.16);
        this.markCameraMoved();
        if (this.ui.buildType) this.ui.refreshHoverFromPointer();
        break;
      }
      case '-':
      case '_': {
        const r = this.renderer;
        const rect = r.canvas.getBoundingClientRect();
        r.zoomAtScreen(rect.left + r.vw / 2, rect.top + r.vh / 2, 1 / 1.16);
        this.markCameraMoved();
        if (this.ui.buildType) this.ui.refreshHoverFromPointer();
        break;
      }
      case 'home': {
        e.preventDefault();
        const offsetX = !this.ui.isDrawer() && this.ui.buildOpen ? 150 : 0;
        this.renderer.focusOasis(this.state, { initial: true, offsetX });
        this.markCameraMoved();
        if (this.ui.buildType) this.ui.refreshHoverFromPointer();
        break;
      }
      case 'f': {
        this.renderer.fitMap();
        this.markCameraMoved();
        if (this.ui.buildType) this.ui.refreshHoverFromPointer();
        break;
      }
      default:
        break;
    }
  }
}

function keyName(e) {
  if (e.key === ' ' || e.code === 'Space') return ' ';
  if (e.key.length === 1) return e.key.toLowerCase();
  return e.key.toLowerCase();
}

function listHasSlot(slot) {
  return loadGame(slot).ok;
}

// ---------- Start ----------

function boot() {
  window.__drawPreview = drawMapPreview;
  try {
    window.__oasenwerk = new App();
  } catch (err) {
    const el = document.getElementById('boot-error');
    if (el) {
      el.textContent = `OASENWERK konnte nicht gestartet werden: ${err?.message ?? err}`;
      el.classList.remove('hidden', 'soft');
    }
    // Fehler nicht verschlucken
    console.error(err);
  }
}

boot();
