// Shared emblem dust: sampling, styles and the per-frame renderer used by the intro and the bond-slide tree.
import emblemSource from '../../assets/logo-white.png';

export { emblemSource };

export const TAU = Math.PI * 2;
export const DEPTH_LEVELS = 14;
export const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = value => { const t = clamp(value); return t * t * (3 - 2 * t); };
export const easeOutQuad = value => { const t = clamp(value); return 1 - (1 - t) ** 2; };

export function seededRandom(seed) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function createParticles(count) {
  const random = seededRandom(197901);
  return Array.from({ length: count }, () => ({
    logo: [(random() - 0.5) * 1.6, (random() - 0.5) * 1.6, (random() - 0.5) * 0.12],
    start: [(random() - 0.5) * 6, (random() - 0.5) * 4.5, (random() - 0.5) * 4],
    burst: [0, 0, 0],
    size: 0.55 + random() * 0.95,
    light: random(),
    seed: random() * TAU,
    lag: random() * 0.22,
  }));
}

// Outward burst target: away from the emblem centre, with jitter, slightly towards the viewer.
export function assignBurst(particles) {
  const rnd = seededRandom(88123);
  particles.forEach(particle => {
    const [x, y] = particle.logo;
    const length = Math.hypot(x, y);
    const angle = (length > 0.02 ? Math.atan2(y, x) : rnd() * TAU) + (rnd() - 0.5) * 0.7;
    const distance = 1.7 + rnd() * 2.6 + length * 1.1;
    particle.burst = [Math.cos(angle) * distance, Math.sin(angle) * distance, -rnd() * 1.6];
  });
}

// Samples the emblem (left third of the horizontal logo, without the wordmark).
export function sampleEmblem(image, particles) {
  if (!image.naturalWidth || !image.naturalHeight) return false;
  const sampler = document.createElement('canvas');
  sampler.width = 160; sampler.height = 160;
  const context = sampler.getContext('2d', { willReadFrequently: true });
  if (!context) return false;
  context.drawImage(image, 0, 0, image.naturalWidth / 3, image.naturalHeight, 0, 0, 160, 160);
  const pixels = context.getImageData(0, 0, 160, 160).data;
  const points = [];
  let left = 160; let right = 0; let top = 160; let bottom = 0;
  for (let y = 0; y < 160; y += 1) {
    for (let x = 0; x < 160; x += 1) {
      const offset = (y * 160 + x) * 4;
      if (pixels[offset + 3] > 100 && pixels[offset] + pixels[offset + 1] + pixels[offset + 2] > 300) {
        points.push([x, y]);
        left = Math.min(left, x); right = Math.max(right, x);
        top = Math.min(top, y); bottom = Math.max(bottom, y);
      }
    }
  }
  if (points.length < 40) return false;
  const rnd = seededRandom(4219);
  const width = Math.max(1, right - left);
  const height = Math.max(1, bottom - top);
  const ratio = image.naturalWidth / 3 / image.naturalHeight;
  const extent = Math.max(width * ratio, height);
  particles.forEach(particle => {
    const point = points[Math.floor(rnd() * points.length)];
    // Soft, dusty edges: a small triangular-distributed jitter around each sampled pixel.
    const jx = (rnd() + rnd() - 1) * 0.045;
    const jy = (rnd() + rnd() - 1) * 0.045;
    particle.logo = [
      ((point[0] + rnd() - (left + right) / 2) * ratio / extent) * 2 + jx,
      ((point[1] + rnd() - (top + bottom) / 2) / extent) * 2 + jy,
      (rnd() - 0.5) * 0.1,
    ];
  });
  return true;
}

// Pre-built fill styles: DEPTH_LEVELS × 2 tones × ALPHA_STEPS, so the frame loop never builds colour strings.
export const ALPHA_STEPS = 24;
export function createStyles() {
  const css = getComputedStyle(document.documentElement);
  const read = (name, fallback) => {
    const channels = css.getPropertyValue(name).trim().split(/\s+/).map(Number);
    return channels.length === 3 && channels.every(Number.isFinite) ? channels : fallback;
  };
  const accent = read('--accent-rgb', [229, 88, 63]);
  const soft = read('--accent-soft-rgb', [255, 180, 138]);
  const table = [];
  for (let level = 0; level < DEPTH_LEVELS; level += 1) {
    const depthN = level / (DEPTH_LEVELS - 1);
    for (let tone = 0; tone < 2; tone += 1) {
      const base = tone ? soft : accent;
      const colour = base.map(channel => Math.round(mix(channel, 255, tone ? 0.68 : 0.18) * mix(1, 0.66, depthN)));
      for (let step = 0; step <= ALPHA_STEPS; step += 1) {
        const alpha = (tone ? 0.5 + (1 - depthN) * 0.48 : 0.3 + (1 - depthN) * 0.5) * (step / ALPHA_STEPS);
        table.push(`rgba(${colour[0]},${colour[1]},${colour[2]},${alpha.toFixed(3)})`);
      }
    }
  }
  return table;
}


