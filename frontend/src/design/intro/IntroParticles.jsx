import { useEffect, useRef } from 'react';
import { assignBurst, clamp, createEmblemBuffers, createParticles, createStyles, drawEmblemParticles, emblemSource, sampleEmblem } from './emblemParticles';

// Theme-coloured dust gathers into the official emblem, holds, then disperses.
// Driven imperatively through `stateRef.current = { gather: 0..1, scatter: 0..1 }` — no React state per frame.
// Theme pigment at depth, pearl highlights near the viewer; no colour reads in the frame loop.
// Production rules: batched draws per depth level, DPR cap, fewer particles on small / low-end devices,
// paused on a hidden tab, stops drawing once the scatter has finished.

export default function IntroParticles({ stateRef, className = '' }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d', { alpha: true });
    if (!canvas || !context) return undefined;

    const small = window.innerWidth < 700;
    const lowEnd = (navigator.hardwareConcurrency || 8) <= 4;
    const count = Math.round((small ? 1900 : 4200) * (lowEnd ? 0.6 : 1));
    const particles = createParticles(count);
    const buffers = createEmblemBuffers(count);

    let width = 0; let height = 0; let frame = 0; let disposed = false;
    let emblemReady = false;
    let styles = createStyles();

    const draw = time => {
      frame = 0;
      if (disposed || document.hidden || !width || !height) return;
      if (!emblemReady) { frame = requestAnimationFrame(draw); return; }
      const state = stateRef?.current || {};
      const gather = clamp(state.gather ?? 0);
      const scatter = clamp(state.scatter ?? 0);
      if (scatter >= 1) { context.clearRect(0, 0, width, height); return; }
      const elapsed = time / 1000;

      const fade = clamp(gather * 3 + 0.12) * (1 - scatter) ** 1.15;
      // Large emblem: ~70 % of the viewport height on desktop, ~88 % of the width on phones.
      const radius = Math.min(width * 0.44, height * 0.38, 440);
      const centerX = width / 2;
      const centerY = height * 0.46;
      context.clearRect(0, 0, width, height);
      drawEmblemParticles(context, particles, buffers, styles, { gather, scatter, elapsed, fade, centerX, centerY, radius, small });
      frame = requestAnimationFrame(draw);
    };

    const schedule = () => {
      if (!disposed && !frame && !document.hidden) frame = requestAnimationFrame(draw);
    };
    const resize = () => {
      const bounds = canvas.getBoundingClientRect();
      width = bounds.width; height = bounds.height;
      const dpr = Math.min(window.devicePixelRatio || 1, small ? 1.25 : 1.5);
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      schedule();
    };

    const image = new Image();
    image.decoding = 'async';
    image.onload = () => {
      if (disposed) return;
      emblemReady = sampleEmblem(image, particles);
      if (emblemReady) assignBurst(particles);
      schedule();
    };
    image.src = emblemSource;

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(canvas);
    const themeObserver = new MutationObserver(() => { styles = createStyles(); schedule(); });
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-sc-theme'] });
    const onVisibility = () => {
      if (document.hidden) { cancelAnimationFrame(frame); frame = 0; } else schedule();
    };
    document.addEventListener('visibilitychange', onVisibility);
    resize();

    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      themeObserver.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      image.onload = null;
    };
  }, [stateRef]);

  return <canvas ref={canvasRef} className={className} aria-hidden="true" style={{ display: 'block', width: '100%', height: '100%', pointerEvents: 'none' }} />;
}
