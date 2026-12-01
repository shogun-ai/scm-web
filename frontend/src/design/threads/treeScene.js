import { createEmblemBuffers, createParticles, createStyles as createDustStyles, drawEmblemParticles, emblemSource, sampleEmblem } from '../intro/emblemParticles';
import { TAU, drawGlow, frac, hash, lerp, smooth } from './engine';

/*
 * "Итгэлийн мод" — bond slide, made entirely of the intro's dust.
 * Grains rise from the roots (investors' trust) like sap, up a twisting trunk and out through
 * four levels of branches into a full crown whose twig tips glow (returns). The crown then
 * disperses and the same grains gather into the Солонго Капитал emblem exactly as in the intro
 * (shared emblemParticles renderer and sampling), hold, scatter and flow back into the tree.
 * Loop (15 s): tree 0–4.5 · disperse 4.5–6 · gather 5.4–8 · emblem 8–10.6 · back 10.6–13.4 · tree.
 */
const CYCLE = 15;
const LEVELS = [0.4, 0.53, 0.66, 0.79]; // v where the bundle splits
const SPREAD = [0.42, 0.36, 0.31, 0.27]; // branch angle per level (radians)
const LENGTH = [0.16, 0.13, 0.1, 0.085]; // segment length per level (× s)
const HALF = [0.024, 0.016, 0.011, 0.007, 0.004]; // bundle half-width per level (× s)
const LEAVES = 16;
const NODES = 31;
const DEPTH = Array.from({ length: NODES }, (_, n) => Math.floor(Math.log2(n + 1)));
// Per-node variation so the crown grows like a tree, not a diagram.
const NODE_SPREAD = Array.from({ length: NODES }, (_, c) => 0.72 + 0.5 * hash(c * 3.3 + 1));
const NODE_LENGTH = Array.from({ length: NODES }, (_, c) => 0.8 + 0.4 * hash(c * 5.1 + 2));
const NODE_LEAN = Array.from({ length: NODES }, (_, c) => (hash(c * 7.7 + 3) - 0.5) * 0.24);

