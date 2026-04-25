/**
 * phases/mood.js
 * Valence-Arousal coordinate picker.
 *
 * The picker is a 2D affine grid: client coordinates are mapped to the
 * normalised [-1, 1]² space via a linear transform derived from the grid's
 * bounding rect. The marker drives:
 *   - a coordinate readout
 *   - a quadrant label
 *   - the global ambient HSL (--mood-hue / --mood-sat / --mood-light)
 *
 * Pointer Events handle mouse + touch + pen uniformly.  Keyboard nudges
 * (arrow keys) make it accessible.
 */

import { EVENTS, MOOD_TAGS } from '../config.js';
import { moodToHSL, quadrantOf, buildPickerField } from '../color.js';
import { haptics } from '../haptics.js';

let abortController = null;
let coords = { v: 0, a: 0 };
let selectedTags = new Set();

const $ = (id) => document.getElementById(id);

function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }

/** Convert a clientX/clientY to normalised valence/arousal in [-1, 1]. */
function clientToCoords(grid, clientX, clientY) {
  const rect = grid.getBoundingClientRect();
  const px = (clientX - rect.left) / rect.width;   // 0..1
  const py = (clientY - rect.top)  / rect.height;  // 0..1
  // Valence: 0 → unpleasant (-1), 1 → pleasant (+1)
  const v = clamp(px * 2 - 1, -1, 1);
  // Arousal: 0 (top) → tense (+1), 1 (bottom) → sleepy (-1)
  const a = clamp(1 - py * 2, -1, 1);
  return { v, a };
}

function updateMarker(v, a) {
  const grid = $('mood-grid');
  const marker = $('mood-marker');
  if (!grid || !marker) return;

  // Position marker via percentage so it tracks with grid resize.
  const left = ((v + 1) / 2) * 100;
  const top  = ((1 - a) / 2) * 100;
  marker.style.left = `${left}%`;
  marker.style.top  = `${top}%`;

  // Update readouts.
  $('mood-valence').textContent = v.toFixed(2);
  $('mood-arousal').textContent = a.toFixed(2);
  $('mood-quadrant').textContent = quadrantOf(v, a);

  // Update ambient HSL.
  const { hue, sat, light } = moodToHSL(v, a);
  const root = document.documentElement;
  root.style.setProperty('--mood-hue', hue.toFixed(1));
  root.style.setProperty('--mood-sat', `${sat}%`);
  root.style.setProperty('--mood-light', `${light}%`);

  coords = { v, a };
}

function attachPointer(grid) {
  let dragging = false;

  const onDown = (e) => {
    dragging = true;
    grid.setPointerCapture?.(e.pointerId);
    const { v, a } = clientToCoords(grid, e.clientX, e.clientY);
    updateMarker(v, a);
    e.preventDefault();
  };
  const onMove = (e) => {
    if (!dragging) return;
    const { v, a } = clientToCoords(grid, e.clientX, e.clientY);
    updateMarker(v, a);
  };
  const onUp = (e) => {
    if (!dragging) return;
    dragging = false;
    grid.releasePointerCapture?.(e.pointerId);
    haptics.phaseTick();
  };

  grid.addEventListener('pointerdown', onDown, { signal: abortController.signal });
  grid.addEventListener('pointermove', onMove, { signal: abortController.signal });
  grid.addEventListener('pointerup', onUp, { signal: abortController.signal });
  grid.addEventListener('pointercancel', onUp, { signal: abortController.signal });
}

function attachKeyboard(grid) {
  const STEP = 0.05;
  grid.addEventListener('keydown', (e) => {
    let { v, a } = coords;
    let handled = true;
    switch (e.key) {
      case 'ArrowLeft':  v -= STEP; break;
      case 'ArrowRight': v += STEP; break;
      case 'ArrowUp':    a += STEP; break;
      case 'ArrowDown':  a -= STEP; break;
      case 'Home':       v = a = 0; break;
      case 'Enter':      confirm(); return;
      default: handled = false;
    }
    if (handled) {
      e.preventDefault();
      updateMarker(clamp(v, -1, 1), clamp(a, -1, 1));
    }
  }, { signal: abortController.signal });
}

let confirm;

function renderTags() {
  const host = $('mood-tags');
  if (!host) return;
  host.innerHTML = MOOD_TAGS.map((t) => `
    <button
      type="button"
      class="mood-tag"
      data-tag="${t.id}"
      aria-pressed="false"
    >${t.label}</button>
  `).join('');
  host.querySelectorAll('.mood-tag').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.tag;
      if (selectedTags.has(id)) {
        selectedTags.delete(id);
        btn.setAttribute('aria-pressed', 'false');
        btn.classList.remove('mood-tag--on');
      } else {
        selectedTags.add(id);
        btn.setAttribute('aria-pressed', 'true');
        btn.classList.add('mood-tag--on');
      }
      haptics.phaseTick();
    }, { signal: abortController.signal });
  });
}

export function enter(fsm) {
  abortController = new AbortController();
  const grid = $('mood-grid');
  if (!grid) return;

  // Paint the smooth four-quadrant HSL field as the picker's background.
  grid.style.setProperty('--picker-field', buildPickerField());

  // Reset to centre each session.
  selectedTags = new Set();
  updateMarker(0, 0);
  renderTags();

  attachPointer(grid);
  attachKeyboard(grid);

  confirm = () => {
    fsm.context.mood = {
      ...coords,
      quadrant: quadrantOf(coords.v, coords.a),
      tags: Array.from(selectedTags),
    };
    haptics.confirm();
    fsm.send(EVENTS.MOOD_CONFIRMED);
  };
  $('mood-confirm')?.addEventListener('click', confirm, { signal: abortController.signal });

  // Move keyboard focus to the picker for instant nudging.
  setTimeout(() => grid.focus({ preventScroll: true }), 60);
}

export function exit() {
  abortController?.abort();
  abortController = null;
  confirm = null;
}
