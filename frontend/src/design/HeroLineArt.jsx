import { useEffect, useId, useRef } from 'react';
import './HeroLineArt.css';

// A continuous rising sheet of fine wire: narrow at the foot, opening into a
// broad architectural fan. Geometry is built once; CSS only moves the artwork.
const STEPS = 52;
const pointAt = (across, progress) => {
  const centerX = 150 + progress * 148 + Math.sin(progress * Math.PI * 1.18) * 88;
  const centerY = 520 - progress * 408;
  const width = 18 + Math.sin(progress * Math.PI * 0.82) * 118;
  const twist = (progress - 0.44) * Math.PI * 1.18;
  return [
    centerX + across * width * Math.cos(twist),
    centerY + across * width * Math.sin(twist) * 0.6,
  ];
};
const pathThrough = points => points.map(([x, y], index) => `${index ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`).join(' ');
const CONTOURS = Array.from({ length: 38 }, (_, index) => {
  const across = index / 37 * 2 - 1;
  return {
    path: pathThrough(Array.from({ length: STEPS + 1 }, (__, step) => pointAt(across, step / STEPS))),
    opacity: 0.24 + Math.sin(index / 37 * Math.PI) * 0.47,
  };
});
const RIBS = Array.from({ length: 12 }, (_, index) => {
  const progress = 0.06 + index / 11 * 0.9;
  return pathThrough(Array.from({ length: 15 }, (__, step) => pointAt(step / 14 * 2 - 1, progress)));
});

/** Decorative, theme-lit growth sculpture. Never intercepts hero interactions. */
export default function HeroLineArt({ playing = true }) {
  const root = useRef(null);
  const id = useId().replace(/:/g, '');

  useEffect(() => {
    const element = root.current;
    if (!element) return undefined;
    let visible = true;
    const update = () => { element.dataset.running = String(playing && visible && !document.hidden); };
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; update(); });
    observer.observe(element);
    document.addEventListener('visibilitychange', update);
    update();
    return () => { observer.disconnect(); document.removeEventListener('visibilitychange', update); };
  }, [playing]);

  return (
    <div ref={root} className="sc-line-art" data-running="false" aria-hidden="true">
      <div className="sc-line-art__ground" />
      <svg className="sc-line-art__svg" viewBox="0 0 480 600" fill="none" focusable="false">
        <defs>
          <linearGradient id={`${id}-wire`} x1="122" y1="520" x2="370" y2="100" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="var(--accent-soft)" stopOpacity="0.12" />
            <stop offset="0.22" stopColor="var(--accent)" stopOpacity="0.82" />
            <stop offset="0.52" stopColor="var(--accent-soft)" />
            <stop offset="0.72" stopColor="#f5f0e9" stopOpacity="0.95" />
            <stop offset="1" stopColor="var(--accent-soft)" stopOpacity="0.34" />
          </linearGradient>
          <linearGradient id={`${id}-rib`} x1="150" y1="430" x2="390" y2="160" gradientUnits="userSpaceOnUse">
            <stop stopColor="var(--accent-soft)" stopOpacity="0.03" />
            <stop offset="0.65" stopColor="var(--accent-soft)" stopOpacity="0.24" />
            <stop offset="1" stopColor="#fff" stopOpacity="0.07" />
          </linearGradient>
        </defs>
        <g className="sc-line-art__sculpture">
          <g stroke={`url(#${id}-rib)`} strokeWidth="0.6">
            {RIBS.map((path, index) => <path key={index} d={path} vectorEffect="non-scaling-stroke" />)}
          </g>
          <g stroke={`url(#${id}-wire)`} strokeWidth="0.85">
            {CONTOURS.map(({ path, opacity }, index) => <path key={index} d={path} opacity={opacity} vectorEffect="non-scaling-stroke" />)}
          </g>
          <g stroke="var(--accent-soft)" strokeWidth="1.05" strokeLinecap="round">
            {[6, 18, 30].map((index, beat) => <path key={index} className="sc-line-art__glint" d={CONTOURS[index].path} pathLength="1" style={{ '--wire-delay': `${beat * -3.8}s` }} vectorEffect="non-scaling-stroke" />)}
          </g>
        </g>
      </svg>
    </div>
  );
}
