/**
 * main.js
 * Entry point. Wires the FSM to the phase modules and renders.
 * Also owns: theme application, settings drawer, journal drawer, and
 * the ambient hue propagation across phases.
 */

import { PHASES, EVENTS, BREATH_PRESETS, MOOD_TAGS } from './config.js';
import { createFSM } from './fsm.js';
import {
  addSession, getSessions, getStreak, getAllSessions, getAffirmationFor,
  exportJSON, clearAll, getUser, clearUser,
} from './storage.js';
import { quadrantOf, moodToHSL } from './color.js';
import { haptics } from './haptics.js';
import { getSettings, updateSettings, subscribeSettings, resetSettings } from './settings.js';
import { cues } from './audio.js';

import * as login from './phases/login.js';
import * as breathing from './phases/breathing.js';
import * as mood from './phases/mood.js';
import * as journal from './phases/journal.js';
import * as summary from './phases/summary.js';

import { initHeroParticles } from './heroParticles.js';

const $ = (id) => document.getElementById(id);

/* ---------- FSM definition ---------- */

// Boot directly into IDLE if the user has already authed or skipped before.
const initialPhase = getUser() ? PHASES.IDLE : PHASES.LOGIN;

const fsm = createFSM({
  initial: initialPhase,
  states: {
    [PHASES.LOGIN]: {
      on: { [EVENTS.LOGIN_DONE]: PHASES.IDLE },
      onEnter: () => login.enter(fsm),
      onExit:  () => login.exit(),
    },
    [PHASES.IDLE]: {
      on: {
        [EVENTS.BEGIN]: PHASES.BREATHING,
        [EVENTS.QUICK]: PHASES.MOOD_CAPTURE,
        [EVENTS.SIGN_OUT]: PHASES.LOGIN,
      },
      onEnter: () => renderIdle(),
    },
    [PHASES.BREATHING]: {
      on: { [EVENTS.BREATH_DONE]: PHASES.MOOD_CAPTURE, [EVENTS.RESET]: PHASES.IDLE },
      onEnter: (ctx) => {
        ctx.startedAt = Date.now();
        breathing.enter(fsm);
      },
      onExit: () => breathing.exit(),
    },
    [PHASES.MOOD_CAPTURE]: {
      on: { [EVENTS.MOOD_CONFIRMED]: PHASES.JOURNAL, [EVENTS.RESET]: PHASES.IDLE },
      onEnter: () => mood.enter(fsm),
      onExit: () => mood.exit(),
    },
    [PHASES.JOURNAL]: {
      on: { [EVENTS.JOURNAL_DONE]: PHASES.SUMMARY, [EVENTS.RESET]: PHASES.IDLE },
      onEnter: () => journal.enter(fsm),
      onExit: () => journal.exit(),
    },
    [PHASES.SUMMARY]: {
      on: { [EVENTS.END]: PHASES.IDLE, [EVENTS.RESET]: PHASES.IDLE },
      onEnter: (ctx) => {
        if (ctx.mood) {
          const session = {
            id: `s_${Date.now()}`,
            ts: Date.now(),
            valence: ctx.mood.v,
            arousal: ctx.mood.a,
            quadrant: ctx.mood.quadrant,
            tags: ctx.mood.tags || [],
            journal: ctx.journal || '',
          };
          addSession(session);
          haptics.bloom();
          if (getSettings().sound) cues.bloom();
        }
        ctx.mood = null;
        ctx.journal = '';
        summary.enter(fsm);
      },
      onExit: () => summary.exit(),
    },
  },
});

/* ---------- Phase view switching ---------- */

function showPhase(name) {
  document.body.dataset.phase = name;
  document.querySelectorAll('[data-phase-view]').forEach((el) => {
    el.hidden = el.dataset.phaseView !== name;
  });
}

fsm.subscribe((next, prev) => {
  console.info(`[fsm] ${prev} → ${next}`);
  try {
    showPhase(next);
    const node = document.querySelector(`[data-phase-view="${next}"]`);
    node?.querySelector('h1, h2, .breath-cue')?.focus?.({ preventScroll: true });
  } catch (err) {
    console.error('[fsm-subscribe]', err);
    // Surface so the toast picks it up.
    setTimeout(() => { throw err; }, 0);
  }
});

/* ---------- IDLE rendering ---------- */

