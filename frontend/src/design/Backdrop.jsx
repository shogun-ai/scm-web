import { useEffect, useRef } from 'react';
import { useReducedMotion } from 'motion/react';
import { finePointer } from './tokens';

/**
 * Fixed atmospheric layer behind every public page: a heavily blurred photograph,
 * three soft dawn glows (apricot, mist, blush),
 * a faint grain, and a large cursor aura that lags behind the pointer.
 * Everything is transform/opacity only; the blur is applied once to a static layer.
 */
export default function Backdrop({ image, tint }) {
  const auraRef = useRef(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (reduced || !finePointer()) return undefined;
    const aura = auraRef.current;
    if (!aura) return undefined;
    let frame = 0;
    let tx = window.innerWidth * 0.7;
    let ty = window.innerHeight * 0.3;
    let x = tx;
    let y = ty;
    const tick = () => {
      x += (tx - x) * 0.08;
      y += (ty - y) * 0.08;
      aura.style.transform = `translate3d(${x - 360}px, ${y - 360}px, 0)`;
      frame = Math.abs(tx - x) + Math.abs(ty - y) > 0.5 ? requestAnimationFrame(tick) : 0;
    };
    const onMove = event => {
      tx = event.clientX;
      ty = event.clientY;
      if (!frame) frame = requestAnimationFrame(tick);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    tick();
    return () => {
      window.removeEventListener('pointermove', onMove);
      cancelAnimationFrame(frame);
    };
  }, [reduced]);

  return (
    <div aria-hidden="true" className="sc-backdrop">
      {image && <div className="sc-backdrop-photo" style={{ backgroundImage: `url(${image})` }} />}
      {tint && <div className="sc-backdrop-tint" style={{ backgroundColor: tint }} />}
      <div className="sc-glow sc-glow-apricot" />
      <div className="sc-glow sc-glow-mist" />
      <div className="sc-glow sc-glow-blush" />
      <div className="sc-backdrop-grain" />
      <div ref={auraRef} className="sc-aura" />
    </div>
  );
}
