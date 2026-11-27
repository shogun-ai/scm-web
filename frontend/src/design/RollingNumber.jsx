import { useRef } from 'react';
import { motion as Motion, useInView, useReducedMotion } from 'motion/react';

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

function DigitColumn({ digit, delay, active, reduced }) {
  const target = active ? Number(digit) : 0;
  return (
    <span className="sc-odo-col" aria-hidden="true">
      <Motion.span
        className="sc-odo-strip"
        initial={false}
        animate={{ y: `${-target * 10}%` }}
        transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 90, damping: 18, mass: 0.9, delay }}
      >
        {DIGITS.map(value => <span key={value}>{value}</span>)}
      </Motion.span>
      {/* Invisible spacer keeps the column exactly one glyph wide. */}
      <span className="invisible">{digit}</span>
    </span>
  );
}

/**
 * Odometer text: every digit of `value` rolls into place when it first enters the viewport
 * and again whenever the value changes. Non-digit characters (₮, %, spaces, words) stay static.
 */
export default function RollingNumber({ value, className = '', stagger = 0.035 }) {
  const ref = useRef(null);
  const inView = useInView(ref, { once: true, margin: '0px 0px -8% 0px' });
  const reduced = useReducedMotion();
  const text = value === null || value === undefined ? '' : String(value);
  const chars = Array.from(text);
  const digitCount = chars.filter(char => /\d/.test(char)).length;
  let digitIndex = 0;

  return (
    <span ref={ref} className={`sc-odo ${className}`}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true" className="sc-odo-row">
        {chars.map((char, index) => {
          // Key from the right so place values (ones, tens…) keep their column when the length changes.
          const key = chars.length - index;
          if (!/\d/.test(char)) return <span key={`c${key}`} className="sc-odo-static">{char}</span>;
          const order = digitIndex;
          digitIndex += 1;
          return <DigitColumn key={`d${key}`} digit={char} active={inView || reduced} reduced={reduced}
            delay={(digitCount - order) * stagger} />;
        })}
      </span>
    </span>
  );
}
