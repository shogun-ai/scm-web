// Shared between the intro overlay and the hero: while the body carries the hold class,
// the hero copy waits (and the slider does not autoplay) under the intro curtain.
export const INTRO_EVENT = 'scm-intro-change';
export const INTRO_HOLD_CLASS = 'ij-hero-hold';
export const INTRO_OPEN_CLASS = 'ij-intro-open';
export const isIntroHolding = () => typeof document !== 'undefined' && document.body.classList.contains(INTRO_HOLD_CLASS);
export const isIntroOpen = () => typeof document !== 'undefined' && document.body.classList.contains(INTRO_OPEN_CLASS);

export const INTRO_SEEN_KEY = 'scm-intro-seen';
// Evaluated once at load: a deep link (/calculator, /#products …) never shows the intro, even after navigating home.
const ENTRY_IS_HOME = typeof window !== 'undefined' && window.location.pathname === '/' && !window.location.hash;
export const readIntroSeen = () => { try { return window.sessionStorage.getItem(INTRO_SEEN_KEY) === '1'; } catch { return false; } };
export const writeIntroSeen = () => { try { window.sessionStorage.setItem(INTRO_SEEN_KEY, '1'); } catch { /* private mode */ } };
export const introWillPlay = () => ENTRY_IS_HOME && !readIntroSeen()
  && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
