import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { AnimatedIcon } from '../icons';
import IntroParticles from './IntroParticles';
import lockupSource from '../../assets/logo-white.png';
import { INTRO_EVENT, INTRO_HOLD_CLASS, INTRO_OPEN_CLASS, introWillPlay, writeIntroSeen } from './introState';

// Opening sequence: a fixed near-black overlay (same on every theme) over the real hero.
// White dust gathers into a LARGE Solongo emblem; the crisp official lockup + tagline blur in on top.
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
        const enter = smooth((t - 850) / 650);
        const leave = smooth((t - SCATTER_START) / 420);
        brandRef.current.style.opacity = String(enter * (1 - leave));
        brandRef.current.style.transform = `scale(${(0.94 + enter * 0.06 + leave * 0.05).toFixed(4)})`;
        brandRef.current.style.filter = `blur(${((1 - enter) * 10 + leave * 8).toFixed(2)}px)`;
      }
      if (bloomRef.current) {
        const hold = smooth((t - 1100) / 500) * (1 - smooth((t - SCATTER_START) / 700));
        bloomRef.current.style.opacity = String(0.4 + hold * 0.6);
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
        <img className="ij-brand__lockup" src={lockupSource} alt="" draggable="false" decoding="async" />
        <span className="ij-brand__line">Итгэлээс бүтэх ирээдүй</span>
      </div>
      <button type="button" className="ij-skip sc-btn sc-btn-glass-dark !min-h-11 text-xs" onClick={() => skipRef.current()}>
        Алгасах <AnimatedIcon icon={ArrowUpRight} motion="nudge" dir="ur" size="xs" />
      </button>
    </div>
  );
}
