import { ICON_HOST_SELECTOR } from './iconTokens';

// Touch / pen taps are too short for :active to carry a full animation, so a single delegated
// listener replays the icons inside the tapped host. Mouse users already got the hover beat.
let installed = false;

export function installPressReplay() {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  document.addEventListener('pointerdown', event => {
    if (event.pointerType === 'mouse') return;
    const host = event.target instanceof Element ? event.target.closest(ICON_HOST_SELECTOR) : null;
    if (!host) return;
    host.querySelectorAll('.sc-ai[data-ai]').forEach(icon => {
      icon.classList.remove('is-pressed');
      // Restart the keyframes if the previous tap is still playing.
      void icon.getBoundingClientRect();
      icon.classList.add('is-pressed');
      window.clearTimeout(icon.__scAiTimer);
      icon.__scAiTimer = window.setTimeout(() => icon.classList.remove('is-pressed'), 1000);
    });
  }, { passive: true, capture: true });
}
