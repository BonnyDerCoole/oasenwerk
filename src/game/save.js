// Speichern, Laden, Exportieren, Importieren (localStorage + JSON)

import { SAVE_VERSION, SAVE_PREFIX, formatDate } from './constants.js';
import { serializeState, hydrateState, summaryOf } from './state.js';

export const SAVE_SLOTS = ['auto', 1, 2, 3];
export const SLOT_LABELS = { auto: 'Automatisch', 1: 'Platz 1', 2: 'Platz 2', 3: 'Platz 3' };
const SETTINGS_KEY = `${SAVE_PREFIX}settings`;

function storageOrDefault(storage) {
  if (storage) return storage;
  try {
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch { /* ignore */ }
  return null;
}

export function slotKey(slot) {
  return `${SAVE_PREFIX}slot:${slot}`;
}

function makeMeta(state) {
  const summary = summaryOf(state);
  return {
    ...summary,
    dateLabel: formatDate(state.time.total),
    mapName: state.mapName,
    savedAt: Date.now(),
  };
}

export function saveGame(state, slot, storage) {
  const store = storageOrDefault(storage);
  if (!store) return { ok: false, error: 'Kein Speicher verfügbar.' };
  try {
    const payload = {
      app: 'oasenwerk',
      version: SAVE_VERSION,
      savedAt: Date.now(),
      meta: makeMeta(state),
      state: serializeState(state),
    };
    store.setItem(slotKey(slot), JSON.stringify(payload));
    return { ok: true, meta: payload.meta };
  } catch (err) {
    return { ok: false, error: 'Speichern fehlgeschlagen. Der Browser-Speicher ist möglicherweise voll.' };
  }
}

export function deleteSave(slot, storage) {
  const store = storageOrDefault(storage);
  if (!store) return { ok: false, error: 'Kein Speicher verfügbar.' };
  try {
    store.removeItem(slotKey(slot));
    return { ok: true };
  } catch {
    return { ok: false, error: 'Löschen fehlgeschlagen.' };
  }
}

export function listSaves(storage) {
  const store = storageOrDefault(storage);
  const result = [];
  for (const slot of SAVE_SLOTS) {
    let entry = { slot, label: SLOT_LABELS[slot], empty: true, meta: null };
    if (store) {
      try {
        const raw = store.getItem(slotKey(slot));
        if (raw) {
          const payload = JSON.parse(raw);
          if (payload && payload.state && payload.meta) {
            entry = { slot, label: SLOT_LABELS[slot], empty: false, meta: payload.meta, savedAt: payload.savedAt ?? payload.meta.savedAt };
          }
        }
      } catch { /* beschädigter Eintrag wird als leer behandelt */ }
    }
    result.push(entry);
  }
  return result;
}

export function loadGame(slot, storage) {
  const store = storageOrDefault(storage);
  if (!store) return { ok: false, error: 'Kein Speicher verfügbar.' };
  let raw;
  try { raw = store.getItem(slotKey(slot)); } catch { return { ok: false, error: 'Speicher nicht lesbar.' }; }
  if (!raw) return { ok: false, error: 'Dieser Spielstand ist leer.' };
  let payload;
  try { payload = JSON.parse(raw); } catch { return { ok: false, error: 'Der Spielstand ist beschädigt.' }; }
  if (!payload || typeof payload !== 'object') return { ok: false, error: 'Der Spielstand ist beschädigt.' };
  if (payload.version && payload.version > SAVE_VERSION) return { ok: false, error: 'Dieser Spielstand stammt aus einer neueren Version.' };
  try {
    const state = hydrateState(payload.state ?? payload);
    return { ok: true, state, meta: payload.meta ?? makeMeta(state) };
  } catch (err) {
    return { ok: false, error: `Spielstand konnte nicht geladen werden: ${err.message}` };
  }
}

export function buildExport(state) {
  return JSON.stringify({
    app: 'oasenwerk',
    version: SAVE_VERSION,
    exportedAt: new Date().toISOString(),
    meta: makeMeta(state),
    state: serializeState(state),
  }, null, 2);
}

export function parseImport(text) {
  let payload;
  try { payload = JSON.parse(text); } catch { return { ok: false, error: 'Die Datei enthält kein gültiges JSON.' }; }
  if (!payload || typeof payload !== 'object') return { ok: false, error: 'Die Datei enthält keinen Spielstand.' };
  if (payload.app && payload.app !== 'oasenwerk') return { ok: false, error: 'Das ist kein OASENWERK-Spielstand.' };
  if (payload.version && payload.version > SAVE_VERSION) return { ok: false, error: 'Der Spielstand stammt aus einer neueren Version.' };
  const raw = payload.state ?? payload;
  if (!raw || !raw.map || !Array.isArray(raw.buildings)) return { ok: false, error: 'Die Datei enthält keinen gültigen OASENWERK-Spielstand.' };
  try {
    const state = hydrateState(raw);
    return { ok: true, state };
  } catch (err) {
    return { ok: false, error: `Import fehlgeschlagen: ${err.message}` };
  }
}

export function downloadExport(state) {
  if (typeof document === 'undefined') return false;
  try {
    const blob = new Blob([buildExport(state)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const summary = summaryOf(state);
    a.href = url;
    a.download = `oasenwerk-samen${summary.seed}-tag${summary.day}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    return true;
  } catch {
    return false;
  }
}

export function loadSettings(storage) {
  const store = storageOrDefault(storage);
  const defaults = { soundOn: true, volume: 0.65 };
  if (!store) return defaults;
  try {
    const raw = store.getItem(SETTINGS_KEY);
    if (!raw) return defaults;
    const obj = JSON.parse(raw);
    return {
      soundOn: obj.soundOn !== false,
      volume: Math.min(1, Math.max(0, Number(obj.volume ?? 0.65))),
    };
  } catch { return defaults; }
}

export function saveSettings(settings, storage) {
  const store = storageOrDefault(storage);
  if (!store) return;
  try { store.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch { /* ignore */ }
}

export function mostRecentSave(storage) {
  const saves = listSaves(storage).filter((s) => !s.empty);
  if (!saves.length) return null;
  // Autosave bevorzugen, wenn vorhanden und nicht älter als der neueste manuelle Spielstand
  saves.sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0));
  return saves[0];
}
