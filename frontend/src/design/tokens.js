// Загвар 3 — shared motion tokens. Keep every beat on these curves so the site feels like one system.
export const EASE_OUT = [0.22, 1, 0.36, 1];
export const EASE_IN_OUT = [0.65, 0, 0.35, 1];
export const EASE_IN = [0.55, 0, 1, 0.45];

export const SPRING_SOFT = { type: 'spring', stiffness: 170, damping: 26, mass: 0.9 };
export const SPRING_SNAPPY = { type: 'spring', stiffness: 320, damping: 30, mass: 0.8 };
export const SPRING_CAROUSEL = { type: 'spring', stiffness: 210, damping: 30, mass: 1 };

export const FADE_UP = {
  hidden: { opacity: 0, y: 18, filter: 'blur(8px)' },
  show: { opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: 0.7, ease: EASE_OUT }, transitionEnd: { filter: 'none' } },
};

// Remembers the last pointer position so route changes can open as a circular reveal from it.
export const pointer = { x: 0, y: 0, at: 0 };
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', event => {
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    pointer.at = performance.now();
  }, { passive: true, capture: true });
}

export const finePointer = () => typeof window !== 'undefined'
  && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

/** Stagger container + item pair for lists that reveal once. */
export const staggerParent = (stagger = 0.07, delayChildren = 0) => ({
  hidden: {},
  show: { transition: { staggerChildren: stagger, delayChildren } },
});
export const staggerChild = {
  hidden: { opacity: 0, y: 20, filter: 'blur(8px)' },
  show: { opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: 0.7, ease: EASE_OUT }, transitionEnd: { filter: 'none' } },
};
