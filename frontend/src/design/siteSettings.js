// Admin-controlled site settings (CMS `site_font`, `logo_scale`). Pure helpers: validate on read, never trust config.
export const SYSTEM_FALLBACK = "system-ui, -apple-system, 'Segoe UI', Arial, sans-serif";
// Every font here ships Cyrillic + Cyrillic-Extended (ө/ү). Montserrat stays last as the glyph safety net.
export const SITE_FONTS = [
  { id: 'inter', label: 'Inter', desc: 'Стандарт', family: "'Inter Variable', 'Inter'" },
  { id: 'montserrat', label: 'Montserrat', desc: 'Өргөн, геометр', family: "'Montserrat'" },
  { id: 'manrope', label: 'Manrope', desc: 'Орчин үеийн', family: "'Manrope Variable', 'Manrope'" },
  { id: 'golos', label: 'Golos Text', desc: 'Кирилл тусгай', family: "'Golos Text Variable', 'Golos Text'" },
];
export const DEFAULT_SITE_FONT = 'inter';
export const LOGO_SCALE_MIN = 70;
export const LOGO_SCALE_MAX = 150;
export const LOGO_SCALE_STEP = 5;
export const LOGO_SCALE_DEFAULT = 100;
export const FONT_PREVIEW_TEXT = 'Солонго Капитал — Өөрийн хөрөнгө 7 тэрбум ₮';

export function resolveSiteFont(value) {
  const key = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return SITE_FONTS.some(font => font.id === key) ? key : DEFAULT_SITE_FONT;
}

export function siteFontStack(id) {
  const font = SITE_FONTS.find(item => item.id === resolveSiteFont(id));
  return `${font.family}, 'Montserrat', ${SYSTEM_FALLBACK}`;
}

// Percent in [70, 150], snapped to the step; anything unparsable becomes 100.
export function resolveLogoScale(value) {
  if (value === null || value === undefined || (typeof value === 'string' && value.trim() === '') || typeof value === 'boolean') return LOGO_SCALE_DEFAULT;
  const number = Number(typeof value === 'string' ? value.replace('%', '').trim() : value);
  if (!Number.isFinite(number)) return LOGO_SCALE_DEFAULT;
  const snapped = Math.round(number / LOGO_SCALE_STEP) * LOGO_SCALE_STEP;
  return Math.min(LOGO_SCALE_MAX, Math.max(LOGO_SCALE_MIN, snapped));
}

// CSS custom properties for <html>. Mobile and intro get clamped copies so the pill / lockup never overflow.
export function siteCssVars(cfg = {}) {
  const percent = resolveLogoScale(cfg.logo_scale);
  const scale = percent / 100;
  return {
    '--site-font': siteFontStack(cfg.site_font),
    '--logo-scale': String(scale),
    '--logo-scale-m': String(Math.min(scale, 1.15)),
    '--logo-scale-intro': String(Math.min(1.2, Math.max(0.85, scale))),
  };
}
