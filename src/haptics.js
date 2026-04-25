/**
 * haptics.js
 * Thin wrapper over the Vibration API. Silently degrades on unsupported
 * devices and respects `prefers-reduced-motion` (which on most platforms
 * is the closest available proxy for "fewer non-essential effects") plus
 * the user's explicit haptics setting.
 */

import { getSettings } from './settings.js';

const reducedMotion = () =>
  typeof matchMedia !== 'undefined' &&
  matchMedia('(prefers-reduced-motion: reduce)').matches;

function vibrate(pattern) {
  if (typeof navigator === 'undefined') return false;
  if (typeof navigator.vibrate !== 'function') return false;
  if (reducedMotion()) return false;
  if (!getSettings().haptics) return false;
  try {
    return navigator.vibrate(pattern);
  } catch {
    return false;
  }
}

export const haptics = {
  /** Tiny tick on phase transition (inhale → hold etc.). */
  phaseTick: () => vibrate(18),
  /** Confirmation pulse when the user commits a choice. */
  confirm: () => vibrate([14, 40, 22]),
  /** End-of-session bloom. */
  bloom: () => vibrate([20, 60, 20, 60, 30]),
};
