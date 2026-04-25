/**
 * phases/summary.js
 * Retrospective scatter plot of the past 7 sessions.
 *
 * - Raw SVG, no libraries.
 * - Each session is plotted in valence/arousal space.
 * - Sessions are connected by an open polyline ("drift trajectory").
 * - Older points fade and shrink so the eye reads the most recent point
 *   as the current position.
 * - Quadrant labels mirror the picker for cognitive continuity.
 */

import { EVENTS, MOOD_TAGS, QUADRANTS } from '../config.js';
import { getSessions, getStreak, getAffirmationFor, getAllSessions, getSessionsInLastDays, dayKey } from '../storage.js';
import { moodToHSL, quadrantOf } from '../color.js';
import { getSettings } from '../settings.js';

let abortController = null;

const $ = (id) => document.getElementById(id);
const SVG_NS = 'http://www.w3.org/2000/svg';

function svg(name, attrs = {}, children = []) {
  const el = document.createElementNS(SVG_NS, name);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null) continue;
    el.setAttribute(k, String(v));
  }
  for (const child of children) {
    if (child) el.appendChild(child);
  }
  return el;
}

function projection(v, a, w, h, pad) {
  // valence -1..1 → x; arousal -1..1 → y (flip y for screen)
  const x = pad + ((v + 1) / 2) * (w - pad * 2);
  const y = pad + ((1 - a) / 2) * (h - pad * 2);
  return { x, y };
}

