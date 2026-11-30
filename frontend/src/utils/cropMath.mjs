// Pure crop geometry for the product card image cropper (no DOM).
// Model: the frame (fw x fh display px) is fixed; the image is drawn at coverScale * zoom, centred at
// (frame centre + offset). zoom >= 1 means the image always covers the frame.

// Public carousel card (design/ProductCoverflow.jsx): cardH = cardW * 1.36 on desktop.
export const CARD_ASPECT = 1 / 1.36;
export const MIN_ZOOM = 1;
export const MAX_ZOOM = 4;
export const OUTPUT_LONG_SIDE = 1200;

export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function coverScale(iw, ih, fw, fh) {
  return Math.max(fw / iw, fh / ih);
}

export function clampZoom(zoom) {
  return Number.isFinite(zoom) ? clamp(zoom, MIN_ZOOM, MAX_ZOOM) : MIN_ZOOM;
}

// Keep the frame fully covered by the image.
export function clampOffset(offset, { iw, ih, fw, fh, zoom }) {
  const scale = coverScale(iw, ih, fw, fh) * zoom;
  const maxX = Math.max(0, (iw * scale - fw) / 2);
  const maxY = Math.max(0, (ih * scale - fh) / 2);
  return { x: clamp(offset.x, -maxX, maxX), y: clamp(offset.y, -maxY, maxY) };
}

// Change zoom while keeping the point under the frame-centre-relative `anchor` fixed.
export function zoomAt({ iw, ih, fw, fh, zoom, offset }, nextZoom, anchor = { x: 0, y: 0 }) {
  const z = clampZoom(nextZoom);
  const ratio = z / zoom;
  const next = { x: anchor.x - (anchor.x - offset.x) * ratio, y: anchor.y - (anchor.y - offset.y) * ratio };
  return { zoom: z, offset: clampOffset(next, { iw, ih, fw, fh, zoom: z }) };
}

// Source rectangle (natural image px) that is visible inside the frame.
export function cropRect({ iw, ih, fw, fh, zoom, offset }) {
  const scale = coverScale(iw, ih, fw, fh) * zoom;
  const sw = fw / scale;
  const sh = fh / scale;
  const sx = clamp(iw / 2 - (fw / 2 + offset.x) / scale, 0, Math.max(0, iw - sw));
  const sy = clamp(ih / 2 - (fh / 2 + offset.y) / scale, 0, Math.max(0, ih - sh));
  return { sx, sy, sw, sh };
}

// Output canvas size for an aspect (w/h): long side capped at `longSide`, never upscaled beyond the source crop.
export function outputSize(aspect, rect, longSide = OUTPUT_LONG_SIDE) {
  const portrait = aspect <= 1;
  const sourceLong = portrait ? rect.sh : rect.sw;
  const long = Math.max(1, Math.round(Math.min(longSide, sourceLong)));
  return portrait
    ? { width: Math.max(1, Math.round(long * aspect)), height: long }
    : { width: long, height: Math.max(1, Math.round(long / aspect)) };
}

// Keyboard helpers: arrow step in display px.
export const PAN_STEP = 16;
export const ZOOM_STEP = 0.1;
