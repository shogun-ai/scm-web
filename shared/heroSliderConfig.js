export const DEFAULT_HERO_SLIDER_INTERVAL = 15;
export const MIN_HERO_SLIDER_INTERVAL = 3;
export const MAX_HERO_SLIDER_INTERVAL = 120;

export function isValidHeroSliderInterval(value) {
  return typeof value === 'number' && Number.isInteger(value)
    && (value === 0 || (value >= MIN_HERO_SLIDER_INTERVAL && value <= MAX_HERO_SLIDER_INTERVAL));
}

// Stored values may predate numeric validation. Never treat an empty value as off.
export function normalizeHeroSliderInterval(value) {
  const interval = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  return isValidHeroSliderInterval(interval) ? interval : DEFAULT_HERO_SLIDER_INTERVAL;
}

// Optional animated line-art a marketing slide can show instead of its image.
export const HERO_SLIDE_ARTS = Object.freeze(['none', 'tree']);

export function normalizeHeroSlideArt(value) {
  const art = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return HERO_SLIDE_ARTS.includes(art) ? art : 'none';
}
