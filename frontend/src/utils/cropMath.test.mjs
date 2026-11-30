import test from 'node:test';
import assert from 'node:assert/strict';
import { CARD_ASPECT, clampOffset, clampZoom, coverScale, cropRect, outputSize, zoomAt } from './cropMath.mjs';

const base = { iw: 2000, ih: 1000, fw: 200, fh: 272, zoom: 1, offset: { x: 0, y: 0 } };

test('coverScale fits the limiting axis', () => {
  assert.equal(coverScale(2000, 1000, 200, 272), 0.272);
  assert.equal(coverScale(1000, 2000, 200, 272), 0.2);
});

test('clampZoom bounds and tolerates NaN', () => {
  assert.equal(clampZoom(0.2), 1);
  assert.equal(clampZoom(99), 4);
  assert.equal(clampZoom(NaN), 1);
});

test('clampOffset keeps the frame covered', () => {
  const o = clampOffset({ x: 9999, y: -9999 }, base);
  // scale .272 -> image 544x272 ; maxX=(544-200)/2=172 ; maxY=0
  assert.equal(o.x, 172);
  assert.equal(Math.abs(o.y), 0);
});

test('cropRect centred has frame aspect and is centred', () => {
  const r = cropRect(base);
  assert.ok(Math.abs(r.sw / r.sh - 200 / 272) < 1e-9);
  assert.ok(Math.abs(r.sx + r.sw / 2 - 1000) < 1e-9);
  assert.ok(Math.abs(r.sy + r.sh / 2 - 500) < 1e-9);
});

test('cropRect follows pan (drag right shows left part) and zoom shrinks the rect', () => {
  const panned = cropRect({ ...base, offset: { x: 100, y: 0 } });
  assert.ok(panned.sx < cropRect(base).sx);
  assert.ok(cropRect({ ...base, zoom: 2 }).sw < cropRect(base).sw / 1.99);
});

test('cropRect never leaves the image even with a stale offset', () => {
  const r = cropRect({ ...base, offset: { x: 5000, y: 5000 } });
  assert.ok(r.sx >= 0 && r.sy >= 0 && r.sx + r.sw <= 2000 + 1e-6 && r.sy + r.sh <= 1000 + 1e-6);
});

test('zoomAt keeps the anchor point stable and clamps offset', () => {
  const anchor = { x: 50, y: 0 };
  const before = cropRect({ ...base, zoom: 1.5, offset: { x: 0, y: 0 } });
  const next = zoomAt({ ...base, zoom: 1.5, offset: { x: 0, y: 0 } }, 2.5, anchor);
  assert.equal(next.zoom, 2.5);
  const after = cropRect({ ...base, zoom: next.zoom, offset: next.offset });
  const pt = r => r.sx + (r.sw * (100 + anchor.x)) / 200;
  assert.ok(Math.abs(pt(before) - pt(after)) < 1e-6);
  assert.equal(zoomAt(base, 50).zoom, 4);
});

test('outputSize: 1200 long side portrait card, no upscaling', () => {
  const big = outputSize(CARD_ASPECT, { sw: 800, sh: 1500 });
  assert.deepEqual(big, { width: 882, height: 1200 });
  const small = outputSize(CARD_ASPECT, { sw: 300, sh: 408 });
  assert.deepEqual(small, { width: 300, height: 408 });
  assert.deepEqual(outputSize(16 / 9, { sw: 3000, sh: 1700 }), { width: 1200, height: 675 });
});
