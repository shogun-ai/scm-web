import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import IntroParticles from './IntroParticles';
import { INTRO_EVENT, INTRO_HOLD_CLASS, INTRO_OPEN_CLASS, introWillPlay, writeIntroSeen } from './introState';

// Opening sequence (ported from design/zagvar-1, restyled for Загвар 3): a fixed overlay over the real hero.
// Beats (ms): 0–1500 dust gathers into the emblem · 1500–2500 hold · 2500–3500 burst outward + fade ·
// curtain lifts 2700–3700, the hero copy is released at 2600. Total 3.7 s, then the overlay unmounts.
// Plays once per session (sessionStorage), only when the visit starts on the home page without a hash.
// Skip: button, click/tap, wheel or any key (Esc included). prefers-reduced-motion skips it entirely.

const GATHER_END = 1500;
const SCATTER_START = 2500;
const SCATTER_END = 3500;
const HERO_RELEASE = 2600;
const CURTAIN_START = 2700;
const TOTAL = 3700;
const SKIP_FADE = 420;

const clamp = value => Math.max(0, Math.min(1, value));
const smooth = value => { const t = clamp(value); return t * t * (3 - 2 * t); };

export default function IntroJourney() {
  const [running, setRunning] = useState(introWillPlay);
  const rootRef = useRef(null);
  const curtainRef = useRef(null);
  const brandRef = useRef(null);
  const bloomRef = useRef(null);
  const skipRef = useRef(() => {});
  const stateRef = useRef({ gather: 0, scatter: 0 });

  useEffect(() => {
    if (!running) return undefined;
    const body = document.body;
    const previousOverflow = body.style.overflow;
    body.style.overflow = 'hidden';
    body.classList.add(INTRO_OPEN_CLASS, INTRO_HOLD_CLASS);
    window.dispatchEvent(new Event(INTRO_EVENT));
    window.scrollTo({ top: 0, behavior: 'instant' });

    let frame = 0; let start = 0; let skipAt = 0; let finished = false;
    const release = () => {
      if (!body.classList.contains(INTRO_HOLD_CLASS)) return;
      body.classList.remove(INTRO_HOLD_CLASS);
      window.dispatchEvent(new Event(INTRO_EVENT));
    };
    const finish = () => {
      if (finished) return;
      finished = true;
      writeIntroSeen();
      setRunning(false);
    };
    const skip = () => { if (!skipAt) skipAt = performance.now(); };
    const onKey = event => { if (event.key === 'Tab' && !skipAt) return; skip(); };
    skipRef.current = skip;
    window.addEventListener('keydown', onKey);
    window.addEventListener('wheel', skip, { passive: true });
    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onMotion = event => { if (event.matches) finish(); };
    motionQuery.addEventListener('change', onMotion);

    const tick = time => {
      if (!start) start = time;
      const t = time - start;
      const state = stateRef.current;
      state.gather = smooth(t / GATHER_END);
      state.scatter = clamp((t - SCATTER_START) / (SCATTER_END - SCATTER_START));
      if (t >= HERO_RELEASE) release();

      if (brandRef.current) {
        const show = smooth((t - 900) / 600) * (1 - smooth((t - SCATTER_START) / 350));
        brandRef.current.style.opacity = String(show);
        brandRef.current.style.transform = `translate3d(0, ${(1 - smooth((t - 900) / 600)) * 8}px, 0)`;
      }
      if (bloomRef.current) {
        const hold = smooth((t - 1100) / 500) * (1 - smooth((t - SCATTER_START) / 700));
        bloomRef.current.style.opacity = String(0.5 + hold * 0.5);
        bloomRef.current.style.transform = `translate(-50%, -50%) scale(${0.92 + hold * 0.08 + state.scatter * 0.25})`;
      }
      if (curtainRef.current) curtainRef.current.style.opacity = String(1 - smooth((t - CURTAIN_START) / (TOTAL - CURTAIN_START)));

      let overlay = 1;
      if (skipAt) {
        release();
        overlay = 1 - smooth((time - skipAt) / SKIP_FADE);
      }
      if (rootRef.current) rootRef.current.style.opacity = String(overlay);
      if (t >= TOTAL || overlay <= 0) { finish(); return; }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frame);
      body.style.overflow = previousOverflow;
      body.classList.remove(INTRO_OPEN_CLASS, INTRO_HOLD_CLASS);
      window.dispatchEvent(new Event(INTRO_EVENT));
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('wheel', skip);
      motionQuery.removeEventListener('change', onMotion);
      skipRef.current = () => {};
    };
  }, [running]);

  if (!running) return null;

  return (
    <div ref={rootRef} className="ij-overlay" onPointerDown={() => skipRef.current()}>
      <div ref={curtainRef} className="ij-curtain" aria-hidden="true" />
      <div className="ij-scene" aria-hidden="true">
        <div ref={bloomRef} className="ij-bloom" />
        <IntroParticles stateRef={stateRef} />
      </div>
      <div ref={brandRef} className="ij-brand" aria-hidden="true" style={{ opacity: 0 }}>
        <span className="ij-brand__name">Solongo Capital</span>
        <span className="ij-brand__line">Итгэлээс бүтэх ирээдүй</span>
      </div>
      <button type="button" className="ij-skip sc-btn sc-btn-glass-dark !min-h-11 text-xs" onClick={() => skipRef.current()}>
        Алгасах <ArrowUpRight size={14} aria-hidden="true" />
      </button>
    </div>
  );
}
