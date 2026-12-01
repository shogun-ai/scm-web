import { createEmblemBuffers, createParticles, createStyles as createDustStyles, drawEmblemParticles } from '../intro/emblemParticles';
import { journeyLink } from '../journey/journeyLink';
import { TAU, drawGlow, frac, hash, smooth } from './engine';

/*
 * "Итгэлийн эргэлт" — the compounding cycle, in the intro's dust.
 * Grains rise from the ground (people, trust) and stream upward along a wide helix that
 * opens as it climbs: savings turn, compound and rise. The grains use the intro's own
 * particle material (shared emblemParticles renderer): near grains are larger and brighter,
 * far ones smaller and dimmer as the vortex turns; a few grains sparkle.
 */
const TURNS = 2.15;
const STRANDS = 26;

export function createSpiralScene(quality) {
  const COUNT = Math.round((quality.small ? 2400 : 5600) * (quality.lowEnd ? 0.6 : 1));
  const dust = createParticles(COUNT);
  const buffers = createEmblemBuffers(COUNT);
  const start = new Float32Array(COUNT * 3);
  const scale = new Float32Array(COUNT);
  const v0 = new Float32Array(COUNT);
  const speed = new Float32Array(COUNT);
  const across = new Float32Array(COUNT);
  const radial = new Float32Array(COUNT);
  const spread = new Float32Array(COUNT);
  const lift = new Float32Array(COUNT);
  for (let i = 0; i < COUNT; i += 1) {
    v0[i] = hash(i * 0.731 + 0.1);
    speed[i] = 0.016 + hash(i * 1.913 + 0.4) * 0.014;
    // Most grains travel in strands (density variation); the rest drift between them.
    const strand = i % STRANDS;
    const inStrand = hash(i * 3.71 + 0.9) < 0.72;
    across[i] = inStrand ? (strand / (STRANDS - 1)) * 2 - 1 + (hash(i * 5.3) - 0.5) * 0.05 : hash(i * 6.1 + 0.2) * 2 - 1;
    radial[i] = (hash(i * 7.7 + 0.5) - 0.5) * (inStrand ? 0.02 : 0.08);
    spread[i] = hash(i * 2.17 + 0.3) * 2 - 1;
    lift[i] = hash(i * 8.91 + 0.6);
  }
  const SPARKS = quality.small ? 6 : 12;
  let styles = null; let stylesFor = null;
  const state = { gather: 0, scatter: 0, elapsed: 0, fade: 1, centerX: 0, centerY: 0, radius: 1, small: quality.small, start, scale };

  function draw(ctx, env) {
    const { W, H, t, palette, reveal } = env;
    if (stylesFor !== env.palette) { styles = createDustStyles(); stylesFor = env.palette; }
    const s = Math.min(W, H * 0.9);
    const R = s * 0.5; // emblem units → px
    const spin = t * 0.26 + env.px * 0.35;
    const pitch = 0.28 + env.py * 0.05 + 0.04 * Math.sin(t * 0.21);
    const cp = Math.cos(pitch); const sp = Math.sin(pitch);
    const height = (H * 0.64) / R;
    const baseY = H * 0.87;
    const axisX = W * 0.45;
    const flow = env.reduced ? 0 : t;
    const revealV = reveal * 1.1;
    // Scroll hand-off: as the hero leaves, the vortex loosens and its dust pours down into the page.
    const disperse = journeyLink.heroDisperse;

    for (let i = 0; i < COUNT; i += 1) {
      // Uniform flow mapped so grains stay evenly dense as the helix widens.
      const v = frac(v0[i] + flow * speed[i]) ** 0.62;
      const a = v * TURNS * TAU + spin;
      const radius = (0.14 + 0.68 * v ** 0.85) * (1 + 0.06 * Math.sin(t * 0.37 + v * 4));
      const lean = 0.12 * v + 0.06 * Math.sin(t * 0.23 + v * 2.2);
      const beta = v * 5.2 - t * 0.33 + 0.4 * Math.sin(t * 0.19 + v * 3);
      const w = across[i] * (0.05 + 0.12 * v) * (1 + 0.15 * Math.sin(t * 0.29 + v * 6));
      const r = radius + w * Math.sin(beta) + radial[i];
      let x = Math.cos(a) * r + lean;
      const z = Math.sin(a) * r;
      let y = -v * height + w * Math.cos(beta);
      // Foot: grains begin scattered along the ground and sweep into the stream.
      const loose = (1 - smooth(0, 0.14, v)) ** 2;
      x += loose * (spread[i] * 0.84);
      y += loose * (lift[i] * 0.1);
      if (disperse > 0) {
        const seed = dust[i].seed;
        x += Math.cos(seed) * 0.5 * disperse;
        y += (0.4 + Math.sin(seed * 1.7) * 0.5) * height * 0.5 * disperse * disperse;
      }
      start[i * 3] = x;
      start[i * 3 + 1] = y * cp + z * sp; // seen slightly from above
      start[i * 3 + 2] = z * cp - y * sp * 0.15;
      // Taper at both ends; grow in from the ground on first appearance.
      let grain = smooth(0, 0.05, v) * (1 - smooth(0.86, 1, v));
      if (reveal < 1) grain *= smooth(revealV, revealV - 0.08, v);
      scale[i] = grain * (1 - smooth(0.35, 1, disperse));
    }
    state.elapsed = t; state.centerX = axisX; state.centerY = baseY; state.radius = R;
    drawEmblemParticles(ctx, dust, buffers, styles, state);
    ctx.globalCompositeOperation = 'lighter';

    // Occasional sparkle: a slow twinkle on a few near-side grains (well under 3 Hz).
    for (let k = 0; k < SPARKS; k += 1) {
      const cycle = t * 0.32 + k * 0.618;
      const i = Math.floor(hash(Math.floor(cycle) * 3.1 + k * 17.7) * COUNT);
      const twinkle = Math.sin(Math.PI * frac(cycle)) ** 6;
      if (scale[i] < 0.5 || start[i * 3 + 2] > 0) continue;
      drawGlow(ctx, palette, buffers.px[i], buffers.py[i], s * 0.02, twinkle * 0.85 * reveal);
    }
  }

  return { stillTime: 5.2, bloom: false, draw };
}
