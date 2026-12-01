import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_RECIPIENTS, addRecipients, draftError, formatUbTime, isEmail, lastResultText, sameSettings } from './dailyReportForm.js';

test('addRecipients splits, lowercases, dedupes and rejects invalid tokens', () => {
  const result = addRecipients(['a@scm.mn'], 'B@scm.mn, a@scm.mn; nope  c@scm.mn');
  assert.deepEqual(result.list, ['a@scm.mn', 'b@scm.mn', 'c@scm.mn']);
  assert.deepEqual(result.rejected, ['nope']);
  assert.equal(result.overflow, false);
});

test('addRecipients caps the list at the maximum', () => {
  const many = Array.from({ length: MAX_RECIPIENTS }, (_, i) => `u${i}@scm.mn`);
  const result = addRecipients(many, 'extra@scm.mn');
  assert.equal(result.list.length, MAX_RECIPIENTS);
  assert.equal(result.overflow, true);
});

test('isEmail and draftError', () => {
  assert.equal(isEmail('x@y.mn'), true);
  assert.equal(isEmail('x@y'), false);
  assert.match(draftError({ enabled: true, recipients: [], sendTime: '08:30' }), /имэйл/);
  assert.match(draftError({ enabled: false, recipients: [], sendTime: '8:30' }), /ЦЦ:ММ/);
  assert.equal(draftError({ enabled: false, recipients: [], sendTime: '08:30' }), '');
});

test('sameSettings, formatUbTime and lastResultText', () => {
  const a = { enabled: true, recipients: ['a@b.mn'], sendTime: '08:30', days: 'everyday', includeTrust: true };
  assert.equal(sameSettings(a, { ...a }), true);
  assert.equal(sameSettings(a, { ...a, days: 'weekdays' }), false);
  assert.equal(formatUbTime('2026-11-30T16:05:00Z'), '2026-12-01 00:05');
  assert.equal(lastResultText(null), 'Одоогоор илгээгээгүй.');
  assert.match(lastResultText({ at: '2026-12-01T00:30:00Z', ok: true, sent: 2, failed: 1 }), /2026-12-01 08:30 — амжилттай 2, амжилтгүй 1/);
});

test('catchUpHint appears only when enabled, time passed, allowed day and not yet sent today', async () => {
  const { catchUpHint, CATCH_UP_HINT } = await import('./dailyReportForm.js');
  const draft = { enabled: true, sendTime: '08:30', days: 'everyday' };
  const tuesday9 = new Date('2026-12-01T01:00:00Z'); // 09:00 UB
  assert.equal(catchUpHint(draft, '2026-11-30', tuesday9), CATCH_UP_HINT);
  assert.equal(catchUpHint(draft, '2026-12-01', tuesday9), '');
  assert.equal(catchUpHint({ ...draft, enabled: false }, '', tuesday9), '');
  assert.equal(catchUpHint(draft, '', new Date('2026-11-30T23:00:00Z')), ''); // 07:00 UB, too early
  assert.equal(catchUpHint({ ...draft, days: 'weekdays' }, '', new Date('2026-12-05T02:00:00Z')), ''); // Saturday
});
