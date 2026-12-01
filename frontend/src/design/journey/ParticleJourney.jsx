import { useEffect, useRef } from 'react';
import { ALPHA_STEPS, DEPTH_LEVELS, clamp, createParticles, emblemSource, mix, sampleEmblem, smooth } from '../intro/emblemParticles';
import { journeyLink } from './journeyLink';
import './ParticleJourney.css';

/*
 * "Тоосонцрын аялал" — the hero spiral's dust becomes a faint ambient layer behind the page,
 * glows softly around the active product card and assembles into the emblem at the end of the
 * page. Every state is a function of scroll position (smoothed), so scrolling back reverses it.
 * The grains are the intro's particles (size, light, lag, emblem sampling and assembly maths);
 * on the light paper they are drawn as theme ink instead of light.
 * One fixed canvas; it idles while the hero is on screen (the hero canvas owns that moment).
 */
const TAU = Math.PI * 2;
const hash = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

// Same table layout as the intro styles (depth × tone × alpha), pigment instead of light.
function createInkStyles() {
  const css = getComputedStyle(document.documentElement);
  const read = (name, fallback) => {
    const channels = css.getPropertyValue(name).trim().split(/\s+/).map(Number);
    return channels.length === 3 && channels.every(Number.isFinite) ? channels : fallback;
  };
  const ink = read('--accent-ink-rgb', [181, 57, 31]);
  const accent = read('--accent-rgb', [229, 88, 63]);
  const table = [];
  for (let level = 0; level < DEPTH_LEVELS; level += 1) {
    const depthN = level / (DEPTH_LEVELS - 1);
    for (let tone = 0; tone < 2; tone += 1) {
      const colour = (tone ? accent : ink).map(c => Math.round(mix(c, 255, depthN * 0.25)));
      for (let step = 0; step <= ALPHA_STEPS; step += 1) {
        const alpha = (tone ? 0.78 : 0.66) * (1 - depthN * 0.5) * (step / ALPHA_STEPS);
        table.push(`rgba(${colour[0]},${colour[1]},${colour[2]},${alpha.toFixed(3)})`);
      }
    }
  }
  const glow = document.createElement('canvas');
  glow.width = glow.height = 128;
  const g = glow.getContext('2d');
  const gradient = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, `rgba(${accent.join(',')},0.34)`);
  gradient.addColorStop(0.55, `rgba(${accent.join(',')},0.1)`);
  gradient.addColorStop(1, `rgba(${accent.join(',')},0)`);
  g.fillStyle = gradient;
  g.fillRect(0, 0, 128, 128);
  return { table, glow };
}

