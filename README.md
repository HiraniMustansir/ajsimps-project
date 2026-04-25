# Stillpoint

A sequenced, multi-phase wellness session: parametric breathing, valence-arousal mood capture, brief reflection, and a 7-day retrospective.

Built as a zero-build, vanilla ES-module application — open `index.html` and it runs.

---

## Architecture

```
d:\ajsims\
├── index.html              Entry, declares phase view containers
├── styles\
│   ├── main.css            Theme tokens, ambient HSL field, layout, drawer
│   ├── phases.css          Per-phase visual treatment
│   └── print.css           Print-only stylesheet (window.print summary)
├── src\
│   ├── main.js             Bootstrap + FSM wiring + IDLE screen
│   ├── fsm.js              Tiny declarative finite-state machine
│   ├── config.js           Phase scheduler, durations, copy, hue anchors
│   ├── storage.js          localStorage CRUD + streak computation
│   ├── color.js            Vector-based HSL interpolation engine
│   ├── haptics.js          Vibration API wrapper
│   └── phases\
│       ├── breathing.js    Parametric breath FSM
│       ├── mood.js         Valence-arousal picker
│       ├── journal.js      Reflection field with soft limit
│       └── summary.js      Scatter plot + drift trajectory
└── README.md
```

### State machine

```
IDLE ── BEGIN ──▶ BREATHING ── BREATH_DONE ──▶ MOOD_CAPTURE
                                                    │
                                                MOOD_CONFIRMED
                                                    ▼
                                                 JOURNAL
                                                    │
                                                JOURNAL_DONE
                                                    ▼
                                                 SUMMARY ── END ──▶ IDLE
```

Every state can also receive `RESET` → `IDLE` (bound to the **Esc** key).

### Phase scheduler

`src/config.js` exposes a `BREATHING.steps` array. Each entry declares its own `duration` (ms), `scale` target, and `easing` curve. The breathing module walks the array, repeating it `BREATHING.cycles` times. To re-tune the breath cadence, change only that file — no logic changes required.

### Color field

The valence-arousal picker maps `(v, a) ∈ [-1, 1]²` to HSL. Naively bilinearly interpolating hue across quadrants produces visible discontinuities at axis crossings (the wraparound from 350° → 10° passes through cyan). `src/color.js` instead:

1. Maps each anchor hue to a unit vector on the colour wheel.
2. Bilinearly interpolates the **vectors**.
3. Recovers the hue with `atan2`.

This produces a continuously differentiable hue field — no banding, no axis seams. Saturation rises with magnitude, lightness eases with arousal.

The picker's background is composed from four corner radial gradients, deliberately overlayed so the runtime cost is zero and the field is visually smooth.

### Persistence

`localStorage` keys (see `src/config.js`):

- `stillpoint.sessions.v1` — array of `{ id, ts, valence, arousal, quadrant, journal }`. Capped at ~90 days; the scatter view uses the last 7.
- The streak is **derived** from session timestamps each render, not stored.

---

## Phase notes

### 1 · Breathing

- Fullscreen layered SVG (3 organic blobs, soft blur, radial gradient fill).
- `transform: scale(var(--breath-scale))` driven by JS-set CSS custom properties.
- Each transition uses its own `cubic-bezier` easing curve declared in config.
- Subtle `navigator.vibrate(18)` on every phase transition.
- **Reduced motion**: scale animation is suppressed (capped at 0.8 with an opacity pulse); the cadence and progress bar still drive the breathwork.

### 2 · Mood capture

- Pointer Events handle mouse, touch and pen identically.
- `setPointerCapture` keeps drags continuous outside the grid.
- Keyboard accessible: arrow keys nudge in 0.05 steps, **Home** centres, **Enter** confirms.
- The ambient `<body>` background reacts in real time via `--mood-hue/sat/light`.
- A subtle SVG film grain layered over the ambient field defeats any residual gradient banding on low-bit displays.

### 3 · Journal

- Soft limit (280) with live counter; the textarea allows up to 600 (hard cap) so over-writers aren't punished mid-thought. The counter tints when over the soft limit.
- **Cmd / Ctrl + Enter** submits.

### 4 · Summary

- Raw SVG scatter, no library.
- Connecting polyline = "drift trajectory". Older points are smaller and dimmer; the most recent is ringed and pulses.
- Streak counter, daily affirmation, and three actions: print, drawer, finish.
- **Print weekly summary** uses `window.print()` against an offscreen `#print-frame` plus a print-media stylesheet.
- **Past entries drawer** lists every stored session with its mood pin coloured via the same interpolation engine.

---

## Accessibility

- `prefers-reduced-motion` short-circuits the high-amplitude scale animation and disables non-essential transitions.
- All interactive elements are real buttons / textareas with focus-visible rings.
- The mood picker is keyboard-operable.
- Live regions announce phase and coordinate changes.
- Escape cancels mid-session.

---

## Running

It's a static site:

```powershell
# any static server works; pick one:
python -m http.server 8000
# or
npx --yes serve .
```

Then open `http://localhost:8000`.

Opening `index.html` directly via `file://` will also work in Chromium and Firefox because the modules are same-origin.

---

## Tunable knobs (no logic changes)

`src/config.js`:

- `BREATHING.cycles` — number of full inhale/hold/exhale/rest loops.
- `BREATHING.steps[*].duration` — milliseconds per step.
- `BREATHING.steps[*].scale` / `.easing` — visual feel of each phase.
- `JOURNAL.softLimit` / `.hardLimit` — character counts.
- `HUE_ANCHORS.*` — quadrant corner hues for the colour field.
- `QUADRANTS.centerThreshold` — radius of the "Centered" zone.
- `AFFIRMATIONS` — pool from which today's deterministic affirmation is picked.
