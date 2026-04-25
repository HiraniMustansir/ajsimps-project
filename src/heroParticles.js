/**
 * heroParticles.js
 *
 * Canvas-based "drifting motes" effect layered over the hero photo.
 * ~60 soft glowing particles slowly float upward with gentle horizontal
 * sway, twinkle in opacity, and are gently attracted toward the cursor.
 *
 * Performance choices:
 *   - Pre-rendered radial-gradient sprites (one per accent color) are
 *     drawn each frame instead of per-particle gradients or shadowBlur.
 *   - Single 2D canvas, DPR-clamped to 2 for retina without going wild.
 *   - rAF loop pauses on `visibilitychange` and on container detachment.
 *   - Resizes via ResizeObserver against the canvas itself (matches the
 *     rendered CSS box exactly even when the parent has padding).
 *
 * Accessibility:
 *   - Respects `prefers-reduced-motion: reduce` by hiding the canvas.
 *
 * Public API:
 *   const stop = initHeroParticles(canvasEl);
 *   stop();   // tears everything down (animation, listeners, observers)
 */

const COUNT = 60;

/* Three accent colors so the field reads as light + mint + lavender,
   matching the design tokens (--accent and --accent-2) plus a clean
   white core for sparkle. Stored as `rgb(...)` strings so we can paint
   per-particle alpha in `globalAlpha` rather than mutating strings. */
const COLORS = [
  'rgb(255, 255, 255)', // white spark
  'rgb(148, 240, 211)', // mint (--accent)
  'rgb(200, 180, 242)', // lavender (--accent-2)
];

/* Build a circular soft-glow sprite once per color. Drawing this
   bitmap is dramatically faster than running shadowBlur per particle. */
function makeSprite(rgb) {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const cx = c.getContext('2d');
  const half = size / 2;
  const grad = cx.createRadialGradient(half, half, 0, half, half, half);
  // The sprite itself uses pre-multiplied alpha stops; the runtime then
  // controls overall intensity with `globalAlpha`.
  grad.addColorStop(0.00, rgb.replace(')', ', 1)').replace('rgb', 'rgba'));
  grad.addColorStop(0.30, rgb.replace(')', ', 0.6)').replace('rgb', 'rgba'));
  grad.addColorStop(0.65, rgb.replace(')', ', 0.18)').replace('rgb', 'rgba'));
  grad.addColorStop(1.00, rgb.replace(')', ', 0)').replace('rgb', 'rgba'));
  cx.fillStyle = grad;
  cx.fillRect(0, 0, size, size);
  return c;
}

