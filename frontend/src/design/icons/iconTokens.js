// Загвар 3 — icon tokens. One stroke family across the public site.
// Sizes are CSS px; strokes are in the 24-unit lucide viewBox.
export const ICON_SIZE = { xs: 14, sm: 16, md: 18, lg: 20, xl: 24 };
export const ICON_STROKE = { ui: 1.75, tile: 1.25, art: 0.9 };

// Elements that act as a trigger "host": hovering / focusing / pressing them plays the icon inside.
export const ICON_HOST_SELECTOR = 'a, button, [role="button"], label, summary, .sc-ai-host';

export const resolveIconSize = size => (typeof size === 'number' ? size : ICON_SIZE[size] ?? ICON_SIZE.sm);
export const resolveIconStroke = stroke => (typeof stroke === 'number' ? stroke : ICON_STROKE[stroke] ?? ICON_STROKE.ui);
