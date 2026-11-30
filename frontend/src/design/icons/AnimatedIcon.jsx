import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import './animatedIcons.css';
import { resolveIconSize, resolveIconStroke } from './iconTokens';
import { installPressReplay } from './pressReplay';

installPressReplay();

const SHAPES = 'path, line, polyline, polygon, circle, rect, ellipse';

/**
 * AnimatedIcon — a lucide line icon that plays a micro-interaction (useanimations-style, our own motion).
 *
 * motion   hover/focus/press beat played when the closest host (a, button, [role=button], .sc-ai-host)
 *          is hovered, keyboard-focused or tapped:
 *          'nudge' (pass-through arrow) | 'step' (small hop) | 'ring' | 'pop' | 'draw' | 'hop' | 'mail'
 *          | 'wiggle' | 'bars' | 'stagger' | null (static)
 * dir      direction for nudge/step: 'r' | 'l' | 'u' | 'd' | 'ur' | 'dl'
 * draw     'inview' = strokes draw on once when scrolled into view; true = draw now (replays when it
 *          turns true again); false/undefined = no draw-on.
 * self     the icon itself is the hover target (no interactive parent).
 *
 * Only transform, opacity and stroke-dashoffset animate. Reduced motion → static icon (CSS).
 */
export default function AnimatedIcon({
  icon: Icon,
  motion = null,
  dir,
  size = 'sm',
  stroke = 'ui',
  draw,
  drawDelay = 0,
  inViewAmount = 0.6,
  self = false,
  className = '',
  style,
  ...rest
}) {
  const ref = useRef(null);
  const [seen, setSeen] = useState(false);
  const [done, setDone] = useState(false);
  const [prevDraw, setPrevDraw] = useState(draw);
  if (draw !== prevDraw) {
    setPrevDraw(draw);
    setDone(false);
  }

  // Normalise every stroke to length 1 so draw-on is uniform, and index parts for staggers.
  useLayoutEffect(() => {
    const svg = ref.current;
    if (!svg) return;
    Array.from(svg.querySelectorAll(SHAPES)).forEach((node, index) => {
      node.setAttribute('pathLength', '1');
      node.style.setProperty('--i', String(index));
    });
  }, [Icon]);

  const watch = draw === 'inview' && !seen;
  const canObserve = typeof window !== 'undefined' && 'IntersectionObserver' in window;
  useEffect(() => {
    if (!watch || !canObserve || !ref.current) return undefined;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) {
        setSeen(true);
        observer.disconnect();
      }
    }, { threshold: inViewAmount });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [watch, canObserve, inViewAmount]);

  let drawState;
  if (draw === 'inview' && canObserve) drawState = !seen ? 'armed' : done ? undefined : 'play';
  else if (draw === true) drawState = done ? undefined : 'play';

  if (!Icon) return null;
  const onAnimationEnd = event => {
    if (drawState === 'play' && event.animationName === 'sc-ai-draw' && event.target === ref.current?.lastElementChild) setDone(true);
  };

  return (
    <Icon
      ref={ref}
      size={resolveIconSize(size)}
      strokeWidth={resolveIconStroke(stroke)}
      aria-hidden="true"
      focusable="false"
      className={`sc-ai ${self ? 'sc-ai-self' : ''} ${className}`}
      data-ai={motion || undefined}
      data-ai-dir={dir}
      data-ai-draw={drawState}
      style={drawDelay ? { '--ai-delay': `${drawDelay}ms`, ...style } : style}
      onAnimationEnd={drawState === 'play' ? onAnimationEnd : undefined}
      {...rest}
    />
  );
}