export function createTreeScene(quality) {
  const N = 96; // virtual threads the grains travel along
  const COUNT = Math.round((quality.small ? 2000 : 4600) * (quality.lowEnd ? 0.6 : 1));

  const across = new Float32Array(N);
  const rootX = new Float32Array(N);
  const rootY = new Float32Array(N);
  const phase = new Float32Array(N);
  const leaf = new Uint8Array(N);
  const localU = [0, 1, 2, 3].map(() => new Float32Array(N));
  for (let i = 0; i < N; i += 1) {
    across[i] = (i / (N - 1)) * 2 - 1;
    rootX[i] = across[i] * 0.85 + (hash(i * 2.3) - 0.5) * 0.3;
    rootY[i] = 0.25 + hash(i * 5.7) * 0.75;
    phase[i] = hash(i * 1.37) * TAU;
    leaf[i] = Math.min(LEAVES - 1, Math.floor((i / N) * LEAVES));
    for (let l = 0; l < 4; l += 1) {
      const size = N / 2 ** (l + 1);
      localU[l][i] = ((i % size) / Math.max(1, size - 1)) * 2 - 1;
    }
  }
  const nodeX = new Float32Array(NODES); const nodeY = new Float32Array(NODES); const nodeA = new Float32Array(NODES);

  // The grains: the intro's particles (size, light, lag, emblem target) plus a place in the tree.
  const dust = createParticles(COUNT);
  const buffers = createEmblemBuffers(COUNT);
  const start = new Float32Array(COUNT * 3);
  const scale = new Float32Array(COUNT);
  const thread = new Uint8Array(COUNT);
  const v0 = new Float32Array(COUNT);
  const speed = new Float32Array(COUNT);
  const jitterX = new Float32Array(COUNT);
  const jitterY = new Float32Array(COUNT);
  for (let d = 0; d < COUNT; d += 1) {
    thread[d] = Math.floor(hash(d * 1.731 + 0.2) * N);
    v0[d] = hash(d * 2.917 + 0.7);
    speed[d] = 0.028 + hash(d * 4.13 + 0.5) * 0.03;
    jitterX[d] = (hash(d * 5.9 + 0.1) - 0.5) * 2;
    jitterY[d] = (hash(d * 6.7 + 0.3) - 0.5) * 2;
  }
  let emblemReady = false;
  const image = new Image();
  image.decoding = 'async';
  image.onload = () => { emblemReady = sampleEmblem(image, dust); };
  image.src = emblemSource;
  let styles = null; let stylesFor = null;
  const state = { gather: 0, scatter: 0, elapsed: 0, fade: 1, centerX: 0, centerY: 0, radius: 1, small: quality.small, start, scale };

  let outX = 0; let outY = 0; // treePoint output (no per-point allocation)

  // Node 0 = trunk top; children of node n are 2n+1, 2n+2.
  function buildCrown(tx, ty, s, t, offX) {
    nodeX[0] = tx; nodeY[0] = ty; nodeA[0] = -Math.PI / 2 + Math.sin(t * 0.35) * 0.04 + offX * 0.05;
    for (let n = 0; n < 15; n += 1) {
      const level = DEPTH[n];
      for (let side = 0; side < 2; side += 1) {
        const c = 2 * n + 1 + side;
        const a = nodeA[n] + (side ? 1 : -1) * SPREAD[level] * NODE_SPREAD[c] + NODE_LEAN[c] + 0.05 * (level + 1) * Math.sin(t * 0.5 + c * 1.3);
        nodeA[c] = a;
        nodeX[c] = nodeX[n] + Math.cos(a) * LENGTH[level] * NODE_LENGTH[c] * s;
        nodeY[c] = nodeY[n] + Math.sin(a) * LENGTH[level] * NODE_LENGTH[c] * s;
      }
    }
  }

  function treePoint(i, v, s, t, gx, gy, trunkLen) {
    if (v < 0.2) { // roots → trunk base
      const e = smooth(0, 0.2, v);
      const rx = gx + rootX[i] * s * 0.36; const ry = gy + rootY[i] * s * 0.13;
      outX = lerp(rx, gx + across[i] * s * 0.03, e); outY = lerp(ry, gy, e * e) + Math.sin(Math.PI * e) * s * 0.025;
      return;
    }
    if (v < LEVELS[0]) { // trunk: a rope of threads twisting upward
      const a = (v - 0.2) / (LEVELS[0] - 0.2);
      const th = a * 5.5 - t * 0.35 + across[i] * 0.5;
      const halfW = s * (0.028 + 0.032 * (1 - a) ** 3);
      outX = gx + across[i] * halfW * Math.cos(th) + Math.sin(t * 0.35) * s * 0.012 * a * a;
      outY = gy - a * trunkLen + across[i] * halfW * 0.25 * Math.sin(th);
      return;
    }
    let level = 0;
    while (level < 3 && v >= LEVELS[level + 1]) level += 1;
    const vEnd = level < 3 ? LEVELS[level + 1] : 1;
    const a = (v - LEVELS[level]) / (vEnd - LEVELS[level]);
    const child = 2 ** (level + 1) - 1 + (leaf[i] >> (3 - level));
    const parent = (child - 1) >> 1;
    const sx = nodeX[parent]; const sy = nodeY[parent];
    const len = LENGTH[level] * NODE_LENGTH[child] * s;
    const kx = sx + Math.cos(nodeA[parent]) * len * 0.45; const ky = sy + Math.sin(nodeA[parent]) * len * 0.45;
    const ia = 1 - a;
    const bx = ia * ia * sx + 2 * ia * a * kx + a * a * nodeX[child];
    const by = ia * ia * sy + 2 * ia * a * ky + a * a * nodeY[child];
    const nxv = -Math.sin(nodeA[child]); const nyv = Math.cos(nodeA[child]);
    const twig = level === 3 ? a * a * s * 0.07 : 0; // last segment fans into twigs
    const off = localU[level][i] * (lerp(HALF[level], HALF[level + 1], a) * s + twig) + Math.sin(v * 16 + phase[i] + t * 0.8) * s * 0.0025;
    outX = bx + nxv * off; outY = by + nyv * off;
  }

  function draw(ctx, env) {
    const { W, H, t, palette, reveal } = env;
    if (stylesFor !== env.palette) { styles = createDustStyles(); stylesFor = env.palette; }
    const s = Math.min(W, H * 0.85);
    const gx = W * 0.5 + env.px * 8; const gy = H * 0.8 + env.py * 5;
    const trunkLen = s * 0.22;
    buildCrown(gx + Math.sin(t * 0.35) * s * 0.012, gy - trunkLen, s, t, env.px);

    // Phase.
    const tau = env.reduced || !emblemReady ? 2.5 : frac(t / CYCLE) * CYCLE;
    const back = smooth(10.6, 13.4, tau);
    const disperse = tau < 10.6 ? smooth(4.5, 6.2, tau) : 0;
    const swirl = Math.sin(Math.PI * back) * 0.5;
    state.gather = tau < 10.6 ? smooth(5.4, 8, tau) : 1 - back;
    const crownLight = tau < 10.6 ? 1 - smooth(4.5, 5.2, tau) : smooth(12.8, 13.6, tau);

    const radius = s * 0.3; const cx = gx; const cy = gy - s * 0.38;
    const flow = env.reduced ? 0 : t;
    const revealV = reveal * 1.12;
    const jitter = s * 0.006;
    for (let d = 0; d < COUNT; d += 1) {
      const p = dust[d];
      // Sap: every grain keeps climbing its thread, roots → trunk → branches → twig.
      const v = frac(v0[d] + flow * speed[d]) ** 0.75; // more grains reach the crown
      treePoint(thread[d], v, s, t, gx, gy, trunkLen);
      let x = (outX + jitterX[d] * jitter - cx) / radius;
      let y = (outY + jitterY[d] * jitter - cy) / radius;
      if (disperse > 0) { // lift off the branches into drifting dust
        x += Math.cos(p.seed) * 0.35 * disperse + Math.sin(t * 1.3 + p.seed) * 0.04 * disperse;
        y += Math.sin(p.seed * 1.7) * 0.3 * disperse - 0.12 * disperse;
      }
      if (swirl > 0) { x += Math.cos(p.seed) * swirl; y += Math.sin(p.seed * 1.7) * swirl; }
      start[d * 3] = x; start[d * 3 + 1] = y; start[d * 3 + 2] = (p.light - 0.5) * 0.5;
      // Grains fade in at the roots and out at the twigs; all of them form the emblem.
      let grain = smooth(0, 0.04, v) * (1 - smooth(0.95, 1, v));
      if (reveal < 1) grain *= smooth(revealV, revealV - 0.1, v);
      scale[d] = lerp(grain, 1, smooth(0, 0.5, state.gather));
    }

    ctx.lineWidth = 0.6;
    ctx.strokeStyle = palette.grid[Math.max(0, Math.round(5 * smooth(0, 0.6, reveal) * crownLight))];
    ctx.beginPath(); ctx.moveTo(gx - s * 0.46, gy); ctx.lineTo(gx + s * 0.46, gy); ctx.stroke();

    state.elapsed = t; state.centerX = cx; state.centerY = cy; state.radius = radius;
    drawEmblemParticles(ctx, dust, buffers, styles, state);
    ctx.globalCompositeOperation = 'lighter';

    // Twig lights (returns), resting while the emblem holds.
    const crownOn = smooth(0.9, 1, reveal) * crownLight;
    if (crownOn > 0.01) {
      for (let g = 0; g < LEAVES; g += 1) {
        const n = 15 + g;
        drawGlow(ctx, palette, nodeX[n] + Math.cos(nodeA[n]) * s * 0.03, nodeY[n] + Math.sin(nodeA[n]) * s * 0.03, s * 0.03, crownOn * (0.45 + 0.3 * Math.sin(t * 1.1 + g * 1.7)));
      }
    }
  }

  return { stillTime: 2.5, bloom: false, draw };
}
