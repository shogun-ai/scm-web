// Public site colour themes. CMS `theme_color` picks one; legacy values (#003B5C, gold, …) fall back to ember.
// `?theme=<name>` overrides for local comparison.
export const SITE_THEMES = ['ember', 'sky', 'ocean', 'emerald', 'royal'];
export const DEFAULT_SITE_THEME = 'ember';

export function resolveSiteTheme(cmsValue, search = typeof window !== 'undefined' ? window.location.search : '') {
  const override = new URLSearchParams(search).get('theme');
  const pick = value => (typeof value === 'string' && SITE_THEMES.includes(value.trim().toLowerCase()) ? value.trim().toLowerCase() : null);
  return pick(override) || pick(cmsValue) || DEFAULT_SITE_THEME;
}
