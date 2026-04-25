/**
 * storage.js
 * Persistence layer over localStorage.
 *
 * Session record:
 *   { id, ts, valence, arousal, quadrant, journal }
 *
 * The store enforces a sliding 7-day window and computes a streak based on
 * consecutive calendar days with at least one completed session.
 */

import { HISTORY, AFFIRMATIONS } from './config.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const USER_KEY = 'stillpoint.user.v1';

function safeParse(raw, fallback) {
  try {
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function read() {
  if (typeof localStorage === 'undefined') return [];
  return safeParse(localStorage.getItem(HISTORY.storageKey), []);
}

function write(sessions) {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(HISTORY.storageKey, JSON.stringify(sessions));
}

/** Calendar-day key in local time, e.g. 2026-04-25 */
export function dayKey(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Returns sessions trimmed to the last `HISTORY.days` calendar days. */
export function getSessions() {
  const cutoff = Date.now() - HISTORY.days * DAY_MS;
  return read().filter((s) => s.ts >= cutoff).sort((a, b) => a.ts - b.ts);
}

/** Returns ALL stored sessions (for the journal drawer). */
export function getAllSessions() {
  return read().sort((a, b) => b.ts - a.ts);
}

export function addSession(session) {
  const all = read();
  all.push(session);
  // Cap to ~90 days of raw storage to keep localStorage light.
  const cutoff = Date.now() - 90 * DAY_MS;
  const trimmed = all.filter((s) => s.ts >= cutoff);
  write(trimmed);
}

export function clearAll() {
  if (typeof localStorage === 'undefined') return;
  localStorage.removeItem(HISTORY.storageKey);
  localStorage.removeItem(HISTORY.streakKey);
}

/**
 * Streak = number of consecutive calendar days, ending today (or yesterday
 * if no session today yet), that contain at least one session.
 */
export function getStreak() {
  const all = read();
  if (!all.length) return 0;
  const days = new Set(all.map((s) => dayKey(new Date(s.ts))));
  let streak = 0;
  const cursor = new Date();
  // If no entry today yet, start counting from yesterday so the user does
  // not see "0" mid-day before completing a session.
  if (!days.has(dayKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (days.has(dayKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

/** Deterministic per-day affirmation so the screen does not flicker on re-renders. */
export function getAffirmationFor(date = new Date()) {
  const seed = date.getFullYear() * 1000 + (date.getMonth() + 1) * 31 + date.getDate();
  return AFFIRMATIONS[seed % AFFIRMATIONS.length];
}

/** Returns sessions in the last `days` calendar days (used for heatmap). */
export function getSessionsInLastDays(days) {
  const cutoff = Date.now() - days * DAY_MS;
  return read().filter((s) => s.ts >= cutoff).sort((a, b) => a.ts - b.ts);
}

/* ---------- User auth (lightweight: name + mode) ---------- */

/** Returns { name, mode, ts } or null if no user record. */
export function getUser() {
  if (typeof localStorage === 'undefined') return null;
  return safeParse(localStorage.getItem(USER_KEY), null);
}

/**
 * Save the user. `mode` is 'authed' (signed in with a name) or 'guest' (skipped).
 */
export function setUser({ name = '', mode = 'guest' } = {}) {
  if (typeof localStorage === 'undefined') return;
  const user = { name: String(name).trim().slice(0, 40), mode, ts: Date.now() };
  localStorage.setItem(USER_KEY, JSON.stringify(user));
  return user;
}

/** Clear the user record (sign out). */
export function clearUser() {
  if (typeof localStorage === 'undefined') return;
  localStorage.removeItem(USER_KEY);
}

/** Trigger a JSON download of all stored sessions. */
export function exportJSON() {
  if (typeof document === 'undefined') return;
  const payload = {
    exportedAt: new Date().toISOString(),
    schema: 'stillpoint.v1',
    sessions: read().sort((a, b) => a.ts - b.ts),
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `stillpoint-${dayKey()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
