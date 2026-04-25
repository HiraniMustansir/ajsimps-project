/**
 * phases/journal.js
 * Brief reflection field with a soft character limit.
 * Soft = past `softLimit` we tint the counter, but do not block typing
 *        until we hit the textarea's hard `maxlength`.
 */

import { EVENTS, JOURNAL } from '../config.js';
import { haptics } from '../haptics.js';

let abortController = null;

const $ = (id) => document.getElementById(id);

function pickPrompt() {
  const list = JOURNAL.prompts;
  return list[Math.floor(Math.random() * list.length)];
}

function updateCounter(textarea) {
  const counter = $('journal-counter');
  if (!counter) return;
  const len = textarea.value.length;
  counter.textContent = `${len} / ${JOURNAL.softLimit}`;
  counter.classList.toggle('counter--soft-over', len > JOURNAL.softLimit);
}

export function enter(fsm) {
  abortController = new AbortController();
  const textarea = $('journal-text');
  const prompt = $('journal-prompt');
  const submit = $('journal-complete');

  if (!textarea || !submit) return;

  textarea.value = '';
  if (prompt) prompt.textContent = pickPrompt();
  updateCounter(textarea);

  textarea.addEventListener('input', () => updateCounter(textarea), {
    signal: abortController.signal,
  });

  const onSubmit = () => {
    fsm.context.journal = textarea.value.trim();
    haptics.confirm();
    fsm.send(EVENTS.JOURNAL_DONE);
  };
  submit.addEventListener('click', onSubmit, { signal: abortController.signal });

  // Cmd/Ctrl+Enter shortcut.
  textarea.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') onSubmit();
  }, { signal: abortController.signal });

  // Defer focus so the phase transition has time to settle.
  setTimeout(() => textarea.focus({ preventScroll: true }), 80);
}

export function exit() {
  abortController?.abort();
  abortController = null;
}
