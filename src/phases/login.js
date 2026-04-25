/**
 * phases/login.js
 * Lightweight gate: optional display name, plus a "skip" affordance.
 * No real authentication — this is a single-user local app — but it gives
 * the session a sense of arrival and lets the IDLE screen greet by name.
 */

import { EVENTS } from '../config.js';
import { setUser } from '../storage.js';
import { haptics } from '../haptics.js';

let abortController = null;

const $ = (id) => document.getElementById(id);

function commit(fsm, mode, name) {
  setUser({ name, mode });
  haptics.confirm();
  fsm.send(EVENTS.LOGIN_DONE);
}

export function enter(fsm) {
  abortController = new AbortController();

  const form = $('login-form');
  const nameInput = $('login-name');
  const skipBtn = $('login-skip');

  if (nameInput) nameInput.value = '';

  // Submit (Enter or Continue button) → authed.
  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = (nameInput?.value || '').trim();
    commit(fsm, name ? 'authed' : 'guest', name);
  }, { signal: abortController.signal });

  // Skip → guest mode (no name).
  skipBtn?.addEventListener('click', () => {
    commit(fsm, 'guest', '');
  }, { signal: abortController.signal });

  // Auto-focus the name input for fast typing.
  setTimeout(() => nameInput?.focus({ preventScroll: true }), 80);
}

export function exit() {
  abortController?.abort();
  abortController = null;
}