function createJourney(canvas, full) {
  const context = canvas.getContext('2d', { alpha: true });
  if (!context) return null;
  const count = full ? 2400 : 900;
  const particles = createParticles(count); // the intro's grains
  const ambU = new Float32Array(count); const ambW = new Float32Array(count); const depth = new Float32Array(count);
  const halo = new Uint8Array(count); const haloA = new Float32Array(count); const haloR = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    ambU[i] = hash(i * 0.917 + 0.3); ambW[i] = hash(i * 1.733 + 0.1); depth[i] = hash(i * 2.41 + 0.7);
    halo[i] = full && hash(i * 3.97 + 0.2) < 0.6 ? 1 : 0;
    haloA[i] = hash(i * 5.13 + 0.4) * TAU; haloR[i] = hash(i * 6.71 + 0.9) ** 1.6;
  }
  const px = new Float32Array(count); const py = new Float32Array(count); const ps = new Float32Array(count);
  const bucketCount = new Uint16Array(DEPTH_LEVELS * 2);
  const bucketItems = Array.from({ length: DEPTH_LEVELS * 2 }, () => new Uint16Array(count));

  let styles = createInkStyles();
  let emblemReady = false;
  const image = new Image();
  image.decoding = 'async';
  image.onload = () => { emblemReady = sampleEmblem(image, particles); };
  image.src = emblemSource;

  let W = 0; let H = 0; let dpr = 1;
  let frame = 0; let last = 0; let time = 0; let lastScroll = window.scrollY;
  let sHero = 0; let sVel = 0; let sProd = 0; let sFoot = 0; let drawn = false;
  let costSum = 0; let costFrames = 0;
  const heroEl = () => document.querySelector('.sc-hero-frame');
  const productsEl = () => document.getElementById('products');
  const finaleEl = () => document.querySelector('[data-journey="finale"]');

  const resize = () => {
    const w = window.innerWidth; const h = window.innerHeight;
    if (w === W && Math.abs(h - H) < 120 && W) return; // ignore mobile URL-bar jitter
    W = w; H = h;
    dpr = Math.min(window.devicePixelRatio || 1, full ? 1.5 : 1.25);
    canvas.width = Math.max(1, Math.round(W * dpr)); canvas.height = Math.max(1, Math.round(H * dpr));
    drawn = true;
  };

  const draw = now => {
    frame = 0;
    if (document.hidden) return;
    // Lite mode is always ~30fps; full mode drops to ~30fps while the page is not scrolling (battery).
    const idle = Math.abs(sVel) < 8 && window.scrollY === lastScroll;
    if ((!full || idle) && last && now - last < 32) { frame = requestAnimationFrame(draw); return; }
    const began = import.meta.env.DEV ? performance.now() : 0;
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
    last = now; time += dt;
    const ease = rate => 1 - Math.exp(-dt * rate);

    // Scroll-driven targets (pure functions of position), then smoothing.
    const scrollY = window.scrollY;
    const velocity = clamp((scrollY - lastScroll) / Math.max(dt, 0.001), -3000, 3000);
    lastScroll = scrollY;
    sVel += (velocity - sVel) * ease(3);
    const hero = heroEl()?.getBoundingClientRect();
    const heroP = hero ? clamp(-hero.top / Math.max(1, hero.height * 0.85)) : 1;
    sHero += (heroP - sHero) * ease(6);
    journeyLink.heroDisperse = smooth(clamp((sHero - 0.05) / 0.85));
    let prodTarget = 0; let card = null;
    if (full) {
      const section = productsEl()?.getBoundingClientRect();
      if (section) prodTarget = 1 - smooth(clamp((Math.abs(section.top + section.height / 2 - H / 2) / H - 0.18) / 0.32));
      if (prodTarget > 0.01 || sProd > 0.01) card = document.querySelector('#products .sc-cf-card.is-active')?.getBoundingClientRect() || null;
      if (!card) prodTarget = 0;
    }
    sProd += (prodTarget - sProd) * ease(4);
    const finale = full ? finaleEl()?.getBoundingClientRect() : null;
    const footTarget = finale && emblemReady ? smooth(clamp(((H - finale.top) / finale.height - 0.25) / 0.7)) : 0;
    sFoot += (footTarget - sFoot) * ease(4);

    const strength = smooth(clamp(sHero / 0.35)) * (full ? 0.42 : 0.34);
    const fade = mix(strength, 1, sFoot);
    if (fade < 0.004 && heroP < 0.004) { // hero owns the screen: rest until the next scroll
      if (drawn) { context.setTransform(1, 0, 0, 1, 0, 0); context.clearRect(0, 0, canvas.width, canvas.height); drawn = false; }
      journeyLink.heroDisperse = 0;
      last = 0;
      return;
    }

    // Emblem frame (the intro's own assembly maths) centred in the finale stage.
    const fx = finale ? finale.left + finale.width / 2 : W / 2;
    const fy = finale ? finale.top + finale.height * 0.42 : H / 2;
    const radius = finale ? Math.min(finale.height * 0.34, finale.width * 0.3, 190) : 1;
    const angle = Math.sin(time * 0.6) * 0.05 * smooth(sFoot);
    const tilt = 0.02 + Math.sin(time * 0.5) * 0.02;
    const cosY = Math.cos(angle); const sinY = Math.sin(angle); const cosX = Math.cos(tilt); const sinX = Math.sin(tilt);
    const span = H * 1.4;
    const cardX = card ? card.left + card.width / 2 : 0; const cardY = card ? card.top + card.height / 2 : 0;

    bucketCount.fill(0);
    for (let i = 0; i < count; i += 1) {
      const p = particles[i]; const d = depth[i];
      // Ambient field: slow upward drift, depth parallax and a soft lag on scroll velocity.
      const parallax = 0.1 + 0.26 * d;
      let yy = (ambW[i] * span - scrollY * parallax - sVel * parallax * 0.03 - time * (4 + 8 * d)) % span;
      if (yy < 0) yy += span;
      let x = ambU[i] * W + Math.sin(time * 0.07 + p.seed) * 22 + Math.sin(time * 0.031 + p.seed * 3) * 14;
      let y = yy - H * 0.2;
      // Leaving the hero: grains pour out from behind the hero card as it scrolls away.
      if (hero && sHero < 1) {
        const e = smooth(clamp(sHero * 1.5 - p.lag * 2));
        const hx = hero.left + hero.width * (0.62 + 0.32 * (ambU[i] - 0.5)); const hy = hero.top + hero.height * (0.2 + 0.7 * ambW[i]);
        x = mix(hx, x, e); y = mix(hy, y, e);
      }
      // Products: half the grains settle into a soft halo around the active card.
      if (card && halo[i] && sProd > 0.001) {
        const a = haloA[i] + time * 0.05;
        const rx = card.width / 2 + 14 + haloR[i] * 70; const ry = card.height / 2 + 14 + haloR[i] * 60;
        const k = smooth(clamp(sProd * 1.3 - p.lag));
        x = mix(x, cardX + Math.cos(a) * rx, k); y = mix(y, cardY + Math.sin(a) * ry, k);
      }
      let size = p.size * (0.9 + 0.7 * d);
      let level = Math.round((1 - d) * (DEPTH_LEVELS - 1));
      // Finale: identical to the intro's gather (staggered by each grain's lag, breathing, tilt).
      if (sFoot > 0.001) {
        const assemble = smooth((sFoot - p.lag) / (1 - p.lag));
        if (assemble > 0) {
          const breathe = 1 + Math.sin(time * 1.4 + p.seed) * 0.012;
          const lx = p.logo[0] * breathe; const ly = p.logo[1] * breathe; const lz = p.logo[2];
          const rx = lx * cosY - lz * sinY; const rz0 = lx * sinY + lz * cosY;
          const ry = ly * cosX - rz0 * sinX; const rz = Math.max(-2.3, ly * sinX + rz0 * cosX);
          const persp = 3.55 / (3.55 + rz);
          x = mix(x, fx + rx * radius * persp, assemble); y = mix(y, fy + ry * radius * persp, assemble);
          size = mix(size, p.size * persp * 1.15, assemble);
          level = Math.round(mix(level, Math.floor(clamp((rz + 1.6) / 3.2) * (DEPTH_LEVELS - 1)), assemble));
        }
      }
      if (x < -8 || x > W + 8 || y < -8 || y > H + 8) continue;
      px[i] = x; py[i] = y; ps[i] = size;
      const bucket = level * 2 + (p.light > 0.72 ? 1 : 0);
      bucketItems[bucket][bucketCount[bucket]++] = i;
    }

    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, W, H);
    if (card && sProd > 0.01) { // soft light behind the active product
      context.globalAlpha = sProd;
      context.drawImage(styles.glow, cardX - card.width * 0.95, cardY - card.height * 0.8, card.width * 1.9, card.height * 1.6);
      context.globalAlpha = 1;
    }
    const step = Math.round(clamp(fade) * ALPHA_STEPS);
    for (let level = DEPTH_LEVELS - 1; level >= 0; level -= 1) {
      for (let highlight = 0; highlight < 2; highlight += 1) {
        const bucket = level * 2 + highlight;
        const n = bucketCount[bucket];
        if (!n) continue;
        context.fillStyle = styles.table[bucket * (ALPHA_STEPS + 1) + step];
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
    drawn = true;
    if (import.meta.env.DEV) {
      costSum += performance.now() - began; costFrames += 1;
      if (costFrames >= 30) { canvas.dataset.drawMs = (costSum / costFrames).toFixed(2); costSum = 0; costFrames = 0; }
    }
    frame = requestAnimationFrame(draw);
  };

  const wake = () => { if (!frame && !document.hidden) frame = requestAnimationFrame(draw); };
  return {
    resize() { resize(); wake(); },
    wake,
    retheme() { styles = createInkStyles(); wake(); },
    destroy() { cancelAnimationFrame(frame); frame = 0; image.onload = null; journeyLink.heroDisperse = 0; },
  };
}

/** Fixed ambient dust layer for the public home page. `mode`: 'full' | 'lite'. */
export default function ParticleJourney({ mode = 'full' }) {
  const canvasRef = useRef(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const journey = createJourney(canvas, mode === 'full');
    if (!journey) return undefined;
    journey.resize();
    const onScroll = () => journey.wake();
    const onResize = () => journey.resize();
    const onVisibility = () => { if (!document.hidden) journey.wake(); };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    const themeObserver = new MutationObserver(() => journey.retheme());
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-sc-theme'] });
    return () => {
      journey.destroy();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
      themeObserver.disconnect();
    };
  }, [mode]);
  return <div className="sc-journey" aria-hidden="true"><canvas ref={canvasRef} /></div>;
}
