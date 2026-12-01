import assert from 'node:assert/strict';
import test from 'node:test';
import { isValidHeroSliderInterval, normalizeHeroSliderInterval } from './heroSliderConfig.js';

test('accepts off and whole seconds inside the supported interval', () => {
  for (const value of [0, 3, 15, 37, 120]) assert.equal(isValidHeroSliderInterval(value), true);
});

test('rejects invalid API values without coercing blanks, booleans or arrays', () => {
  for (const value of ['', '0', '15', ' ', null, undefined, false, true, [], [15], {}, NaN, Infinity, -1, 1, 2, 121, 3.5]) {
    assert.equal(isValidHeroSliderInterval(value), false, `Rejected ${String(value)}`);
  }
});

test('reads legacy numeric strings while preserving explicitly disabled autoplay', () => {
  for (const [value, expected] of [[0, 0], ['0', 0], [37, 37], ['37', 37], [' 120 ', 120]]) {
    assert.equal(normalizeHeroSliderInterval(value), expected);
  }
});

test('falls back to fifteen seconds for missing or corrupt saved values', () => {
  for (const value of ['', ' ', null, undefined, false, [], 'invalid', 1, -3, 121, 3.5, NaN, Infinity]) {
    assert.equal(normalizeHeroSliderInterval(value), 15);
  }
});

test('slide art accepts the known animations and falls back to none', async () => {
  const { HERO_SLIDE_ARTS, normalizeHeroSlideArt } = await import('./heroSliderConfig.js');
  assert.deepEqual([...HERO_SLIDE_ARTS], ['none', 'tree']);
  for (const [value, expected] of [['tree', 'tree'], [' Tree ', 'tree'], ['none', 'none']]) {
    assert.equal(normalizeHeroSlideArt(value), expected);
  }
  for (const value of ['', 'forest', '<script>', null, undefined, 1, true, [], {}, ['tree']]) {
    assert.equal(normalizeHeroSlideArt(value), 'none', `Rejected ${String(value)}`);
  }
});