export function initHeroParticles(canvas) {
  if (!canvas) return () => {};

  // Honour reduced-motion immediately and irreversibly: hide and bail.
  // Users can opt back in by clearing the OS setting and reloading.
  const reduceMQ = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (reduceMQ.matches) {
    canvas.style.display = 'none';
    return () => {};
  }

  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) return () => {};

  const sprites = COLORS.map(makeSprite);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  /** @type {{x:number,y:number,vx:number,vy:number,size:number,
   *         alpha:number,twinkle:number,twinkleSpeed:number,
   *         spriteIdx:number}[]} */
  const particles = [];

  let w = 0, h = 0;
  let raf = 0;
  let running = true;
  let lastT = 0;
  // The hero photo container (`.hero-media`) is `pointer-events:none`
  // so it doesn't intercept clicks meant for the idle-card buttons.
  // That means we cannot listen on it for pointermove. Attach to the
  // document and gate on bounding-rect hit testing instead.
  const surface = canvas.parentElement;
  const mouse = { x: 0, y: 0, active: false };

  function resize() {
    const rect = canvas.getBoundingClientRect();
    w = Math.max(1, rect.width);
    h = Math.max(1, rect.height);
    canvas.width  = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function spawn(p, initial) {
    p.x  = Math.random() * w;
    // Initial-fill spawns scatter through the full viewport, otherwise
    // we re-spawn just below the bottom edge so motion stays continuous.
    p.y  = initial ? Math.random() * h : h + Math.random() * 80;
    p.vx = (Math.random() - 0.5) * 0.18;
    p.vy = -(0.10 + Math.random() * 0.35);
    p.size = 8 + Math.random() * 22;
    p.alpha = 0.18 + Math.random() * 0.55;
    p.twinkle = Math.random() * Math.PI * 2;
    p.twinkleSpeed = 0.008 + Math.random() * 0.018;
    p.spriteIdx = Math.floor(Math.random() * sprites.length);
  }

  function init() {
    particles.length = 0;
    for (let i = 0; i < COUNT; i++) {
      const p = /** @type {any} */ ({});
      spawn(p, true);
      particles.push(p);
    }
  }

  function step(t) {
    if (!running) return;
    // Frame-rate independent: scale velocities by ~16ms baseline.
    const dt = lastT ? Math.min(48, t - lastT) : 16;
    lastT = t;
    const k = dt / 16;

    ctx.clearRect(0, 0, w, h);
    // `lighter` (additive) blending makes overlapping motes glow brighter
    // — perfect for sparkles against a dark photographic base.
    ctx.globalCompositeOperation = 'lighter';

    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];

      p.x += p.vx * k;
      p.y += p.vy * k;
      p.twinkle += p.twinkleSpeed * k;

      // Soft cursor attraction. Falls off with distance; intentionally
      // weak so it feels like a breeze, not a vortex.
      if (mouse.active) {
        const dx = mouse.x - p.x;
        const dy = mouse.y - p.y;
        const d2 = dx * dx + dy * dy;
        const R  = 220;
        if (d2 < R * R && d2 > 0.0001) {
          const dist = Math.sqrt(d2);
          const f = (1 - dist / R) * 0.05;
          p.vx += (dx / dist) * f * k;
          p.vy += (dy / dist) * f * k;
        }
      }

      // Gentle damping + persistent upward drift.
      p.vx *= 0.985;
      p.vy = p.vy * 0.99 - 0.0009 * k;

      if (p.y < -p.size || p.x < -p.size || p.x > w + p.size) {
        spawn(p, false);
        continue;
      }

      const a = p.alpha * (0.55 + 0.45 * Math.sin(p.twinkle));
      ctx.globalAlpha = a;
      const sprite = sprites[p.spriteIdx];
      ctx.drawImage(sprite, p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }

    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    raf = requestAnimationFrame(step);
  }

  function onPointer(e) {
    const rect = canvas.getBoundingClientRect();
    // Hit-test: ignore pointer events that fall outside the canvas's
    // current rendered area (handles the idle phase being scrolled or
    // a phase being hidden via display:none → 0×0).
    if (
      rect.width <= 0 || rect.height <= 0 ||
      e.clientX < rect.left || e.clientX > rect.right ||
      e.clientY < rect.top  || e.clientY > rect.bottom
    ) {
      mouse.active = false;
      return;
    }

    mouse.x = e.clientX - rect.left;
    mouse.y = e.clientY - rect.top;
    mouse.active = true;

    // Also publish normalised coords (0..100) for any CSS that wants
    // to react — e.g. the cursor-tracked halo over the hero photo.
    if (surface) {
      const mx = (mouse.x / rect.width)  * 100;
      const my = (mouse.y / rect.height) * 100;
      surface.style.setProperty('--mx', mx.toFixed(1) + '%');
      surface.style.setProperty('--my', my.toFixed(1) + '%');
    }
  }
  function onLeave() {
    mouse.active = false;
  }

  function onVis() {
    if (document.hidden) {
      running = false;
      cancelAnimationFrame(raf);
      raf = 0;
    } else if (!raf) {
      running = true;
      lastT = 0;
      raf = requestAnimationFrame(step);
    }
  }

  // Boot.
  resize();
  init();
  raf = requestAnimationFrame(step);

  const ro = new ResizeObserver(() => { resize(); init(); });
  ro.observe(canvas);

  // Pause rendering when the canvas leaves the viewport (e.g. user has
  // scrolled deep into the about section, or the LOGIN canvas is in a
  // hidden phase). Saves CPU without disturbing the visual state.
  let io = null;
  if ('IntersectionObserver' in window) {
    io = new IntersectionObserver((entries) => {
      const visible = entries[0]?.isIntersecting;
      if (visible && !raf && !document.hidden) {
        running = true;
        lastT = 0;
        raf = requestAnimationFrame(step);
      } else if (!visible && raf) {
        running = false;
        cancelAnimationFrame(raf);
        raf = 0;
      }
    }, { threshold: 0.02 });
    io.observe(canvas);
  }

  document.addEventListener('visibilitychange', onVis);
  // Listen on document so the script still receives pointer events
  // even when the hero photo container is `pointer-events:none`. The
  // `onPointer` handler hit-tests against the canvas rect so motion
  // outside the hero region is ignored.
  document.addEventListener('pointermove', onPointer, { passive: true });
  document.addEventListener('pointerleave', onLeave);

  return function stop() {
    cancelAnimationFrame(raf);
    raf = 0;
    running = false;
    ro.disconnect();
    if (io) io.disconnect();
    document.removeEventListener('visibilitychange', onVis);
    document.removeEventListener('pointermove', onPointer);
    document.removeEventListener('pointerleave', onLeave);
  };
}