function renderScatter(host, sessions) {
  host.innerHTML = '';
  const W = 520;
  const H = 520;
  const PAD = 36;

  const root = svg('svg', {
    viewBox: `0 0 ${W} ${H}`,
    role: 'img',
    'aria-label': 'Mood scatter plot for the past seven days',
    class: 'scatter',
  });

  // Axes / quadrant grid.
  const grid = svg('g', { class: 'scatter-grid' });
  // Outer frame.
  grid.appendChild(svg('rect', {
    x: PAD, y: PAD, width: W - PAD * 2, height: H - PAD * 2,
    rx: 18, class: 'scatter-frame',
  }));
  // Cross-hair axes.
  grid.appendChild(svg('line', {
    x1: W / 2, y1: PAD, x2: W / 2, y2: H - PAD, class: 'scatter-axis',
  }));
  grid.appendChild(svg('line', {
    x1: PAD, y1: H / 2, x2: W - PAD, y2: H / 2, class: 'scatter-axis',
  }));
  // Quadrant labels.
  const labels = [
    { x: W * 0.25, y: PAD + 18, t: 'Tense Distress' },
    { x: W * 0.75, y: PAD + 18, t: 'Energetic Joy' },
    { x: W * 0.25, y: H - PAD - 8, t: 'Quiet Melancholy' },
    { x: W * 0.75, y: H - PAD - 8, t: 'Serene Calm' },
  ];
  labels.forEach(({ x, y, t }) => {
    grid.appendChild(svg('text', { x, y, class: 'scatter-quad', 'text-anchor': 'middle' }, [
      document.createTextNode(t),
    ]));
  });
  // Axis names.
  grid.appendChild(svg('text', {
    x: W / 2, y: H - 8, class: 'scatter-axislabel', 'text-anchor': 'middle',
  }, [document.createTextNode('Valence  →')]));
  grid.appendChild(svg('text', {
    x: 12, y: H / 2,
    class: 'scatter-axislabel', 'text-anchor': 'middle',
    transform: `rotate(-90 12 ${H / 2})`,
  }, [document.createTextNode('Arousal  →')]));

  root.appendChild(grid);

  // Trajectory polyline.
  if (sessions.length > 1) {
    const points = sessions.map((s) => {
      const { x, y } = projection(s.valence, s.arousal, W, H, PAD);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(' ');
    root.appendChild(svg('polyline', { points, class: 'scatter-trail' }));
  }

  // Session points.
  sessions.forEach((s, i) => {
    const { x, y } = projection(s.valence, s.arousal, W, H, PAD);
    const recency = (i + 1) / sessions.length; // 0.x..1
    const r = 6 + recency * 6;
    const { css } = moodToHSL(s.valence, s.arousal);
    const g = svg('g', { class: 'scatter-point', transform: `translate(${x} ${y})` });
    g.appendChild(svg('circle', {
      r: r + 6, class: 'scatter-point-halo', fill: css, opacity: (0.06 + recency * 0.18).toFixed(2),
    }));
    g.appendChild(svg('circle', {
      r, fill: css, class: 'scatter-point-dot',
      opacity: (0.35 + recency * 0.6).toFixed(2),
    }));
    if (i === sessions.length - 1) {
      g.appendChild(svg('circle', {
        r: r + 3, class: 'scatter-point-current', fill: 'none',
      }));
    }
    // Tooltip via <title>.
    const date = new Date(s.ts);
    const label = `${date.toLocaleString()} · ${quadrantOf(s.valence, s.arousal)}`;
    g.appendChild(svg('title', {}, [document.createTextNode(label)]));
    root.appendChild(g);
  });

  if (!sessions.length) {
    root.appendChild(svg('text', {
      x: W / 2, y: H / 2, 'text-anchor': 'middle', class: 'scatter-empty',
    }, [document.createTextNode('Your first session appears here.')]));
  }

  host.appendChild(root);
}

/* ---------- Insights ---------- */

function computeInsights(sessions) {
  if (!sessions.length) return null;
  const n = sessions.length;
  const avgV = sessions.reduce((s, x) => s + x.valence, 0) / n;
  const avgA = sessions.reduce((s, x) => s + x.arousal, 0) / n;

  const counts = { centered: 0, q1: 0, q2: 0, q3: 0, q4: 0 };
  sessions.forEach((s) => {
    const q = quadrantOf(s.valence, s.arousal);
    if (q === QUADRANTS.centered) counts.centered++;
    else if (q === QUADRANTS.q1) counts.q1++;
    else if (q === QUADRANTS.q2) counts.q2++;
    else if (q === QUADRANTS.q3) counts.q3++;
    else if (q === QUADRANTS.q4) counts.q4++;
  });
  const dominantKey = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
  const dominantLabel = QUADRANTS[dominantKey] || 'Centered';

  let velocity = 0;
  for (let i = 1; i < n; i++) {
    velocity += Math.hypot(
      sessions[i].valence - sessions[i - 1].valence,
      sessions[i].arousal - sessions[i - 1].arousal,
    );
  }
  velocity /= Math.max(1, n - 1);

  const DAY = 24 * 60 * 60 * 1000;
  const now = Date.now();
  const thisWeek = sessions.filter((s) => s.ts >= now - 7 * DAY).length;
  const lastWeek = sessions.filter((s) => s.ts >= now - 14 * DAY && s.ts < now - 7 * DAY).length;

  const tagCounts = {};
  sessions.forEach((s) => (s.tags || []).forEach((t) => { tagCounts[t] = (tagCounts[t] || 0) + 1; }));
  const topTagEntry = Object.entries(tagCounts).sort((a, b) => b[1] - a[1])[0];
  const topTagLabel = topTagEntry
    ? (MOOD_TAGS.find((t) => t.id === topTagEntry[0])?.label || topTagEntry[0])
    : null;

  return { n, avgV, avgA, dominantLabel, velocity, thisWeek, lastWeek, topTagLabel };
}

function renderInsights(host, ins) {
  if (!host) return;
  if (!ins) {
    host.innerHTML = '<p class="insights-empty">Complete a few sessions to surface patterns.</p>';
    return;
  }
  const wkDelta = ins.thisWeek - ins.lastWeek;
  const wkArrow = wkDelta > 0 ? '▲' : wkDelta < 0 ? '▼' : '◆';
  const cards = [
    {
      eyebrow: 'Average mood',
      value: `v ${ins.avgV.toFixed(2)}  ·  a ${ins.avgA.toFixed(2)}`,
      hint: 'Centre of mass over the window',
    },
    {
      eyebrow: 'Dominant quadrant',
      value: ins.dominantLabel,
      hint: 'Where you spent the most time',
    },
    {
      eyebrow: 'Mood velocity',
      value: ins.velocity.toFixed(2),
      hint: 'Avg session-to-session distance',
    },
    {
      eyebrow: 'This week vs last',
      value: `${ins.thisWeek}  ${wkArrow}  ${ins.lastWeek}`,
      hint: wkDelta > 0 ? `${wkDelta} more` : wkDelta < 0 ? `${-wkDelta} fewer` : 'No change',
    },
  ];
  if (ins.topTagLabel) {
    cards.push({
      eyebrow: 'Most-tagged context',
      value: ins.topTagLabel,
      hint: 'A pattern worth noticing',
    });
  }
  host.innerHTML = cards.map((c) => `
    <div class="insight">
      <p class="eyebrow">${c.eyebrow}</p>
      <p class="insight-value">${c.value}</p>
      <p class="insight-hint">${c.hint}</p>
    </div>
  `).join('');
}

/* ---------- 28-day heatmap ---------- */

function renderHeatmap(host) {
  if (!host) return;
  host.innerHTML = '';
  const DAYS = 28;
  const sessions = getSessionsInLastDays(DAYS);
  // Group by day key
  const buckets = new Map();
  sessions.forEach((s) => {
    const k = dayKey(new Date(s.ts));
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k).push(s);
  });

  const cells = [];
  const today = new Date();
  for (let i = DAYS - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const key = dayKey(d);
    const list = buckets.get(key) || [];
    let css = 'transparent';
    let title = `${key} · no session`;
    if (list.length) {
      const v = list.reduce((s, x) => s + x.valence, 0) / list.length;
      const a = list.reduce((s, x) => s + x.arousal, 0) / list.length;
      css = moodToHSL(v, a).css;
      title = `${key} · ${list.length} session(s) · ${quadrantOf(v, a)}`;
    }
    cells.push(`
      <span class="heat-cell ${list.length ? 'heat-cell--filled' : ''}"
            style="background:${css}"
            title="${title}"
            aria-label="${title}"></span>
    `);
  }
  host.innerHTML = `
    <div class="heat-strip">${cells.join('')}</div>
    <div class="heat-legend">
      <span>${DAYS} days ago</span>
      <span>today</span>
    </div>
  `;
}

function renderSide() {
  const streak = getStreak();
  $('streak-number').textContent = String(streak);
  $('streak-label').textContent = streak === 1 ? 'day' : 'days';
  $('streak-affirmation').textContent = getAffirmationFor();
  $('summary-affirmation').textContent =
    streak >= 3
      ? `Three days in. The pattern is yours now.`
      : `One session at a time. That's the whole protocol.`;
}

function attachActions(fsm) {
  const print = $('summary-print');
  const drawer = $('summary-drawer');
  const settings = $('summary-settings');
  const end = $('summary-end');

  print?.addEventListener('click', () => triggerPrint(), { signal: abortController.signal });
  drawer?.addEventListener('click', () => openDrawer(), { signal: abortController.signal });
  settings?.addEventListener('click', () => {
    document.dispatchEvent(new CustomEvent('stillpoint:open-settings'));
  }, { signal: abortController.signal });
  end?.addEventListener('click', () => fsm.send(EVENTS.END), { signal: abortController.signal });
}

/* ---------- Print ---------- */

function triggerPrint() {
  const all = getSessions();
  const body = $('print-body');
  const dateEl = $('print-date');
  if (dateEl) dateEl.textContent = new Date().toLocaleDateString();
  if (body) {
    if (!all.length) {
      body.innerHTML = '<p>No sessions yet.</p>';
    } else {
      body.innerHTML = `
        <p class="print-meta">Streak: ${getStreak()} day(s) · Sessions in window: ${all.length}</p>
        <table class="print-table">
          <thead><tr><th>When</th><th>Quadrant</th><th>V</th><th>A</th><th>Reflection</th></tr></thead>
          <tbody>
            ${all
              .slice()
              .reverse()
              .map((s) => `
                <tr>
                  <td>${new Date(s.ts).toLocaleString()}</td>
                  <td>${quadrantOf(s.valence, s.arousal)}</td>
                  <td>${s.valence.toFixed(2)}</td>
                  <td>${s.arousal.toFixed(2)}</td>
                  <td>${(s.journal || '').replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]))}</td>
                </tr>`).join('')}
          </tbody>
        </table>
      `;
    }
  }
  // Defer to next frame so the print frame is laid out before the dialog opens.
  requestAnimationFrame(() => window.print());
}

