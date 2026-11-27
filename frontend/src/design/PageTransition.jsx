import { useState } from 'react';
import { AnimatePresence, motion as Motion, useReducedMotion } from 'motion/react';
import { EASE_IN, EASE_OUT, pointer } from './tokens';

function readOrigin() {
  const recent = performance.now() - pointer.at < 1500;
  const w = window.innerWidth;
  const h = window.innerHeight;
  const x = recent ? pointer.x : w / 2;
  const y = recent ? pointer.y : Math.min(h * 0.18, 140);
  const radius = Math.hypot(Math.max(x, w - x), Math.max(y, h - y)) + 40;
  return { x: Math.round(x), y: Math.round(y), radius: Math.round(radius) };
}

function PageLayer({ children }) {
  const reduced = useReducedMotion();
  const [origin] = useState(readOrigin);
  const at = `at ${origin.x}px ${origin.y}px`;

  if (reduced) {
    return (
      <Motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
        {children}
      </Motion.div>
    );
  }

  return (
    <Motion.div
      className="sc-page-layer"
      initial={{ opacity: 0.35, clipPath: `circle(0px ${at})` }}
      animate={{
        opacity: 1,
        clipPath: `circle(${origin.radius}px ${at})`,
        transition: { duration: 0.72, ease: EASE_OUT },
        transitionEnd: { clipPath: 'none' },
      }}
      exit={{ opacity: 0, scale: 0.985, filter: 'blur(6px)', transition: { duration: 0.22, ease: EASE_IN } }}
    >
      {children}
    </Motion.div>
  );
}

/**
 * Route changes never hard-cut: the old view blurs out, the new one opens as a circle
 * from the point the visitor clicked (or from the top centre after back/forward).
 */
export default function PageTransition({ viewKey, children }) {
  return (
    <AnimatePresence mode="wait" initial={false}>
      <PageLayer key={viewKey}>{children}</PageLayer>
    </AnimatePresence>
  );
}
