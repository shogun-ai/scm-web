import { motion as Motion, useReducedMotion } from 'motion/react';
import './animatedIcons.css';
import { resolveIconSize, resolveIconStroke } from './iconTokens';
import { SPRING_SNAPPY } from '../tokens';

// Two-state icons (useanimations "click-toggle"): the glyph morphs between states instead of swapping.
// Geometry is our own on the lucide 24-unit grid with round caps/joins.

const INSTANT = { duration: 0 };

function Svg({ size, stroke, className = '', children }) {
  const px = resolveIconSize(size);
  return (
    <svg
      width={px}
      height={px}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={resolveIconStroke(stroke)}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={`sc-ai-morph ${className}`}
    >
      {children}
    </svg>
  );
}

/** Menu ↔ close: outer bars fold into an X (45°), middle bar retracts. */
export function MenuCloseIcon({ open, size = 'lg', stroke = 'ui', className }) {
  const reduced = useReducedMotion();
  const t = reduced ? INSTANT : SPRING_SNAPPY;
  return (
    <Svg size={size} stroke={stroke} className={className}>
      <Motion.line x1="4" y1="7" x2="20" y2="7" initial={false} animate={open ? { y: 5, rotate: 45 } : { y: 0, rotate: 0 }} transition={t} />
      <Motion.line x1="4" y1="12" x2="20" y2="12" initial={false} animate={open ? { scaleX: 0, opacity: 0 } : { scaleX: 1, opacity: 1 }} transition={reduced ? INSTANT : { duration: 0.22, ease: [0.22, 1, 0.36, 1] }} />
      <Motion.line x1="4" y1="17" x2="20" y2="17" initial={false} animate={open ? { y: -5, rotate: -45 } : { y: 0, rotate: 0 }} transition={t} />
    </Svg>
  );
}

/** Plus ↔ minus: the vertical stroke folds down onto the horizontal one. */
export function PlusMinusIcon({ open, size = 'sm', stroke = 'ui', className }) {
  const reduced = useReducedMotion();
  return (
    <Svg size={size} stroke={stroke} className={className}>
      <line x1="5" y1="12" x2="19" y2="12" />
      <Motion.line x1="12" y1="5" x2="12" y2="19" initial={false} animate={{ rotate: open ? 90 : 0 }} transition={reduced ? INSTANT : SPRING_SNAPPY} />
    </Svg>
  );
}

/** Chevron down ↔ up by moving the apex — no rotation. */
export function ChevronIcon({ open, size = 'sm', stroke = 'ui', className }) {
  const reduced = useReducedMotion();
  return (
    <Svg size={size} stroke={stroke} className={className}>
      <Motion.path
        initial={false}
        animate={{ d: open ? 'M6 15 L12 9 L18 15' : 'M6 9 L12 15 L18 9' }}
        transition={reduced ? INSTANT : SPRING_SNAPPY}
      />
    </Svg>
  );
}

const PAUSE_A = 'M7 5 L10 5 L10 19 L7 19 Z';
const PAUSE_B = 'M14 5 L17 5 L17 19 L14 19 Z';
const PLAY_A = 'M7 4.5 L19 12 L19 12 L7 19.5 Z';
const PLAY_B = 'M19 12 L19 12 L19 12 L19 12 Z';

/** Play ↔ pause: the left bar opens into the triangle while the right bar collapses into its tip. */
export function PlayPauseIcon({ playing, size = 'sm', stroke = 'ui', className }) {
  const reduced = useReducedMotion();
  const t = reduced ? INSTANT : { duration: 0.36, ease: [0.65, 0, 0.35, 1] };
  return (
    <Svg size={size} stroke={stroke} className={className}>
      <Motion.path initial={false} animate={{ d: playing ? PAUSE_A : PLAY_A }} transition={t} />
      <Motion.path initial={false} animate={{ d: playing ? PAUSE_B : PLAY_B, opacity: playing ? 1 : 0 }} transition={t} />
    </Svg>
  );
}

/** Chat bubble ↔ close: the bubble un-draws while the X draws on (stroke-dashoffset). */
export function ChatCloseIcon({ open, size = 26, stroke = 1.75, className }) {
  const reduced = useReducedMotion();
  const draw = delay => (reduced ? INSTANT : { duration: 0.42, delay, ease: [0.22, 1, 0.36, 1] });
  return (
    <Svg size={size} stroke={stroke} className={className}>
      <Motion.path
        d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"
        initial={false}
        animate={{ pathLength: open ? 0 : 1, opacity: open ? 0 : 1 }}
        transition={draw(open ? 0 : 0.12)}
      />
      <Motion.path d="M17 7 7 17" initial={false} animate={{ pathLength: open ? 1 : 0, opacity: open ? 1 : 0 }} transition={draw(open ? 0.1 : 0)} />
      <Motion.path d="m7 7 10 10" initial={false} animate={{ pathLength: open ? 1 : 0, opacity: open ? 1 : 0 }} transition={draw(open ? 0.18 : 0)} />
    </Svg>
  );
}
