import { useRef } from 'react';
import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from 'motion/react';
import { finePointer } from './tokens';

/**
 * Magnetic — the child drifts a few pixels toward the cursor and springs back on leave.
 * Pure transform; disabled for touch and reduced motion.
 */
export function Magnetic({ children, strength = 0.28, className = '', as = 'span' }) {
  const ref = useRef(null);
  const reduced = useReducedMotion();
  const x = useSpring(0, { stiffness: 260, damping: 18, mass: 0.6 });
  const y = useSpring(0, { stiffness: 260, damping: 18, mass: 0.6 });
  const Tag = motion[as] || motion.span;

  const onMove = event => {
    if (reduced || !finePointer() || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    x.set((event.clientX - (rect.left + rect.width / 2)) * strength);
    y.set((event.clientY - (rect.top + rect.height / 2)) * strength);
  };
  const reset = () => { x.set(0); y.set(0); };

  return (
    <Tag ref={ref} className={`inline-flex ${className}`} style={{ x, y }} onPointerMove={onMove} onPointerLeave={reset}>
      {children}
    </Tag>
  );
}

/**
 * TiltCard — glass surface that tilts toward the cursor (max ~6°) and carries a soft
 * cursor-following spotlight. Spotlight position is written to CSS variables (no re-render).
 */
export function TiltCard({ children, className = '', max = 6, as = 'div', spotlight = true, style, ...rest }) {
  const ref = useRef(null);
  const reduced = useReducedMotion();
  const px = useMotionValue(0.5);
  const py = useMotionValue(0.5);
  const rotateX = useSpring(useTransform(py, [0, 1], [max, -max]), { stiffness: 200, damping: 22 });
  const rotateY = useSpring(useTransform(px, [0, 1], [-max, max]), { stiffness: 200, damping: 22 });
  const Tag = motion[as] || motion.div;
  const enabled = !reduced;

  const onMove = event => {
    const node = ref.current;
    if (!node) return;
    const rect = node.getBoundingClientRect();
    const nx = (event.clientX - rect.left) / rect.width;
    const ny = (event.clientY - rect.top) / rect.height;
    node.style.setProperty('--mx', `${(nx * 100).toFixed(1)}%`);
    node.style.setProperty('--my', `${(ny * 100).toFixed(1)}%`);
    if (enabled && finePointer()) { px.set(nx); py.set(ny); }
  };
  const onLeave = () => { px.set(0.5); py.set(0.5); };

  return (
    <Tag
      ref={ref}
      className={`sc-tilt ${spotlight ? 'sc-spot' : ''} ${className}`}
      style={enabled ? { rotateX, rotateY, transformPerspective: 900, ...style } : style}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
      {...rest}
    >
      {children}
    </Tag>
  );
}

/** Reveal — blur-fade-up once when scrolled into view. */
export function Reveal({ children, className = '', delay = 0, y = 22, as = 'div', amount = 0.25, ...rest }) {
  const Tag = motion[as] || motion.div;
  return (
    <Tag
      className={className}
      initial={{ opacity: 0, y, filter: 'blur(10px)' }}
      whileInView={{ opacity: 1, y: 0, filter: 'blur(0px)', transitionEnd: { filter: 'none' } }}
      viewport={{ once: true, amount }}
      transition={{ duration: 0.8, delay, ease: [0.22, 1, 0.36, 1] }}
      {...rest}
    >
      {children}
    </Tag>
  );
}