function renderIdle() {
  // Always land at the top of IDLE when re-entering (e.g. from Summary).
  const idleEl = document.querySelector('[data-phase-view="IDLE"]');
  if (idleEl) idleEl.scrollTop = 0;
  // Snap scroll-driven CSS variables back to 0 so the background settles.
  document.documentElement.style.setProperty('--scroll-progress', '0');
  document.documentElement.style.setProperty('--hero-progress', '0');

  const sessions = getSessions();
  const streak = getStreak();
  const user = getUser();
  const stats = $('idle-stats');
  if (stats) {
    stats.innerHTML = `
      <div class="idle-stat">
        <span class="idle-stat-num">${streak}</span>
        <span class="idle-stat-label">day streak</span>
      </div>
      <div class="idle-stat">
        <span class="idle-stat-num">${sessions.length}</span>
        <span class="idle-stat-label">in last 7 days</span>
      </div>
    `;
  }
  const aff = $('idle-affirmation');
  if (aff) {
    const greet = user?.name
      ? `Welcome back, ${user.name}. ${getAffirmationFor()}`
      : getAffirmationFor();
    aff.textContent = greet;
  }

  const presetEl = $('idle-preset');
  if (presetEl) {
    const s = getSettings();
    const preset = BREATH_PRESETS[s.breathPreset] || BREATH_PRESETS.calming;
    presetEl.innerHTML = `Today: <strong>${preset.name}</strong> · ${preset.description} · ${s.cycles} cycles`;
  }
}

/* ---------- Settings application ---------- */

function applySettingsToDOM(s) {
  document.body.dataset.theme = s.theme || 'midnight';
}

subscribeSettings((s) => {
  applySettingsToDOM(s);
  // Refresh idle preset hint live.
  const presetEl = $('idle-preset');
  if (presetEl && document.body.dataset.phase === 'IDLE') {
    const preset = BREATH_PRESETS[s.breathPreset] || BREATH_PRESETS.calming;
    presetEl.innerHTML = `Today: <strong>${preset.name}</strong> · ${preset.description} · ${s.cycles} cycles`;
  }
});

/* ---------- Drawers ---------- */

function openPastEntries() {
  const drawer = $('drawer');
  const list = $('drawer-list');
  if (!drawer || !list) return;
  const all = getAllSessions();
  list.innerHTML = all.length
    ? all.map((s) => {
        const { css } = moodToHSL(s.valence, s.arousal);
        const date = new Date(s.ts).toLocaleString();
        const text = (s.journal || '<em>(no reflection)</em>').replace(/[<>&]/g, (c) =>
          ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c] || c));
        const tagPills = (s.tags || [])
          .map((id) => MOOD_TAGS.find((t) => t.id === id)?.label || id)
          .map((l) => `<span class="drawer-tag">${l}</span>`)
          .join('');
        return `
          <article class="drawer-item">
            <span class="drawer-pin" style="background:${css}" aria-hidden="true"></span>
            <div class="drawer-body">
              <p class="drawer-meta">${date} · ${quadrantOf(s.valence, s.arousal)}</p>
              ${tagPills ? `<p class="drawer-tags">${tagPills}</p>` : ''}
              <p class="drawer-text">${text}</p>
              <p class="drawer-coords">v ${s.valence.toFixed(2)} · a ${s.arousal.toFixed(2)}</p>
            </div>
          </article>`;
      }).join('')
    : '<p class="drawer-empty">Once you complete a session it will appear here.</p>';
  drawer.hidden = false;
  requestAnimationFrame(() => drawer.classList.add('drawer--open'));
}

function closeDrawer() {
  const drawer = $('drawer');
  if (!drawer) return;
  drawer.classList.remove('drawer--open');
  setTimeout(() => { drawer.hidden = true; }, 220);
}

function openSettings() {
  renderSettingsControls();
  const d = $('settings-drawer');
  if (!d) return;
  d.hidden = false;
  requestAnimationFrame(() => d.classList.add('drawer--open'));
}

function closeSettings() {
  const d = $('settings-drawer');
  if (!d) return;
  d.classList.remove('drawer--open');
  setTimeout(() => { d.hidden = true; }, 220);
}

