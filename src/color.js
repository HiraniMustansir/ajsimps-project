/**
 * color.js
 * HSL interpolation engine for the valence/arousal field.
 *
 * Naively bilerping hue is broken — interpolating from 350° to 10° through
 * the linear midpoint produces 180° (cyan) instead of 0° (red). We avoid
 * this by mapping each hue to a unit vector on the colour wheel,
 * bilinearly interpolating the vectors, then converting back via atan2.
 * That gives a continuously differentiable hue field across all four
 * quadrants — no banding, no jumps at axis crossings.
 */

import { HUE_ANCHORS, QUADRANTS } from './config.js';

const TAU = Math.PI * 2;

function hueToVec(deg) {
  const r = (deg * Math.PI) / 180;
  return [Math.cos(r), Math.sin(r)];
}

function vecToHue([x, y]) {
  let h = (Math.atan2(y, x) * 180) / Math.PI;
  if (h < 0) h += 360;
  return h;
}

function lerp(a, b, t) { return a + (b - a) * t; }
function lerpVec(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t)]; }
function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }

/**
 * Map (valence, arousal) ∈ [-1, 1] to an HSL string.
 * Returns { hue, sat, light, css }.
 */
export function moodToHSL(valence, arousal) {
  const v = clamp(valence, -1, 1);
  const a = clamp(arousal, -1, 1);

  // u, w ∈ [0, 1]
  const u = (v + 1) / 2;
  const w = (a + 1) / 2;

  const vQ1 = hueToVec(HUE_ANCHORS.q1);
  const vQ2 = hueToVec(HUE_ANCHORS.q2);
  const vQ3 = hueToVec(HUE_ANCHORS.q3);
  const vQ4 = hueToVec(HUE_ANCHORS.q4);

  // Bilinear interpolation in vector space (top row = high arousal).
  const top = lerpVec(vQ2, vQ1, u);     // unpleasant→pleasant at high arousal
  const bot = lerpVec(vQ3, vQ4, u);     // unpleasant→pleasant at low arousal
  const mix = lerpVec(bot, top, w);     // sleepy→tense

  const hue = vecToHue(mix);

  // Saturation rises with magnitude (distance from origin) so the
  // centre stays muted and the corners sing.
  const mag = Math.min(1, Math.hypot(v, a));
  const sat = Math.round(lerp(28, 78, mag));

  // Lightness dips slightly as arousal climbs — high-arousal feels darker /
  // more saturated, low-arousal feels airier. Kept in a narrow band to
  // prevent banding on smooth gradients.
  const light = Math.round(lerp(58, 42, w));

  const css = `hsl(${hue.toFixed(1)} ${sat}% ${light}%)`;
  return { hue, sat, light, css };
}

/**
 * Convenience: apply a smoothed multi-stop radial gradient to an element
 * to use as the picker's background colour field. Re-rendering an actual
 * gradient avoids stepping artefacts more reliably than a single solid fill.
 */
export function buildPickerField() {
  const c1 = moodToHSL(-1,  1).css; // top-left
  const c2 = moodToHSL( 1,  1).css; // top-right
  const c3 = moodToHSL(-1, -1).css; // bottom-left
  const c4 = moodToHSL( 1, -1).css; // bottom-right
  // Four corner radial gradients overlay to a smooth bilinear field.
  return [
    `radial-gradient(circle at 0% 0%, ${c1} 0%, transparent 70%)`,
    `radial-gradient(circle at 100% 0%, ${c2} 0%, transparent 70%)`,
    `radial-gradient(circle at 0% 100%, ${c3} 0%, transparent 70%)`,
    `radial-gradient(circle at 100% 100%, ${c4} 0%, transparent 70%)`,
  ].join(', ');
}

/**
 * Quadrant label for a coordinate.
 */
export function quadrantOf(valence, arousal) {
  if (Math.hypot(valence, arousal) < QUADRANTS.centerThreshold) return QUADRANTS.centered;
  if (valence >= 0 && arousal >= 0) return QUADRANTS.q1;
  if (valence <  0 && arousal >= 0) return QUADRANTS.q2;
  if (valence <  0 && arousal <  0) return QUADRANTS.q3;
  return QUADRANTS.q4;
}
