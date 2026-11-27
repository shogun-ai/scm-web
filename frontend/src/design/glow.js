import { useEffect } from 'react';

// Cursor-following light, same technique as the admin panel's GlassCard spotlight (pointer position
// written to CSS variables, radial light + 1px edge glow), but delegated: one document listener
// serves every glass surface, nav pill and button on the public site. No React re-renders.
export const GLOW_SELECTOR = '.sc-glass, .sc-glass-strong, .sc-glass-dark, .sc-nav-pill, .sc-btn, .sc-icon-btn, .sc-lit, .sc-login-bridge .adm-auth__card';

export function useGlowTracking(enabled = true) {
  useEffect(() => {
    if (!enabled || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return undefined;
    let frame = 0;
    let lastEvent = null;
    let active = new Set();

    const apply = () => {
      frame = 0;
      const event = lastEvent;
      if (!event) return;
      const next = new Set();
      let node = event.target instanceof Element ? event.target.closest(GLOW_SELECTOR) : null;
      // Light the innermost surface and its nearest glowing container (e.g. a button on a glass card).
      while (node && next.size < 2) {
        next.add(node);
        node = node.parentElement?.closest(GLOW_SELECTOR) || null;
      }
      next.forEach(element => {
        const rect = element.getBoundingClientRect();
        element.style.setProperty('--gx', `${Math.round(event.clientX - rect.left)}px`);
        element.style.setProperty('--gy', `${Math.round(event.clientY - rect.top)}px`);
        element.style.setProperty('--sc-glow', '1');
      });
      active.forEach(element => { if (!next.has(element)) element.style.setProperty('--sc-glow', '0'); });
      active = next;
    };
    const onMove = event => { lastEvent = event; if (!frame) frame = requestAnimationFrame(apply); };
    const onLeave = () => { active.forEach(element => element.style.setProperty('--sc-glow', '0')); active = new Set(); };
    document.addEventListener('pointermove', onMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);
    return () => {
      document.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      if (frame) cancelAnimationFrame(frame);
      onLeave();
    };
  }, [enabled]);
}
