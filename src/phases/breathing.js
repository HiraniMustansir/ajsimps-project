/**
 * phases/breathing.js
 * Parametric breathing animation FSM (a sub-FSM nested inside BREATHING).
 *
 * The outer FSM enters BREATHING; this module then walks the configured
 * step list (inhale → hold → exhale → rest) for `cycles` iterations,
 * driving CSS custom properties that the SVG morph reads.
 *
 * Reduced-motion: the SVG transform is suppressed (via CSS); we surface a
 * progress bar and an opacity pulse instead, but the cadence is preserved.
 */

import { BREATH_PRESETS, EVENTS } from '../config.js';
import { haptics } from '../haptics.js';
import { getSettings } from '../settings.js';
import { cues } from '../audio.js';

let timer = null;
let progressRaf = null;
let abortController = null;
let activeSteps = [];
let activeCycles = 4;

const $ = (id) => document.getElementById(id);

function reducedMotion() {
  return matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function setSvgTarget(scale, durationMs, easing) {
  const root = document.documentElement;
  root.style.setProperty('--breath-scale', scale);
  root.style.setProperty('--breath-duration', `${durationMs}ms`);
  root.style.setProperty('--breath-easing', easing);
}

function tickProgress(startTs, durationMs) {
  const bar = $('breath-progress');
  if (!bar) return;
  const inner = bar.firstElementChild;
  const step = (now) => {
    const t = Math.min(1, (now - startTs) / durationMs);
    if (inner) inner.style.transform = `scaleX(${t})`;
    bar.setAttribute('aria-valuenow', String(Math.round(t * 100)));
    if (t < 1) progressRaf = requestAnimationFrame(step);
  };
  progressRaf = requestAnimationFrame(step);
}

function clearTimers() {
  if (timer) { clearTimeout(timer); timer = null; }
  if (progressRaf) { cancelAnimationFrame(progressRaf); progressRaf = null; }
}

function runStep(stepIndex, cycle, fsm) {
  if (abortController?.signal.aborted) return;

  const step = activeSteps[stepIndex];
  if (!step) return finish(fsm);

  $('breath-cue').textContent = step.label;
  $('breath-sub').textContent = step.sub;
  $('breath-cycle').textContent = `Cycle ${cycle + 1} of ${activeCycles}`;

  // Drive the SVG transform via CSS variables.
  setSvgTarget(step.scale, step.duration, step.easing);

  // Tag the breath stage with the current phase so CSS can choreograph
  // the human silhouette, particles and arrow cues per step.
  const stage = document.querySelector('.breath-stage');
  if (stage) stage.dataset.breathPhase = step.name;

  // Progress bar that always animates, even with reduced-motion.
  tickProgress(performance.now(), step.duration);

  const { sound, haptics: hapticsOn } = getSettings();
  if (hapticsOn) haptics.phaseTick();
  if (sound && cues[step.name]) cues[step.name]();

  timer = setTimeout(() => {
    const nextStepIndex = stepIndex + 1;
    if (nextStepIndex < activeSteps.length) {
      runStep(nextStepIndex, cycle, fsm);
    } else if (cycle + 1 < activeCycles) {
      runStep(0, cycle + 1, fsm);
    } else {
      finish(fsm);
    }
  }, step.duration);
}

function finish(fsm) {
  clearTimers();
  const { sound, haptics: hapticsOn } = getSettings();
  if (hapticsOn) haptics.confirm();
  if (sound) cues.confirm();
  fsm.send(EVENTS.BREATH_DONE);
}

export function enter(fsm) {
  abortController = new AbortController();

  // Resolve preset + cycles from current settings.
  const settings = getSettings();
  const preset = BREATH_PRESETS[settings.breathPreset] || BREATH_PRESETS.calming;
  activeSteps = preset.steps;
  activeCycles = settings.cycles ?? 4;

  // Reflect reduced-motion preference on body for CSS hooks.
  document.body.dataset.reducedMotion = reducedMotion() ? 'true' : 'false';

  // Skip control.
  const skip = $('breath-skip');
  const onSkip = () => fsm.send(EVENTS.BREATH_DONE);
  skip?.addEventListener('click', onSkip, { signal: abortController.signal });

  // First step.
  runStep(0, 0, fsm);
}

export function exit() {
  clearTimers();
  abortController?.abort();
  abortController = null;
  // Reset CSS vars so re-entering doesn't inherit a stale scale.
  const root = document.documentElement;
  root.style.setProperty('--breath-scale', 0.45);
  root.style.setProperty('--breath-duration', '0ms');
  // Clear the breath-phase tag so the figure returns to its rest pose.
  const stage = document.querySelector('.breath-stage');
  if (stage) delete stage.dataset.breathPhase;
}