function renderSettingsControls() {
  const s = getSettings();

  // Theme picker.
  const themes = [
    { id: 'midnight', label: 'Midnight', swatch: 'linear-gradient(135deg, #0c111c 30%, #2a4a8a)' },
    { id: 'dawn',     label: 'Dawn',     swatch: 'linear-gradient(135deg, #2c1a2c 30%, #ff9f7a)' },
    { id: 'forest',   label: 'Forest',   swatch: 'linear-gradient(135deg, #0e2018 30%, #4fb88a)' },
    { id: 'slate',    label: 'Slate',    swatch: 'linear-gradient(135deg, #0d1117 30%, #707b8c)' },
  ];
  const themeRow = $('theme-row');
  if (themeRow) {
    themeRow.innerHTML = themes.map((t) => `
      <button class="swatch-button ${t.id === s.theme ? 'is-active' : ''}"
              data-theme="${t.id}" type="button" role="radio" aria-checked="${t.id === s.theme}">
        <span class="swatch" style="background:${t.swatch}"></span>
        <span class="swatch-label">${t.label}</span>
      </button>
    `).join('');
    themeRow.querySelectorAll('button').forEach((b) => {
      b.addEventListener('click', () => {
        updateSettings({ theme: b.dataset.theme });
        renderSettingsControls();
      });
    });
  }

  // Breath preset.
  const presetRow = $('preset-row');
  if (presetRow) {
    presetRow.innerHTML = Object.values(BREATH_PRESETS).map((p) => `
      <button class="preset-button ${p.id === s.breathPreset ? 'is-active' : ''}"
              data-preset="${p.id}" type="button" role="radio" aria-checked="${p.id === s.breathPreset}">
        <strong>${p.name}</strong>
        <em>${p.description}</em>
      </button>
    `).join('');
    presetRow.querySelectorAll('button').forEach((b) => {
      b.addEventListener('click', () => {
        updateSettings({ breathPreset: b.dataset.preset });
        renderSettingsControls();
      });
    });
  }

  // Cycles.
  const cycleRow = $('cycle-row');
  if (cycleRow) {
    cycleRow.innerHTML = [2, 4, 6, 8].map((n) => `
      <button class="chip ${n === s.cycles ? 'is-active' : ''}"
              data-cycles="${n}" type="button" role="radio" aria-checked="${n === s.cycles}">
        ${n}
      </button>
    `).join('');
    cycleRow.querySelectorAll('button').forEach((b) => {
      b.addEventListener('click', () => {
        updateSettings({ cycles: Number(b.dataset.cycles) });
        renderSettingsControls();
      });
    });
  }

  // Toggles.
  const toggles = [
    ['setting-sound',   'sound'],
    ['setting-haptics', 'haptics'],
    ['setting-insights','showInsights'],
    ['setting-heatmap', 'showHeatmap'],
  ];
  toggles.forEach(([id, key]) => {
    const el = $(id);
    if (!el) return;
    el.checked = !!s[key];
    el.onchange = () => {
      updateSettings({ [key]: el.checked });
      // Audible preview when sound is enabled.
      if (key === 'sound' && el.checked) cues.confirm();
    };
  });

  // Account.
  const accountLine = $('settings-account-line');
  if (accountLine) {
    const user = getUser();
    if (!user) {
      accountLine.textContent = 'Not signed in.';
    } else if (user.mode === 'authed' && user.name) {
      accountLine.innerHTML = `Signed in as <strong>${user.name}</strong>.`;
    } else {
      accountLine.textContent = 'Continuing as guest.';
    }
  }
  const signOutBtn = $('settings-signout');
  if (signOutBtn) signOutBtn.onclick = () => {
    if (confirm('Sign out and return to the welcome screen? Your sessions stay on this device.')) {
      clearUser();
      closeSettings();
      fsm.send(EVENTS.SIGN_OUT);
    }
  };

  // Data actions.
  const exp = $('settings-export');
  if (exp) exp.onclick = () => exportJSON();
  const reset = $('settings-reset-data');
  if (reset) reset.onclick = () => {
    if (confirm('Erase all stored sessions and settings? This cannot be undone.')) {
      clearAll();
      clearUser();
      resetSettings();
      closeSettings();
      fsm.send(EVENTS.SIGN_OUT);
    }
  };
}

/* ---------- Wire up persistent UI controls ---------- */

function wireGlobalControls() {
  $('begin-session')?.addEventListener('click', () => fsm.send(EVENTS.BEGIN));
  $('begin-session-cta')?.addEventListener('click', () => fsm.send(EVENTS.BEGIN));
  $('quick-session')?.addEventListener('click', () => fsm.send(EVENTS.QUICK));

  // Cancel session → back to IDLE. Visible (via CSS) only during in-session phases.
  $('back-home')?.addEventListener('click', () => fsm.send(EVENTS.RESET));

  // Past-entries drawer.
  $('open-drawer')?.addEventListener('click', openPastEntries);
  $('drawer-close')?.addEventListener('click', closeDrawer);
  $('drawer-scrim')?.addEventListener('click', closeDrawer);

  // Settings drawer.
  $('open-settings')?.addEventListener('click', openSettings);
  $('settings-close')?.addEventListener('click', closeSettings);
  $('settings-scrim')?.addEventListener('click', closeSettings);

  // Cross-module open-settings event (used by summary screen).
  document.addEventListener('stillpoint:open-settings', openSettings);

  // Escape: close any open drawer; otherwise cancel mid-session.
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const settingsD = $('settings-drawer');
      if (settingsD && !settingsD.hidden) { closeSettings(); return; }
      const drawer = $('drawer');
      if (drawer && !drawer.hidden) { closeDrawer(); return; }
      if (fsm.state !== PHASES.IDLE && fsm.state !== PHASES.SUMMARY) {
        fsm.send(EVENTS.RESET);
      }
    }
  });
}