/**
 * One frame of the emblem dust, exactly as the intro renders it. `start` optionally overrides each
 * particle's start position (Float32Array of x, y, z per particle, in emblem units) so another scene
 * can gather the dust from its own shapes. `scale` optionally sizes each grain (0 = not drawn).
 */
export function drawEmblemParticles(context, particles, buffers, styles, { gather, scatter, elapsed, fade, centerX, centerY, radius, small, start = null, scale = null }) {
  const { px, py, ps, bucketCount, bucketItems } = buffers;
  const count = particles.length;
  const angle = Math.sin(elapsed * 0.6) * 0.05 * smooth(gather);
  const tilt = 0.02 + Math.sin(elapsed * 0.5) * 0.02;
  const cosY = Math.cos(angle); const sinY = Math.sin(angle);
  const cosX = Math.cos(tilt); const sinX = Math.sin(tilt);

  bucketCount.fill(0);
  for (let i = 0; i < count; i += 1) {
    const grain = scale ? scale[i] : 1;
    if (grain <= 0) continue;
    const p = particles[i];
    // Staggered arrival / departure: a small per-particle lag so the emblem resolves and dissolves organically.
    const assemble = smooth((gather - p.lag) / (1 - p.lag));
    const burst = easeOutQuad((scatter - p.lag * 0.4) / (1 - p.lag * 0.4));
    const breathe = 1 + Math.sin(elapsed * 1.4 + p.seed) * 0.012;
    const sx = start ? start[i * 3] : p.start[0];
    const sy = start ? start[i * 3 + 1] : p.start[1];
    const sz = start ? start[i * 3 + 2] : p.start[2];
    let x = mix(sx, p.logo[0] * breathe, assemble);
    let y = mix(sy, p.logo[1] * breathe, assemble);
    let z = mix(sz, p.logo[2], assemble);
    if (burst > 0) { x = mix(x, p.burst[0], burst); y = mix(y, p.burst[1], burst); z = mix(z, p.burst[2], burst); }
    const rx = x * cosY - z * sinY;
    const rz0 = x * sinY + z * cosY;
    const ry = y * cosX - rz0 * sinX;
    const rz = Math.max(-2.3, y * sinX + rz0 * cosX);
    const persp = 3.55 / (3.55 + rz);
    px[i] = centerX + rx * radius * persp;
    py[i] = centerY + ry * radius * persp;
    ps[i] = p.size * persp * (small ? 0.9 : 1) * grain;
    const level = Math.floor(clamp((rz + 1.6) / 3.2) * (DEPTH_LEVELS - 1));
    const bucket = level * 2 + (p.light > 0.72 ? 1 : 0);
    bucketItems[bucket][bucketCount[bucket]++] = i;
  }

  context.globalCompositeOperation = 'lighter';
  for (let level = DEPTH_LEVELS - 1; level >= 0; level -= 1) {
    for (let highlight = 0; highlight < 2; highlight += 1) {
      const bucket = level * 2 + highlight;
      const n = bucketCount[bucket];
      if (!n) continue;
      context.fillStyle = styles[bucket * (ALPHA_STEPS + 1) + Math.round(clamp(fade) * ALPHA_STEPS)];
      context.beginPath();
      const items = bucketItems[bucket];
      for (let k = 0; k < n; k += 1) {
        const j = items[k];
        context.moveTo(px[j] + ps[j], py[j]);
        context.arc(px[j], py[j], ps[j], 0, TAU);
      }
      context.fill();
    }
  }
  context.globalCompositeOperation = 'source-over';
}

/** Typed buffers for drawEmblemParticles (allocated once). */
export function createEmblemBuffers(count) {
  return {
    px: new Float32Array(count),
    py: new Float32Array(count),
    ps: new Float32Array(count),
    bucketCount: new Uint16Array(DEPTH_LEVELS * 2),
    bucketItems: Array.from({ length: DEPTH_LEVELS * 2 }, () => new Uint16Array(count)),
  };
}