/* ---------- Drawer ---------- */

function openDrawer() {
  const drawer = $('drawer');
  const list = $('drawer-list');
  if (!drawer || !list) return;
  const all = getAllSessions();
  list.innerHTML = all.length
    ? all
        .map((s) => {
          const { css } = moodToHSL(s.valence, s.arousal);
          const date = new Date(s.ts).toLocaleString();
          const text = (s.journal || '<em>(no reflection)</em>').replace(/[<>&]/g, (c) =>
            ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c] || c));
          return `
            <article class="drawer-item">
              <span class="drawer-pin" style="background:${css}" aria-hidden="true"></span>
              <div class="drawer-body">
                <p class="drawer-meta">${date} · ${quadrantOf(s.valence, s.arousal)}</p>
                <p class="drawer-text">${text}</p>
                <p class="drawer-coords">v ${s.valence.toFixed(2)} · a ${s.arousal.toFixed(2)}</p>
              </div>
            </article>
          `;
        }).join('')
    : '<p class="drawer-empty">Once you complete a session it will appear here.</p>';

  drawer.hidden = false;
  requestAnimationFrame(() => drawer.classList.add('drawer--open'));
}

/* ---------- FSM hooks ---------- */

export function enter(fsm) {
  abortController = new AbortController();
  const sessions = getSessions();
  const settings = getSettings();

  renderScatter($('scatter-host'), sessions);
  renderSide();

  // Insights & heatmap, behind toggles.
  const insightsCard = $('insights-card');
  const heatmapCard  = $('heatmap-card');
  if (insightsCard) {
    insightsCard.hidden = !settings.showInsights;
    if (settings.showInsights) renderInsights($('insights-grid'), computeInsights(sessions));
  }
  if (heatmapCard) {
    heatmapCard.hidden = !settings.showHeatmap;
    if (settings.showHeatmap) renderHeatmap($('heatmap-host'));
  }

  attachActions(fsm);
}

export function exit() {
  abortController?.abort();
  abortController = null;
}
