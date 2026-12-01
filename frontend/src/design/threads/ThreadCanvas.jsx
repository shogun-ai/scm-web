import { useEffect, useRef } from 'react';
import { createThreadRenderer } from './engine';

/**
 * Decorative canvas for a thread scene. Pauses off-screen, in hidden tabs and when
 * `playing` is false; renders one still frame under prefers-reduced-motion.
 */
export default function ThreadCanvas({ createScene, playing = true, className = '' }) {
  const canvasRef = useRef(null);
  const renderer = useRef(null);
  const state = useRef({ playing, visible: true });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const art = createThreadRenderer(canvas, { reduced, createScene });
    if (!art) return undefined;
    renderer.current = art;
    const sync = () => {
      const { playing: on, visible } = state.current;
      const running = on && visible && !document.hidden;
      canvas.dataset.running = String(running && !reduced);
      art.setRunning(running);
    };
    const resizeObserver = new ResizeObserver(() => art.resize());
    resizeObserver.observe(canvas);
    const intersection = new IntersectionObserver(([entry]) => { state.current.visible = entry.isIntersecting; sync(); });
    intersection.observe(canvas);
    const themeObserver = new MutationObserver(() => art.retheme());
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-sc-theme'] });
    document.addEventListener('visibilitychange', sync);
    const finePointer = !reduced && window.matchMedia('(pointer: fine)').matches;
    const onPointer = event => art.setPointer((event.clientX / window.innerWidth) * 2 - 1, (event.clientY / window.innerHeight) * 2 - 1);
    if (finePointer) window.addEventListener('pointermove', onPointer, { passive: true });
    art.resize();
    sync();
    return () => {
      art.destroy();
      renderer.current = null;
      resizeObserver.disconnect();
      intersection.disconnect();
      themeObserver.disconnect();
      document.removeEventListener('visibilitychange', sync);
      if (finePointer) window.removeEventListener('pointermove', onPointer);
    };
  }, [createScene]);

  useEffect(() => {
    state.current.playing = playing;
    renderer.current?.setRunning(playing && state.current.visible && !document.hidden);
  }, [playing]);

  return <canvas ref={canvasRef} className={className} aria-hidden="true" data-running="false" />;
}
