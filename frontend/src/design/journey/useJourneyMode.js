import { useEffect, useState } from 'react';

// 'off'  — prefers-reduced-motion: no journey layer at all.
// 'lite' — phones (<768px) and low-power devices: a faint drifting layer only.
// 'full' — hero hand-off, product glow and the footer emblem.
function readMode() {
  if (typeof window === 'undefined') return 'off';
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return 'off';
  const lowPower = (navigator.hardwareConcurrency || 8) <= 4 || Boolean(navigator.connection?.saveData);
  return window.innerWidth < 768 || lowPower ? 'lite' : 'full';
}

export default function useJourneyMode() {
  const [mode, setMode] = useState(readMode);
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setMode(readMode());
    media.addEventListener('change', update);
    window.addEventListener('resize', update, { passive: true });
    return () => { media.removeEventListener('change', update); window.removeEventListener('resize', update); };
  }, []);
  return mode;
}
