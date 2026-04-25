/**
 * config.js
 * Declarative phase scheduler — every duration atom and qualitative label
 * lives here so the runtime is reconfigurable without touching logic.
 */

export const PHASES = Object.freeze({
  LOGIN: 'LOGIN',
  IDLE: 'IDLE',
  BREATHING: 'BREATHING',
  MOOD_CAPTURE: 'MOOD_CAPTURE',
  JOURNAL: 'JOURNAL',
  SUMMARY: 'SUMMARY',
});

export const EVENTS = Object.freeze({
  LOGIN_DONE: 'LOGIN_DONE',
  SIGN_OUT: 'SIGN_OUT',
  BEGIN: 'BEGIN',
  QUICK: 'QUICK',                  // Skip breathing, jump to mood
  BREATH_DONE: 'BREATH_DONE',
  MOOD_CONFIRMED: 'MOOD_CONFIRMED',
  JOURNAL_DONE: 'JOURNAL_DONE',
  END: 'END',
  RESET: 'RESET',
});

/**
 * Breath schedules. Each preset is a list of { name, label, sub, duration, scale, easing }
 * — a phase scheduler with configurable duration atoms, exactly per spec.
 */
const EASE_IN  = 'cubic-bezier(.32,.04,.18,1)';
const EASE_HLD = 'cubic-bezier(.45,.05,.55,.95)';
const EASE_OUT = 'cubic-bezier(.6,0,.34,1)';

export const BREATH_PRESETS = Object.freeze({
  calming: {
    id: 'calming',
    name: 'Calming',
    description: '4-2-6-1 · everyday decompression',
    steps: [
      { name: 'inhale', label: 'Inhale', sub: 'Through the nose',      duration: 4000, scale: 1.0,  easing: EASE_IN  },
      { name: 'hold',   label: 'Hold',   sub: 'Soft, not held tight',  duration: 2000, scale: 1.0,  easing: EASE_HLD },
      { name: 'exhale', label: 'Exhale', sub: 'Long and slow',         duration: 6000, scale: 0.45, easing: EASE_OUT },
      { name: 'rest',   label: 'Rest',   sub: 'Empty for a beat',      duration: 1000, scale: 0.45, easing: EASE_HLD },
    ],
  },
  box: {
    id: 'box',
    name: 'Box',
    description: '4-4-4-4 · steady focus',
    steps: [
      { name: 'inhale', label: 'Inhale', sub: 'Even and full',         duration: 4000, scale: 1.0,  easing: EASE_IN  },
      { name: 'hold',   label: 'Hold',   sub: 'Open, not braced',      duration: 4000, scale: 1.0,  easing: EASE_HLD },
      { name: 'exhale', label: 'Exhale', sub: 'Even and complete',     duration: 4000, scale: 0.45, easing: EASE_OUT },
      { name: 'rest',   label: 'Rest',   sub: 'Empty and waiting',     duration: 4000, scale: 0.45, easing: EASE_HLD },
    ],
  },
  sleep: {
    id: 'sleep',
    name: '4-7-8',
    description: '4-7-8 · for sleep',
    steps: [
      { name: 'inhale', label: 'Inhale', sub: 'Through the nose',      duration: 4000, scale: 1.0,  easing: EASE_IN  },
      { name: 'hold',   label: 'Hold',   sub: 'Soft suspension',       duration: 7000, scale: 1.0,  easing: EASE_HLD },
      { name: 'exhale', label: 'Exhale', sub: 'Through the lips',      duration: 8000, scale: 0.45, easing: EASE_OUT },
    ],
  },
  energize: {
    id: 'energize',
    name: 'Energize',
    description: '6-2-4 · for activation',
    steps: [
      { name: 'inhale', label: 'Inhale', sub: 'Deep and wide',         duration: 6000, scale: 1.0,  easing: EASE_IN  },
      { name: 'hold',   label: 'Hold',   sub: 'Briefly',               duration: 2000, scale: 1.0,  easing: EASE_HLD },
      { name: 'exhale', label: 'Exhale', sub: 'Sharp and complete',    duration: 4000, scale: 0.45, easing: EASE_OUT },
    ],
  },
});

/** @deprecated retained for any downstream code; runtime reads BREATH_PRESETS. */
export const BREATHING = Object.freeze({
  cycles: 4,
  steps: BREATH_PRESETS.calming.steps,
});

/**
 * Mood tags vocabulary — small curated list keeps the UI legible.
 * Saved per session; not analysed in v1 but feeds the journal drawer.
 */
export const MOOD_TAGS = Object.freeze([
  { id: 'work',    label: 'after work' },
  { id: 'morning', label: 'morning' },
  { id: 'bed',     label: 'before bed' },
  { id: 'people',  label: 'with people' },
  { id: 'alone',   label: 'alone' },
  { id: 'anxious', label: 'anxious' },
  { id: 'grateful',label: 'grateful' },
  { id: 'tired',   label: 'tired' },
  { id: 'restless',label: 'restless' },
  { id: 'calm',    label: 'calm' },
]);

export const JOURNAL = Object.freeze({
  softLimit: 280,
  hardLimit: 600,
  prompts: [
    'A few words.',
    'What just shifted?',
    'Name the texture of this moment.',
    'What is asking to be acknowledged?',
    'Three honest words.',
  ],
});

export const HISTORY = Object.freeze({
  days: 7,
  storageKey: 'stillpoint.sessions.v1',
  streakKey: 'stillpoint.streak.v1',
});

/**
 * Quadrant copy keyed by sign of (valence, arousal).
 * Centered band uses the inner radius threshold below.
 */
export const QUADRANTS = Object.freeze({
  centerThreshold: 0.12,
  centered: 'Centered',
  q1: 'Energetic Joy',     // +valence, +arousal
  q2: 'Tense Distress',    // -valence, +arousal
  q3: 'Quiet Melancholy',  // -valence, -arousal
  q4: 'Serene Calm',       // +valence, -arousal
});

/**
 * Anchor hues (in degrees) per quadrant corner.
 * Chosen to read as: tense=red, joy=warm gold, calm=teal, melancholy=indigo.
 * The interpolation engine smooths between them via vector math (see color.js).
 */
export const HUE_ANCHORS = Object.freeze({
  q1: 48,    // pleasant + tense → warm gold
  q2: 358,   // unpleasant + tense → red
  q3: 232,   // unpleasant + sleepy → indigo
  q4: 162,   // pleasant + sleepy → teal
});

export const AFFIRMATIONS = Object.freeze([
  'You showed up. That counts.',
  'Smaller than yesterday is still forward.',
  'A located feeling is a softer feeling.',
  'You can put the day down now.',
  'Noticing is the whole practice.',
  'Three breaths is a complete thing.',
  'Be a kind witness to yourself.',
]);
