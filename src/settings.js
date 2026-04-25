/**
 * settings.js
 * User preferences persisted in localStorage. Subscribers re-render when
 * any value changes so settings stay in sync across the UI.
 */

const KEY = 'stillpoint.settings.v1';

export const DEFAULTS = Object.freeze({
  theme: 'midnight',           // 'midnight' | 'dawn' | 'forest' | 'slate'
  breathPreset: 'calming',     // 'calming' | 'box' | 'sleep' | 'energize'
  cycles: 4,                   // 2 | 4 | 6
  sound: false,                // chime on breath transitions
  haptics: true,               // navigator.vibrate
  showInsights: true,
  showHeatmap: true,
});

function read() {
  if (typeof localStorage === 'undefined') return { ...DEFAULTS };
  try {
    const raw = localStorage.getItem(KEY);
    return { ...DEFAULTS, ...(raw ? JSON.parse(raw) : {}) };
  } catch {
    return { ...DEFAULTS };
  }
}

function write(s) {
  if (typeof localStorage === 'undefined') return;
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* quota */ }
}

let current = read();
const subs = new Set();

export function getSettings() { return { ...current }; }

export function updateSettings(patch) {
  current = { ...current, ...patch };
  write(current);
  subs.forEach((fn) => { try { fn(current); } catch { /* ignore */ } });
}

export function resetSettings() {
  current = { ...DEFAULTS };
  write(current);
  subs.forEach((fn) => fn(current));
}

export function subscribeSettings(fn) {
  subs.add(fn);
  fn(current);
  return () => subs.delete(fn);
}