/* ---------- Idle scroll-driven background FX ----------
   Streams two CSS custom properties on the document root while the IDLE
   phase is being scrolled:
     --scroll-progress  0..1 across the entire IDLE scrollable area
     --hero-progress    0..1 across just the first viewport
   Stylesheets read these to animate ambient orbs, hero fade, and a side
   progress rail. Updates are throttled with rAF for frame-perfect parallax.
   Also wires an IntersectionObserver that adds .is-visible to about-section
   blocks as they enter view, for a soft fade-up entrance.                */

function initIdleScrollFX() {
  const idle = document.querySelector('[data-phase-view="IDLE"]');
  if (!idle) return;

  const root = document.documentElement;
  let ticking = false;

  const compute = () => {
    const max  = idle.scrollHeight - idle.clientHeight;
    const top  = idle.scrollTop;
    const view = idle.clientHeight || 1;
    const sp = max > 0 ? Math.max(0, Math.min(1, top / max)) : 0;
    const hp = Math.max(0, Math.min(1, top / view));
    root.style.setProperty('--scroll-progress', sp.toFixed(3));
    root.style.setProperty('--hero-progress', hp.toFixed(3));
    ticking = false;
  };

  idle.addEventListener('scroll', () => {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(compute);
    }
  }, { passive: true });

  // Reset progress whenever the phase becomes visible again, since
  // renderIdle() snaps scrollTop back to 0.
  compute();

  // Reveal-on-scroll. Scoped to the IDLE container as IO root.
  if ('IntersectionObserver' in window) {
    const targets = idle.querySelectorAll(
      '.about-header, .about-block, .flow-item, .feature-grid li, .benefit-list li, .about-foot, .cinema-divider, .about-cta'
    );
    if (targets.length) {
      const io = new IntersectionObserver((entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add('is-visible');
            io.unobserve(e.target);
          }
        });
      }, { root: idle, threshold: 0.18, rootMargin: '0px 0px -40px 0px' });
      targets.forEach((t) => io.observe(t));
    }
  }
}

/* ---------- Pointer-tracked spotlight on .primary buttons ----------
   Sets --mx/--my (in % of the button's bounding rect) on pointermove.
   The CSS reads them inside the .primary::before radial gradient.   */
function initPrimaryHoverGlow() {
  document.addEventListener('pointermove', (e) => {
    const btn = e.target.closest && e.target.closest('.primary');
    if (!btn) return;
    const r = btn.getBoundingClientRect();
    const mx = ((e.clientX - r.left) / r.width)  * 100;
    const my = ((e.clientY - r.top)  / r.height) * 100;
    btn.style.setProperty('--mx', mx.toFixed(1) + '%');
    btn.style.setProperty('--my', my.toFixed(1) + '%');
  });
}

/* ---------- Boot ---------- */

applySettingsToDOM(getSettings());
wireGlobalControls();
showPhase(fsm.state);
if (fsm.state === PHASES.LOGIN) {
  // The initial state's onEnter is not called by createFSM; trigger the
  // login phase module manually so listeners get attached on first paint.
  login.enter(fsm);
} else {
  renderIdle();
}
// Wire scroll-driven background FX after first paint so the IO root has
// a real layout (not display:none).
requestAnimationFrame(initIdleScrollFX);
initPrimaryHoverGlow();

/* Hero particle drift — runs once per canvas. Both the LOGIN and IDLE
   phases get their own canvas because each lives in its own .phase
   element (the hidden one has display:none, so its canvas idles
   harmlessly until the FSM swaps phases and the ResizeObserver picks
   up the new dimensions on first paint). The returned `stop` callbacks
   would only matter for hot-reload — left unstored intentionally. */
requestAnimationFrame(() => {
  document.querySelectorAll('canvas.hero-particles').forEach((c) => {
    initHeroParticles(/** @type {HTMLCanvasElement} */ (c));
  });
});
