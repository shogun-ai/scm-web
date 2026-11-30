import { useEffect, useId, useRef, useState } from 'react';
import { animate, motion as Motion, useMotionValue, useReducedMotion } from 'motion/react';
import { ArrowUpRight, ChevronLeft, ChevronRight } from 'lucide-react';
import { SPRING_CAROUSEL } from './tokens';
import { Magnetic } from './Interactive';
import RollingNumber from './RollingNumber';
import { AnimatedIcon } from './icons';

// Card hues come from the active theme (--hue-1…7).
const HUES = ['var(--hue-1)', 'var(--hue-2)', 'var(--hue-3)', 'var(--hue-4)', 'var(--hue-5)', 'var(--hue-6)', 'var(--hue-7)'];

const circularOffset = (i, index, n) => {
  let o = ((i - index) % n + n) % n;
  if (o > n / 2) o -= n;
  return o;
};

function useStageSize(ref) {
  const [width, setWidth] = useState(1100);
  useEffect(() => {
    const node = ref.current;
    if (!node) return undefined;
    const measure = () => setWidth(node.getBoundingClientRect().width || 1100);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}

function CardArt({ item, hue, active }) {
  const Icon = item.Icon;
  // A dead CMS URL falls back to the generated scene instead of an empty card.
  const [failedSrc, setFailedSrc] = useState(null);
  if (item.image && failedSrc !== item.image) {
    return (
      <>
        <img src={item.image} alt="" draggable="false" decoding="async" className="sc-cf-img" onError={() => setFailedSrc(item.image)} />
        <div className="sc-cf-img-tint" style={{ '--hue': hue }} />
        <div className="sc-cf-img-scrim" />
        {Icon && <AnimatedIcon icon={Icon} className="sc-cf-art-icon sc-cf-art-icon--photo" size={24} stroke="art" draw={active ? 'inview' : false} inViewAmount={0.3} />}
      </>
    );
  }
  return (
    <div className="sc-cf-art" style={{ '--hue': hue }}>
      <div className="sc-cf-art-beam" />
      {Icon && <AnimatedIcon icon={Icon} className="sc-cf-art-icon" size={24} stroke="art" draw={active ? 'inview' : false} inViewAmount={0.3} />}
    </div>
  );
}

/**
 * visionOS-style 3D coverflow for choosing a product.
 * Drag / swipe, trackpad scroll, ←/→/Home/End, click a side card to bring it forward.
 * items: [{ key, title, subtitle?, description?, image?, Icon?, meta?: string[] }]
 * Cards show the CMS photo when `image` is set (plus a glass icon tile); otherwise a generated scene with the icon.
 */
export default function ProductCoverflow({ items, label, primaryLabel, onPrimary, secondaryLabel, onSecondary, initialIndex = 0 }) {
  const safeItems = Array.isArray(items) ? items.filter(Boolean) : [];
  const n = safeItems.length;
  const [index, setIndex] = useState(Math.min(initialIndex, Math.max(n - 1, 0)));
  const stageRef = useRef(null);
  const width = useStageSize(stageRef);
  const dragX = useMotionValue(0);
  const drag = useRef({ active: false, startX: 0, startY: 0, moved: false, pointerId: null });
  const wheelLock = useRef(0);
  // Hover-to-focus (mouse only): a short intent delay, then a lock while the cards glide so a card
  // sliding under a resting cursor doesn't trigger a chain of switches.
  const hover = useRef({ timer: 0, lockUntil: 0 });
  useEffect(() => () => clearTimeout(hover.current.timer), []);
  const reduced = useReducedMotion();
  const regionId = useId();

  const current = n ? Math.min(index, n - 1) : 0;
  const narrow = width < 640;
  const cardW = Math.round(Math.min(narrow ? width * 0.74 : 330, 330));
  const cardH = Math.round(cardW * (narrow ? 1.32 : 1.36));
  const spread = cardW * (narrow ? 0.7 : 0.92);
  const reach = narrow ? 1 : 2;

  const go = step => { if (n) setIndex(previous => ((Math.min(previous, n - 1) + step) % n + n) % n); };
  const goTo = target => setIndex(Math.max(0, Math.min(n - 1, target)));

  if (!n) return null;
  const active = safeItems[current];

  const onKeyDown = event => {
    if (event.target !== event.currentTarget) return;
    if (event.key === 'ArrowLeft') { event.preventDefault(); go(-1); }
    else if (event.key === 'ArrowRight') { event.preventDefault(); go(1); }
    else if (event.key === 'Home') { event.preventDefault(); goTo(0); }
    else if (event.key === 'End') { event.preventDefault(); goTo(n - 1); }
    else if (event.key === 'Enter') { event.preventDefault(); onPrimary?.(active); }
  };

  const onPointerDown = event => {
    if (event.button !== 0) return;
    drag.current = { active: true, startX: event.clientX, startY: event.clientY, moved: false, pointerId: event.pointerId };
  };
  const onPointerMove = event => {
    const state = drag.current;
    if (!state.active) return;
    const dx = event.clientX - state.startX;
    const dy = event.clientY - state.startY;
    if (!state.moved) {
      if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 8) { state.active = false; return; }
      if (Math.abs(dx) < 6) return;
      state.moved = true;
      event.currentTarget.setPointerCapture?.(event.pointerId);
    }
    dragX.set(dx * 0.55);
  };
  const endDrag = event => {
    const state = drag.current;
    if (!state.active) return;
    state.active = false;
    const dx = event.clientX - state.startX;
    if (state.moved && Math.abs(dx) > 48) {
      const steps = Math.max(1, Math.round(Math.abs(dx) / (spread * 1.1)));
      go(dx < 0 ? steps : -steps);
    }
    animate(dragX, 0, reduced ? { duration: 0 } : SPRING_CAROUSEL);
  };
  const onClickCapture = event => {
    if (drag.current.moved) {
      event.stopPropagation();
      event.preventDefault();
      drag.current.moved = false;
    }
  };
  const cancelHover = () => clearTimeout(hover.current.timer);
  const hoverCard = (event, i, isActive) => {
    if (event.pointerType !== 'mouse' || isActive || drag.current.active) return;
    // event.timeStamp shares performance.now()'s clock.
    const at = event.timeStamp;
    if (at < hover.current.lockUntil) return;
    // A card that slid under a resting cursor is not intent: require the mouse to have moved since the last switch.
    const last = hover.current.pos;
    if (last && Math.hypot(event.clientX - last.x, event.clientY - last.y) < 6) return;
    cancelHover();
    hover.current.timer = setTimeout(() => {
      hover.current.timer = 0;
      if (drag.current.active) return;
      hover.current.lockUntil = at + 260 + 650;
      hover.current.pos = hover.current.cursor || { x: event.clientX, y: event.clientY };
      setIndex(i);
    }, 260);
  };

  const onWheel = event => {
    if (Math.abs(event.deltaX) <= Math.abs(event.deltaY) || Math.abs(event.deltaX) < 12) return;
    const now = performance.now();
    if (now - wheelLock.current < 420) return;
    wheelLock.current = now;
    go(event.deltaX > 0 ? 1 : -1);
  };

  return (
    <div className="sc-cf">
      <div
        ref={stageRef}
        id={regionId}
        className="sc-cf-stage"
        style={{ height: cardH + 36 }}
        role="region"
        aria-roledescription="карусель"
        aria-label={label}
        tabIndex={0}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onClickCapture={onClickCapture}
        onWheel={onWheel}
      >
        <Motion.div className="sc-cf-track" style={{ x: dragX }}>
          {safeItems.map((item, i) => {
            const o = circularOffset(i, current, n);
            const abs = Math.abs(o);
            const visible = abs <= reach;
            const isActive = o === 0;
            const sign = Math.sign(o);
            const x = sign * (abs === 0 ? 0 : spread + (abs - 1) * spread * 0.56);
            const rotateY = abs === 0 ? 0 : sign * -(narrow ? 18 : 30) * (abs > 1 ? 1.15 : 1);
            const hue = HUES[i % HUES.length];
            return (
              <Motion.div
                key={item.key}
                className={`sc-cf-card sc-ai-host ${isActive ? 'is-active' : ''}`}
                style={{ width: cardW, height: cardH, marginLeft: -cardW / 2, zIndex: 50 - abs * 10, pointerEvents: visible ? 'auto' : 'none', transformPerspective: 1400 }}
                initial={false}
                animate={{
                  x,
                  rotateY,
                  z: -abs * 110,
                  scale: 1 - Math.min(abs, 3) * 0.07,
                  opacity: visible ? 1 - abs * 0.14 : 0,
                }}
                transition={SPRING_CAROUSEL}
                aria-hidden={!isActive}
                onClick={() => { cancelHover(); if (isActive) onPrimary?.(item); else setIndex(i); }}
                onPointerMove={event => {
                  hover.current.cursor = { x: event.clientX, y: event.clientY };
                  if (!isActive && !hover.current.timer) hoverCard(event, i, isActive);
                }}
                onPointerEnter={event => hoverCard(event, i, isActive)}
                onPointerLeave={() => { cancelHover(); hover.current.timer = 0; }}
                role="group"
                aria-roledescription="слайд"
                aria-label={`${i + 1} / ${n}: ${item.title}`}
              >
                <CardArt item={item} hue={hue} active={isActive} />
                <Motion.div className="sc-cf-veil" initial={false} animate={{ opacity: isActive ? 0 : 0.28 }} transition={{ duration: 0.5 }} />
                <div className="sc-cf-shade" />
                <div className="sc-cf-top">
                  {item.Icon && <span className="sc-cf-icon" aria-hidden="true"><AnimatedIcon icon={item.Icon} motion="draw" size="md" stroke={1.4} /></span>}
                  {item.subtitle && <span className="sc-cf-chip">{item.subtitle}</span>}
                  {isActive && <span className="sc-cf-count tabular-nums">{String(i + 1).padStart(2, '0')} / {String(n).padStart(2, '0')}</span>}
                </div>
                {isActive ? (
                  <Motion.div
                    className="sc-cf-panel"
                    initial={{ opacity: 0, y: 14, filter: 'blur(6px)' }}
                    animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                    transition={{ duration: 0.5, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <h3 className="sc-cf-title">{item.title}</h3>
                    {item.description && <p className="sc-cf-desc">{item.description}</p>}
                    {Array.isArray(item.meta) && item.meta.length > 0 && (
                      <ul className="sc-cf-meta">
                        {item.meta.slice(0, 2).map(line => <li key={line}><span aria-hidden="true" />{line}</li>)}
                      </ul>
                    )}
                  </Motion.div>
                ) : abs === 1 ? (
                  <div className="sc-cf-mini"><p>{item.title}</p></div>
                ) : null}
              </Motion.div>
            );
          })}
        </Motion.div>
        <p className="sr-only" aria-live="polite">{`${current + 1} / ${n}: ${active.title}`}</p>
      </div>

      {/* Now-playing bar */}
      <div className="sc-cf-bar sc-glass" role="group" aria-label="Сонгосон бүтээгдэхүүн" aria-controls={regionId}>
        <div className="sc-cf-bar-row">
          <button type="button" onClick={() => go(-1)} className="sc-icon-btn" aria-label="Өмнөх"><AnimatedIcon icon={ChevronLeft} motion="step" dir="l" size="md" /></button>
          <div className="sc-cf-now">
            <span className="sc-cf-thumb" style={{ '--hue': HUES[current % HUES.length] }} aria-hidden="true">
              {active.image ? <img src={active.image} alt="" onError={event => { event.currentTarget.style.display = 'none'; }} /> : active.Icon ? <AnimatedIcon key={active.key} icon={active.Icon} size="md" stroke={1.6} draw /> : null}
            </span>
            <span className="min-w-0">
              <span className="sc-cf-now-title">{active.title}</span>
              {active.description && <span className="sc-cf-now-sub">{active.description}</span>}
            </span>
          </div>
          <span className="sc-cf-index" aria-hidden="true"><RollingNumber value={String(current + 1).padStart(2, '0')} /><span className="opacity-50">/{String(n).padStart(2, '0')}</span></span>
          <button type="button" onClick={() => go(1)} className="sc-icon-btn" aria-label="Дараах"><AnimatedIcon icon={ChevronRight} motion="step" dir="r" size="md" /></button>
        </div>
        <div className="sc-cf-actions">
          {secondaryLabel && onSecondary && (
            <button type="button" onClick={() => onSecondary(active)} className="sc-btn sc-btn-ghost">{secondaryLabel}</button>
          )}
          <Magnetic strength={0.18} className="sc-cf-primary-wrap">
            <button type="button" onClick={() => onPrimary?.(active)} className="sc-btn sc-btn-ink w-full">
              {primaryLabel}<AnimatedIcon icon={ArrowUpRight} motion="nudge" dir="ur" />
            </button>
          </Magnetic>
        </div>
        <div className="sc-cf-progress" aria-hidden="true">
          <Motion.span initial={false} animate={{ scaleX: (current + 1) / n }} transition={SPRING_CAROUSEL} />
        </div>
      </div>
    </div>
  );
}
