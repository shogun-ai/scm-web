/*
 * Shared "thread light" renderer for the public hero art.
 * A scene fills per-thread polylines every frame; the engine owns the canvas,
 * theme palette, frame loop (pause/visibility/reduced motion), colour-bucketed
 * stroking (~100 strokes per frame), light pulses and a cheap bloom.
 */

export const TAU = Math.PI * 2;
export const HUES = 12;
export const ALPHAS = 16;
// Geometric alpha levels (25% apart): no visible brightness steps between chunks, even on faint threads.
const ALPHA_RATIO = 1.25;
const LOG_RATIO = Math.log(ALPHA_RATIO);
export const CHUNK = 4;
export const clamp01 = x => (x < 0 ? 0 : x > 1 ? 1 : x);
export const smooth = (a, b, x) => { const k = clamp01((x - a) / (b - a)); return k * k * (3 - 2 * k); };
export const frac = x => x - Math.floor(x);
export const hash = n => frac(Math.sin(n * 127.1 + 311.7) * 43758.5453);
export const lerp = (a, b, k) => a + (b - a) * k;
const mixRgb = (a, b, k) => a.map((c, i) => c + (b[i] - c) * k);

function rgbToHsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b); const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}
function hslToRgb([h, s, l]) {
  if (!s) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s; const p = 2 * l - q;
  const ch = t => { t = frac(t); return t < 1 / 6 ? p + (q - p) * 6 * t : t < 0.5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
  return [ch(h + 1 / 3) * 255, ch(h) * 255, ch(h - 1 / 3) * 255];
}
const hueShift = (rgb, degrees) => { const [h, s, l] = rgbToHsl(rgb); return hslToRgb([h + degrees / 360, s, l]); };
const rgba = (c, a) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a.toFixed(3)})`;

/** Theme-derived styles, built once per theme so frame loops never build colour strings. */
export function createPalette() {
  const css = getComputedStyle(document.documentElement);
  const read = (name, fallback) => {
    const channels = css.getPropertyValue(name).trim().split(/\s+/).map(Number);
    return channels.length === 3 && channels.every(Number.isFinite) ? channels : fallback;
  };
  const accent = read('--accent-rgb', [229, 88, 63]);
  const soft = read('--accent-soft-rgb', [255, 180, 138]);
  const white = [246, 244, 238];
  // Cyclic prismatic ramp around the theme accent (Солонго): a sheen, never a rainbow stripe.
  const stops = [
    mixRgb(accent, white, 0.22), soft, mixRgb(soft, white, 0.62),
    mixRgb(hueShift(soft, 38), white, 0.18), soft, mixRgb(hueShift(soft, -34), white, 0.12),
  ];
  const styles = [];
  for (let h = 0; h < HUES; h += 1) {
    const pos = (h / HUES) * stops.length;
    const c = mixRgb(stops[Math.floor(pos)], stops[(Math.floor(pos) + 1) % stops.length], pos - Math.floor(pos));
    for (let a = 1; a <= ALPHAS; a += 1) styles.push(rgba(c, 0.82 * ALPHA_RATIO ** (a - ALPHAS)));
  }
  const pale = mixRgb(soft, white, 0.72);
  const ramp = (colour, max, steps = 8) => Array.from({ length: steps }, (_, a) => rgba(colour, ((a + 1) / steps) * max));
  const sprite = document.createElement('canvas');
  sprite.width = sprite.height = 64;
  const sc = sprite.getContext('2d');
  const glow = sc.createRadialGradient(32, 32, 0, 32, 32, 32);
  glow.addColorStop(0, rgba(white, 0.95));
  glow.addColorStop(0.18, rgba(pale, 0.55));
  glow.addColorStop(0.5, rgba(soft, 0.12));
  glow.addColorStop(1, rgba(soft, 0));
  sc.fillStyle = glow;
  sc.fillRect(0, 0, 64, 64);
  return {
    styles,
    pulse: [0.16, 0.38, 0.72, 1].map(a => rgba(pale, a)),
    core: ramp(pale, 0.95),
    faint: ramp(mixRgb(soft, white, 0.35), 0.3),
    grid: ramp(mixRgb(soft, white, 0.5), 0.12),
    node: rgba(mixRgb(soft, white, 0.5), 0.55),
    sprite,
  };
}

export function threadQuality() {
  const small = window.innerWidth < 700;
  const lowEnd = (navigator.hardwareConcurrency || 8) <= 4 || Boolean(navigator.connection?.saveData);
  return {
    small,
    lowEnd,
    frameMs: small || lowEnd ? 1000 / 30 : 0,
    dprCap: small ? 1.75 : 2,
    bloom: !small && !lowEnd,
    lineWidth: small ? 1 : 0.85,
  };
}

/** Polyline storage for N threads × (S + 1) points plus allocation-free colour bucketing. */
export function createThreadBuffer(N, S) {
  const PTS = S + 1;
  const CH = S / CHUNK;
  return {
    N, S, PTS, CH,
    X: new Float32Array(N * PTS),
    Y: new Float32Array(N * PTS),
    chunkBucket: new Int16Array(N * CH),
    counts: new Int32Array(HUES * ALPHAS),
    starts: new Int32Array(HUES * ALPHAS),
    order: new Int32Array(N * CH),
  };
}

/** Bucket index for (sheen position 0..1, alpha 0..1); -1 when invisible. */
// Ordered dither so neighbouring chunks don't share alpha steps (no visible blocks on faint sheets).
const DITHER = Float32Array.from({ length: 64 }, (_, k) => hash(k * 12.9898 + 4.1) - 0.5);
export const ditherAt = (i, j) => DITHER[(i * 37 + j * 11) & 63];

export function bucketOf(hue, alpha, dither = 0) {
  if (alpha <= 0) return -1;
  const ai = Math.min(ALPHAS, Math.round(ALPHAS + Math.log(alpha * 1.146) / LOG_RATIO + dither));
  if (ai < 1) return -1;
  // The same dither, decorrelated, staggers sheen-colour boundaries between neighbouring threads.
  const hueDither = dither ? ((frac(dither * 7.31 + 0.5) - 0.5) * 2) / HUES : 0;
  return (Math.floor(frac(hue + hueDither) * HUES) % HUES) * ALPHAS + ai - 1;
}

/** Stroke every thread chunk; `shade(i, j)` returns a bucket for the chunk centred on sample j. */
export function strokeThreads(ctx, buf, palette, shade, lineWidth) {
  const { N, CH, PTS, X, Y, chunkBucket, counts, starts, order } = buf;
  const buckets = counts.length;
  counts.fill(0);
  for (let i = 0; i < N; i += 1) {
    for (let c = 0; c < CH; c += 1) {
      const b = shade(i, c * CHUNK + (CHUNK >> 1));
      chunkBucket[i * CH + c] = b;
      if (b >= 0) counts[b] += 1;
    }
  }
  let run = 0;
  for (let b = 0; b < buckets; b += 1) { starts[b] = run; run += counts[b]; counts[b] = 0; }
  for (let k = 0; k < N * CH; k += 1) { const b = chunkBucket[k]; if (b >= 0) { order[starts[b] + counts[b]] = k; counts[b] += 1; } }
  ctx.lineWidth = lineWidth;
  // Butt caps: chunks share endpoints, round caps would double up into visible seams.
  ctx.lineCap = 'butt';
  for (let b = 0; b < buckets; b += 1) {
    const n = counts[b];
    if (!n) continue;
    ctx.strokeStyle = palette.styles[b];
    ctx.beginPath();
    for (let m = starts[b], end = starts[b] + n; m < end; m += 1) {
      const k = order[m]; const i = (k / CH) | 0; const c = k - i * CH;
      let p = i * PTS + c * CHUNK;
      ctx.moveTo(X[p], Y[p]);
      for (let q = 0; q < CHUNK; q += 1) { p += 1; ctx.lineTo(X[p], Y[p]); }
    }
    ctx.stroke();
  }
  ctx.lineCap = 'round';
}

export function drawGlow(ctx, palette, x, y, r, alpha) {
  if (alpha <= 0.01) return;
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.drawImage(palette.sprite, x - r, y - r, r * 2, r * 2);
  ctx.globalAlpha = 1;
}

/** A comet of light along thread i from sample jTail to jHead. */
export function drawPulse(ctx, buf, palette, i, jTail, jHead, strength, glowR) {
  const { PTS, X, Y } = buf;
  const base = i * PTS;
  ctx.lineWidth = 1.25;
  for (let seg = 0; seg < 4; seg += 1) {
    const j0 = jTail + Math.floor(((jHead - jTail) * seg) / 4);
    const j1 = jTail + Math.floor(((jHead - jTail) * (seg + 1)) / 4);
    if (j1 <= j0) continue;
    ctx.globalAlpha = strength;
    ctx.strokeStyle = palette.pulse[seg];
    ctx.beginPath();
    ctx.moveTo(X[base + j0], Y[base + j0]);
    for (let j = j0 + 1; j <= j1; j += 1) ctx.lineTo(X[base + j], Y[base + j]);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  drawGlow(ctx, palette, X[base + jHead], Y[base + jHead], glowR, strength * 0.9);
}

/**
 * Canvas controller. `createScene(quality)` returns `{ stillTime, draw(ctx, env), drawOver?(ctx, env) }`.
 * env: { W, H, t, reveal, px, py, palette, quality, reduced } (one reused object).
 */
export function createThreadRenderer(canvas, { reduced, createScene }) {
  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) return null;
  const quality = threadQuality();
  const scene = createScene(quality);
  const env = { W: 0, H: 0, t: reduced ? scene.stillTime : 0, reveal: reduced ? 1 : 0, px: 0, py: 0, palette: createPalette(), quality, reduced };
  let bloom = null;
  let dpr = 1; let tx = 0; let ty = 0;
  let raf = 0; let last = 0; let running = false;
  let costSum = 0; let costFrames = 0;

  function draw() {
    if (!env.W || !env.H) return;
    const began = import.meta.env.DEV ? performance.now() : 0;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, env.W, env.H);
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    scene.draw(ctx, env);
    ctx.globalAlpha = 1;
    if (bloom && scene.bloom !== false) {
      // A quarter-resolution copy added back softens the light into silk.
      const bc = bloom.getContext('2d');
      bc.globalCompositeOperation = 'copy';
      bc.imageSmoothingQuality = 'high';
      bc.drawImage(canvas, 0, 0, bloom.width, bloom.height);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 0.55;
      ctx.drawImage(bloom, 0, 0, canvas.width, canvas.height);
      ctx.globalAlpha = 1;
    }
    if (scene.drawOver) {
      // Layers that must keep their own look (e.g. the intro emblem dust) skip the bloom.
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = 'lighter';
      scene.drawOver(ctx, env);
      ctx.globalAlpha = 1;
    }
    ctx.globalCompositeOperation = 'source-over';
    if (import.meta.env.DEV) {
      costSum += performance.now() - began; costFrames += 1;
      if (costFrames >= 60) { canvas.dataset.drawMs = (costSum / costFrames).toFixed(2); costSum = 0; costFrames = 0; }
    }
  }

  const frame = now => {
    raf = requestAnimationFrame(frame);
    if (quality.frameMs && last && now - last < quality.frameMs - 1) return;
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    env.t += dt;
    if (env.reveal < 1) env.reveal = Math.min(1, env.reveal + dt / 2.4);
    env.px += (tx - env.px) * 0.045; env.py += (ty - env.py) * 0.045;
    draw();
  };

  return {
    resize() {
      const rect = canvas.getBoundingClientRect();
      env.W = Math.max(1, rect.width); env.H = Math.max(1, rect.height);
      dpr = Math.min(quality.dprCap, window.devicePixelRatio || 1);
      canvas.width = Math.round(env.W * dpr); canvas.height = Math.round(env.H * dpr);
      if (quality.bloom) {
        bloom = bloom || document.createElement('canvas');
        bloom.width = Math.max(1, Math.round(canvas.width / 4));
        bloom.height = Math.max(1, Math.round(canvas.height / 4));
      }
      if (!running) draw();
    },
    setRunning(next) {
      const go = next && !reduced;
      if (go === running) return;
      running = go;
      if (go) { last = 0; raf = requestAnimationFrame(frame); } else { cancelAnimationFrame(raf); raf = 0; }
    },
    setPointer(x, y) { tx = x; ty = y; },
    retheme() { env.palette = createPalette(); if (!running) draw(); },
    destroy() { cancelAnimationFrame(raf); running = false; },
  };
}
