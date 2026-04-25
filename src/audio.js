/**
 * audio.js
 * Tiny Web Audio API chime generator. Lazy-initialised because most browsers
 * require AudioContext to be created after a user gesture.
 */

let ctx = null;

function getCtx() {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
  }
  // Resume if it was auto-suspended.
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

/**
 * Soft sine bell.
 * @param {number} freq Hz
 * @param {number} duration seconds
 * @param {number} volume 0..1
 */
export function chime(freq = 528, duration = 0.7, volume = 0.18) {
  const c = getCtx();
  if (!c) return;
  const t = c.currentTime;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = 'sine';
  osc.frequency.value = freq;
  // Subtle harmonic for warmth.
  const osc2 = c.createOscillator();
  osc2.type = 'sine';
  osc2.frequency.value = freq * 2;
  const gain2 = c.createGain();
  gain2.gain.value = 0.18;

  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(volume, t + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);

  osc.connect(gain).connect(c.destination);
  osc2.connect(gain2).connect(gain);
  osc.start(t);
  osc2.start(t);
  osc.stop(t + duration + 0.05);
  osc2.stop(t + duration + 0.05);
}

/** Phase-specific cues — different tones for inhale/hold/exhale. */
export const cues = {
  inhale: () => chime(528, 0.55, 0.14),
  hold:   () => chime(396, 0.45, 0.10),
  exhale: () => chime(330, 0.85, 0.16),
  rest:   () => chime(264, 0.40, 0.08),
  confirm:() => chime(660, 0.40, 0.18),
  bloom:  () => { chime(528, 0.6, 0.18); setTimeout(() => chime(792, 0.6, 0.14), 220); },
};
