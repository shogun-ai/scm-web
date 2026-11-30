import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveSiteFont, siteFontStack, resolveLogoScale, siteCssVars, SITE_FONTS } from './siteSettings.js';

test('resolveSiteFont whitelists and falls back to inter', () => {
  assert.equal(resolveSiteFont('manrope'), 'manrope');
  assert.equal(resolveSiteFont(' Golos '), 'golos');
  assert.equal(resolveSiteFont(' MONTSERRAT '), 'montserrat');
  for (const bad of [undefined, null, '', 'Comic Sans', 'x; background:red', 42, {}]) assert.equal(resolveSiteFont(bad), 'inter');
});

test('siteFontStack never leaks unknown input and keeps Montserrat fallback', () => {
  assert.ok(siteFontStack('evil}</style>').startsWith("'Inter Variable'"));
  for (const f of SITE_FONTS) assert.ok(siteFontStack(f.id).includes("'Montserrat'"));
});

test('resolveLogoScale clamps, snaps and defaults', () => {
  assert.equal(resolveLogoScale(100), 100);
  assert.equal(resolveLogoScale('125'), 125);
  assert.equal(resolveLogoScale('130%'), 130);
  assert.equal(resolveLogoScale(10), 70);
  assert.equal(resolveLogoScale(999), 150);
  assert.equal(resolveLogoScale(112), 110);
  for (const bad of [undefined, null, '', 'abc', NaN, Infinity, true, {}]) assert.equal(resolveLogoScale(bad), 100);
});

test('siteCssVars clamps mobile and intro scale', () => {
  const max = siteCssVars({ site_font: 'manrope', logo_scale: '150' });
  assert.equal(max['--logo-scale'], '1.5');
  assert.equal(max['--logo-scale-m'], '1.15');
  assert.equal(max['--logo-scale-intro'], '1.2');
  assert.ok(max['--site-font'].startsWith("'Manrope Variable'"));
  const min = siteCssVars({ logo_scale: 70 });
  assert.equal(min['--logo-scale-m'], '0.7');
  assert.equal(min['--logo-scale-intro'], '0.85');
  assert.equal(siteCssVars()['--logo-scale'], '1');
});
