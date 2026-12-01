import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DAILY_REPORT_KEY, MAX_RECIPIENTS, TEST_LIMIT, buildReport, createDailyReport, formatMnt, normalizeStored, registerDailyReportRoutes,
  renderReportHtml, renderReportText, reportSubject, scheduleDecision, validateSettings,
} from './dailyReport.js';
import { MAX_ATTEMPTS, RETRY_GAP_MS, STALE_CLAIM_MS } from './dailyReport.js';
import { isPublicConfigRow, PUBLIC_CONFIG_FILTER } from './publicConfig.js';

const NOW = new Date('2026-12-01T01:00:00Z'); // Tuesday 09:00 in Ulaanbaatar
const SETTINGS = { enabled: true, recipients: ['a@scm.mn'], sendTime: '08:30', days: 'everyday', includeTrust: true };
const quiet = { info() {}, error() {} };
const iso = (key, hour = 3) => new Date(`${key}T${String(hour).padStart(2, '0')}:00:00Z`).toISOString(); // hour is UTC

// Minimal in-memory SiteConfig covering the operations dailyReport uses.
function fakeSiteConfig(initial) {
  const docs = new Map();
  if (initial) docs.set(DAILY_REPORT_KEY, { key: DAILY_REPORT_KEY, value: { ...initial } });
  const setPath = (doc, path, value) => {
    if (path === 'updatedAt') { doc.updatedAt = value; return; }
    const parts = path.split('.');
    let target = doc;
    for (const part of parts.slice(0, -1)) target = target[part] ??= {};
    target[parts.at(-1)] = value;
  };
  const matches = (doc, filter) => Object.entries(filter).every(([path, cond]) => {
    if (path === '$and') return cond.every(item => matches(doc, item));
    if (path === '$or') return cond.some(item => matches(doc, item));
    const actual = path.split('.').reduce((v, part) => v?.[part], doc);
    if (cond && typeof cond === 'object') {
      return Object.entries(cond).every(([op, v]) => (op === '$ne' ? actual !== v : op === '$lt' ? actual !== undefined && actual < v : op === '$lte' ? actual !== undefined && actual <= v : op === '$exists' ? (actual !== undefined) === v : false));
    }
    return actual === cond;
  });
  return {
    docs,
    findOne(filter) { const doc = docs.get(filter.key); return { lean: async () => (doc ? structuredClone(doc) : null) }; },
    async updateOne(filter, update, options = {}) {
      let doc = docs.get(filter.key);
      let upserted = false;
      if (!doc) {
        if (!options.upsert) return { modifiedCount: 0 };
        doc = { key: filter.key }; docs.set(filter.key, doc); upserted = true;
        for (const [path, value] of Object.entries(update.$setOnInsert || {})) setPath(doc, path, value);
      }
      if (!upserted && !matches(doc, filter)) return { modifiedCount: 0 };
      for (const [path, value] of Object.entries(update.$set || {})) setPath(doc, path, value);
      return { modifiedCount: upserted ? 0 : 1, upsertedCount: upserted ? 1 : 0 };
    },
  };
}

const PII_LOAN = { createdAt: iso('2026-11-30'), status: 'pending', selectedProduct: 'cons_loan', amount: 5000000, lastname: 'Бат', firstname: 'Болд', regNo: 'УА99112233', phone: '99112233', email: 'victim@example.com', assignee: { userId: 'u1', name: 'Ажилтан Оюу' } };
const PII_TRUST = { createdAt: iso('2026-11-30'), status: 'pending', amount: '2000000', lastname: 'Дорж', firstname: 'Сараа', phone: '88001122', email: 'trust-victim@example.com' };

function makeService({ sent = [], mailer, settings = SETTINGS, loans = [PII_LOAN], trusts = [PII_TRUST], now = () => NOW, store = fakeSiteConfig({ ...settings }), logs = [], env = {} } = {}) {
  const realMailer = mailer || { enabled: true, async send(message) { sent.push(message); return { result: 'sent' }; } };
  const model = rows => ({ aggregate: async () => rows });
  const service = createDailyReport({ SiteConfig: store, LoanRequest: model(loans), TrustRequest: model(trusts), mailer: realMailer, createLog: async (user, action, details) => logs.push({ user, action, details }), now, logger: quiet, env });
  return { service, store, sent, logs };
}

test('validateSettings accepts a valid body and normalizes recipients', () => {
  const result = validateSettings({ ...SETTINGS, recipients: [' A@SCM.mn ', 'a@scm.mn', 'b@scm.mn'] });
  assert.equal(result.ok, true);
  assert.deepEqual(result.value.recipients, ['a@scm.mn', 'b@scm.mn']);
});

test('validateSettings rejects bad emails, too many recipients, bad time/days and wrong types', () => {
  assert.equal(validateSettings({ ...SETTINGS, recipients: ['not-an-email'] }).errors.recipients.length > 0, true);
  assert.equal(validateSettings({ ...SETTINGS, recipients: ['ok@scm.mn', 5] }).ok, false);
  assert.equal(validateSettings({ ...SETTINGS, recipients: 'a@scm.mn' }).ok, false);
  const many = Array.from({ length: MAX_RECIPIENTS + 1 }, (_, i) => `u${i}@scm.mn`);
  assert.ok(validateSettings({ ...SETTINGS, recipients: many }).errors.recipients);
  assert.equal(validateSettings({ ...SETTINGS, recipients: many.slice(0, MAX_RECIPIENTS) }).ok, true);
  for (const sendTime of ['8:30', '24:00', '08:60', '08:30:00', '', 830, null]) assert.ok(validateSettings({ ...SETTINGS, sendTime }).errors.sendTime, String(sendTime));
  assert.ok(validateSettings({ ...SETTINGS, days: 'weekends' }).errors.days);
  assert.ok(validateSettings({ ...SETTINGS, enabled: 'yes' }).errors.enabled);
  assert.ok(validateSettings({ ...SETTINGS, includeTrust: 1 }).errors.includeTrust);
  assert.equal(validateSettings(null).ok, false);
  assert.equal(validateSettings([]).ok, false);
});

test('enabling without recipients is rejected but disabling an empty list is fine', () => {
  assert.ok(validateSettings({ ...SETTINGS, recipients: [] }).errors.recipients);
  assert.equal(validateSettings({ ...SETTINGS, enabled: false, recipients: [] }).ok, true);
});

test('normalizeStored falls back to safe defaults', () => {
  const stored = normalizeStored({ enabled: 'true', recipients: ['bad', 'X@Y.mn'], sendTime: '99:99', days: 'x' });
  assert.deepEqual(stored.settings, { enabled: false, recipients: ['x@y.mn'], sendTime: '08:30', days: 'everyday', includeTrust: true });
  assert.equal(normalizeStored(null).lastResult, null);
});

test('scheduleDecision: before/after time, disabled, weekdays and already sent', () => {
  const base = { settings: SETTINGS, lastSentDay: '' };
  assert.equal(scheduleDecision(base, new Date('2026-11-30T23:29:00Z')).reason, 'too_early'); // 07:29 UB
  assert.equal(scheduleDecision(base, new Date('2026-12-01T00:30:00Z')).due, true); // 08:30 UB sharp
  assert.equal(scheduleDecision(base, new Date('2026-12-01T10:00:00Z')).due, true); // late catch-up, same UB day
  assert.equal(scheduleDecision({ ...base, settings: { ...SETTINGS, enabled: false } }, NOW).reason, 'disabled');
  assert.equal(scheduleDecision({ ...base, lastSentDay: '2026-12-01' }, NOW).reason, 'already_sent');
  assert.equal(scheduleDecision({ ...base, lastSentDay: '2026-11-30' }, NOW).due, true);
  const weekdays = { settings: { ...SETTINGS, days: 'weekdays' }, lastSentDay: '' };
  assert.equal(scheduleDecision(weekdays, new Date('2026-12-05T02:00:00Z')).reason, 'weekend'); // Saturday
  assert.equal(scheduleDecision(weekdays, new Date('2026-12-06T02:00:00Z')).reason, 'weekend'); // Sunday
  assert.equal(scheduleDecision(weekdays, new Date('2026-12-07T02:00:00Z')).due, true); // Monday
});

test('scheduleDecision honours the Ulaanbaatar day boundary (00:00 UB = 16:00 UTC)', () => {
  const state = { settings: { ...SETTINGS, sendTime: '00:00' }, lastSentDay: '2026-11-30' };
  const before = scheduleDecision(state, new Date('2026-11-30T15:59:00Z'));
  assert.equal(before.today, '2026-11-30');
  assert.equal(before.reason, 'already_sent');
  const after = scheduleDecision(state, new Date('2026-11-30T16:00:00Z'));
  assert.equal(after.today, '2026-12-01');
  assert.equal(after.due, true);
  // Saturday 23:30 UTC Friday-evening-in-UTC is already Saturday in UB.
  assert.equal(scheduleDecision({ settings: { ...SETTINGS, days: 'weekdays', sendTime: '00:00' }, lastSentDay: '' }, new Date('2026-12-04T16:00:00Z')).reason, 'weekend');
});

test('tick sends once to every recipient, stores lastResult and writes a system log', async () => {
  const { service, store, sent, logs } = makeService({ settings: { ...SETTINGS, recipients: ['a@scm.mn', 'b@scm.mn'] } });
  const result = await service.tick();
  assert.deepEqual([result.status, result.sent, result.failed], ['sent', 2, 0]);
  assert.deepEqual(sent.map(m => m.to), ['a@scm.mn', 'b@scm.mn']);
  assert.ok(sent.every(m => m.html && m.text && !m.replyTo && m.subject.startsWith('Солонго Капитал ББСБ — Өглөөний тайлан 2026-12-01')));
  const doc = store.docs.get(DAILY_REPORT_KEY).value;
  assert.equal(doc.lastSentDay, '2026-12-01');
  assert.equal(doc.lastResult.ok, true);
  assert.equal(doc.lastResult.sent, 2);
  assert.equal(logs[0].action, 'daily_report_sent');
  assert.equal(logs[0].user.role, 'system');
  assert.ok(!/@/.test(logs[0].details));
  assert.equal((await service.tick()).reason, 'already_sent');
  assert.equal(sent.length, 2);
});

test('claim prevents a double send when two instances tick concurrently', async () => {
  const store = fakeSiteConfig({ ...SETTINGS });
  const sent = [];
  const a = makeService({ store, sent }).service;
  const b = makeService({ store, sent }).service;
  const results = await Promise.all([a.tick(), b.tick(), a.tick()]);
  assert.equal(results.filter(r => r.status === 'sent').length, 1);
  assert.equal(sent.length, 1);
  assert.equal(await a.claim('2026-12-01'), false);
  assert.equal(await a.claim('2026-12-02'), true);
});

test('tick does nothing when disabled, mailer is off, no recipients or too early', async () => {
  assert.equal((await makeService({ settings: { ...SETTINGS, enabled: false } }).service.tick()).reason, 'disabled');
  const off = makeService({ mailer: { enabled: false, send: async () => ({ result: 'skipped' }) } });
  assert.equal((await off.service.tick()).reason, 'mail_disabled');
  assert.equal(off.store.docs.get(DAILY_REPORT_KEY).value.lastSentDay, undefined); // not claimed, so it can send once mail is configured
  assert.equal((await makeService({ settings: { ...SETTINGS, recipients: [] } }).service.tick()).reason, 'no_recipients');
  assert.equal((await makeService({ now: () => new Date('2026-11-30T22:00:00Z') }).service.tick()).reason, 'too_early');
  assert.equal((await createDailyReport({ SiteConfig: fakeSiteConfig(), LoanRequest: {}, TrustRequest: {}, mailer: { enabled: true, send: async () => ({}) }, now: () => NOW, logger: quiet }).tick()).reason, 'disabled');
});

test('one failing recipient does not block the others (including a throwing mailer)', async () => {
  const delivered = [];
  const mailer = { enabled: true, async send(message) {
    if (message.to === 'bad@scm.mn') return { result: 'failed', code: 'EENVELOPE' };
    if (message.to === 'boom@scm.mn') throw new Error('smtp exploded');
    delivered.push(message.to); return { result: 'sent' };
  } };
  const { service, store } = makeService({ mailer, settings: { ...SETTINGS, recipients: ['bad@scm.mn', 'boom@scm.mn', 'good@scm.mn'] } });
  const result = await service.tick();
  assert.deepEqual([result.sent, result.failed], [1, 2]);
  assert.deepEqual(delivered, ['good@scm.mn']);
  const last = store.docs.get(DAILY_REPORT_KEY).value.lastResult;
  assert.deepEqual([last.ok, last.sent, last.failed], [false, 1, 2]);
});

test('a build failure releases the claim for a retry but gives up after repeated failures', async () => {
  const store = fakeSiteConfig({ ...SETTINGS });
  const service = createDailyReport({ SiteConfig: store, LoanRequest: { aggregate: async () => { throw new Error('db down'); } }, TrustRequest: { aggregate: async () => [] }, mailer: { enabled: true, send: async () => ({ result: 'sent' }) }, now: () => NOW, logger: quiet });
  for (let i = 0; i < 3; i += 1) assert.equal((await service.tick()).reason, 'build_failed');
  assert.equal(store.docs.get(DAILY_REPORT_KEY).value.lastSentDay, '2026-12-01'); // third failure keeps the claim
  assert.equal((await service.tick()).reason, 'already_sent');
  assert.equal(store.docs.get(DAILY_REPORT_KEY).value.lastResult.ok, false);
});

test('report HTML and text contain no applicant PII even when rows carry names, phones and registers', async () => {
  const { service } = makeService();
  const built = await service.build({ includeTrust: true });
  const haystack = `${built.html}\n${built.text}\n${built.subject}`;
  for (const secret of ['Бат', 'Болд', 'УА99112233', '99112233', 'victim@example.com', 'Дорж', 'Сараа', '88001122', 'trust-victim']) assert.ok(!haystack.includes(secret), secret);
  assert.ok(haystack.includes('Ажилтан Оюу')); // staff display name only
  assert.equal(JSON.stringify(built.report).includes('victim'), false);
});

test('amounts are formatted as MNT with thousands separators and buildReport counts per UB day', () => {
  assert.equal(formatMnt(1234567.4), '₮1,234,567');
  assert.equal(formatMnt(0), '₮0');
  assert.equal(formatMnt('abc'), '₮0');
  const report = buildReport({
    now: NOW,
    loanRows: [
      { createdAt: '2026-11-30T15:59:00Z', amount: 1000000, selectedProduct: 'cons_loan', status: 'pending' }, // 23:59 UB Nov 30 = yesterday
      { createdAt: '2026-11-30T16:01:00Z', amount: 9999999, status: 'pending' }, // Dec 1 UB = today, not counted
      { createdAt: '2026-11-29T05:00:00Z', amount: 500000, selectedProduct: 'cons_loan', status: 'pending' },
      { createdAt: '2026-11-10T05:00:00Z', amount: 250000, selectedProduct: 'biz_loan', taskStatus: 'in_review', assignee: { userId: 'u1', name: 'Оюу' }, taskUpdatedAt: '2026-11-10T05:00:00Z' },
      { createdAt: '2026-10-10T05:00:00Z', amount: 777, taskStatus: 'resolved' },
    ],
    trustRows: [{ createdAt: '2026-11-30T05:00:00Z', amount: '300000', status: 'pending' }, { createdAt: '2026-11-30T05:00:00Z', status: 'closed' }],
  });
  assert.equal(report.dataDay, '2026-11-30');
  assert.equal(report.loans.yesterday.count, 1);
  assert.equal(report.loans.yesterday.amount, 1000000);
  assert.equal(report.loans.yesterday.delta, 0);
  assert.equal(report.loans.month.count, 3);
  assert.equal(report.loans.month.amount, 1750000);
  assert.equal(report.loans.trend.length, 7);
  assert.equal(report.loans.trend.at(-1).date, '2026-11-30');
  assert.equal(report.loans.overdue, 1);
  assert.equal(report.loans.open, 4);
  assert.equal(report.loans.byProduct[0].count, 2);
  assert.equal(report.trusts.yesterday.count, 2);
  assert.equal(report.trusts.open, 1);
  assert.equal(report.trusts.yesterday.amount, 300000);
  assert.equal(buildReport({ now: NOW, includeTrust: false }).trusts, null);
  // First day of the month reports the whole previous month.
  assert.equal(report.monthStart, '2026-11-01');
  const html = renderReportHtml(report);
  assert.ok(html.includes('₮1,000,000'));
  assert.ok(html.includes('Итгэлцлийн хүсэлт'));
  assert.ok(!renderReportHtml(buildReport({ now: NOW, includeTrust: false })).includes('Итгэлцлийн хүсэлт'));
});

test('HTML is email-safe: tables, inline CSS, no scripts or external resources, escaped values, admin link and footer', () => {
  const report = buildReport({ now: NOW, loanRows: [{ createdAt: '2026-11-30T05:00:00Z', assignee: { userId: 'u', name: '<script>alert(1)</script>' }, status: 'assigned' }], trustRows: [] });
  const html = renderReportHtml(report, { adminUrl: 'https://www.scm.mn/admin' });
  assert.ok(!/<script|<link|<img|@import|url\(http/i.test(html));
  assert.ok(html.includes('<table'));
  assert.ok(html.includes('href="https://www.scm.mn/admin"'));
  assert.ok(html.includes('Энэ имэйлийг автоматаар илгээв. Тохиргоог админ → Хяналтын самбараас өөрчилнө.'));
  assert.ok(html.includes('Солонго Капитал ББСБ'));
  assert.ok(/[?&](token|key)=/i.test(html) === false);
  assert.ok(!html.includes('<script>alert'));
  assert.ok(renderReportText(report).includes('https://www.scm.mn/admin'));
  assert.ok(reportSubject(report).includes('2026-12-01'));
});

// ---- routes ----
function fakeApp() {
  const routes = new Map();
  const add = method => (path, ...handlers) => routes.set(`${method} ${path}`, handlers);
  return { routes, get: add('GET'), put: add('PUT'), post: add('POST') };
}
async function call(app, key, { user, body, query } = {}) {
  const res = { statusCode: 200, headers: {}, body: undefined, set(a, b) { Object.assign(this.headers, typeof a === 'string' ? { [a]: b } : a); return this; }, status(code) { this.statusCode = code; return this; }, json(data) { this.body = data; return this; }, send(data) { this.body = data; return this; } };
  const req = { body, query: query || {}, user };
  const handlers = app.routes.get(key);
  let index = 0;
  const next = async () => { const handler = handlers[index++]; if (handler) await handler(req, res, next); };
  await next();
  return res;
}
const authenticate = (req, _res, next) => next();
const requireAdmin = (req, res, next) => (req.user?.role !== 'admin' && !req.user?.roles?.includes('admin') ? res.status(403).json({ message: 'Forbidden' }) : next());
const ADMIN = { _id: 'adm1', role: 'admin', email: 'boss@scm.mn', name: 'Boss' };

function routeFixture(options) {
  const fixture = makeService(options);
  const app = fakeApp();
  const logs = [];
  registerDailyReportRoutes({ app, service: fixture.service, authenticateUser: authenticate, requireAdmin, createLog: async (user, action, details) => logs.push({ user, action, details }), logger: quiet });
  return { ...fixture, app, routeLogs: logs };
}

test('all daily-report routes require an admin', async () => {
  const { app, sent, store } = routeFixture();
  for (const key of ['GET /api/admin/daily-report', 'PUT /api/admin/daily-report', 'GET /api/admin/daily-report/preview', 'POST /api/admin/daily-report/test']) {
    assert.ok(app.routes.has(key), key);
    for (const user of [{ _id: 'x', role: 'staff' }, { _id: 'y', roles: ['manager'] }, undefined]) {
      const res = await call(app, key, { user, body: { ...SETTINGS, recipients: ['evil@x.mn'] } });
      assert.equal(res.statusCode, 403, `${key} ${JSON.stringify(user)}`);
    }
  }
  assert.equal(sent.length, 0);
  assert.deepEqual(store.docs.get(DAILY_REPORT_KEY).value.recipients, ['a@scm.mn']);
  assert.equal((await call(app, 'GET /api/admin/daily-report', { user: { roles: ['admin'] } })).statusCode, 200);
});

test('GET returns settings, lastResult and mailerEnabled; PUT validates strictly and saves without clobbering lastSentDay', async () => {
  const { app, store, routeLogs } = routeFixture({ settings: { ...SETTINGS, lastSentDay: '2026-11-30', lastResult: { at: '2026-11-30T00:30:00Z', ok: true, sent: 1, failed: 0 } } });
  const got = await call(app, 'GET /api/admin/daily-report', { user: ADMIN });
  assert.equal(got.body.mailerEnabled, true);
  assert.equal(got.body.settings.sendTime, '08:30');
  assert.equal(got.body.lastResult.sent, 1);
  const bad = await call(app, 'PUT /api/admin/daily-report', { user: ADMIN, body: { ...SETTINGS, sendTime: '25:00' } });
  assert.equal(bad.statusCode, 400);
  assert.ok(bad.body.errors.sendTime);
  const ok = await call(app, 'PUT /api/admin/daily-report', { user: ADMIN, body: { ...SETTINGS, recipients: ['New@SCM.mn'], sendTime: '09:15', days: 'weekdays', includeTrust: false } });
  assert.equal(ok.statusCode, 200);
  assert.deepEqual(ok.body.settings.recipients, ['new@scm.mn']);
  const value = store.docs.get(DAILY_REPORT_KEY).value;
  assert.equal(value.sendTime, '09:15');
  assert.equal(value.lastSentDay, '2026-11-30');
  assert.equal(routeLogs[0].action, 'daily_report_settings');
  assert.ok(!routeLogs[0].details.includes('@'));
});

test('PUT on a fresh install upserts an internal-group document', async () => {
  const { app, store } = routeFixture({ store: fakeSiteConfig() });
  const res = await call(app, 'PUT /api/admin/daily-report', { user: ADMIN, body: SETTINGS });
  assert.equal(res.statusCode, 200);
  const doc = store.docs.get(DAILY_REPORT_KEY);
  assert.equal(doc.group, 'internal');
  assert.equal(doc.value.enabled, true);
});

test('preview serves sandboxed HTML', async () => {
  const { app } = routeFixture();
  const res = await call(app, 'GET /api/admin/daily-report/preview', { user: ADMIN, query: { includeTrust: '0' } });
  assert.equal(res.statusCode, 200);
  assert.match(res.headers['Content-Type'], /^text\/html/);
  assert.match(res.headers['Content-Security-Policy'], /sandbox/);
  assert.ok(res.body.startsWith('<!DOCTYPE html>'));
  assert.ok(!res.body.includes('Итгэлцлийн хүсэлт'));
});

test('test send goes to the admin or a saved recipient, never touches lastSentDay and is rate limited', async () => {
  const { app, sent, store } = routeFixture();
  const own = await call(app, 'POST /api/admin/daily-report/test', { user: ADMIN, body: {} });
  assert.equal(own.statusCode, 200);
  assert.equal(sent[0].to, 'boss@scm.mn');
  assert.ok(sent[0].subject.startsWith('[Туршилт]'));
  const saved = await call(app, 'POST /api/admin/daily-report/test', { user: ADMIN, body: { to: 'A@scm.mn' } });
  assert.equal(saved.statusCode, 200);
  assert.equal(sent[1].to, 'a@scm.mn');
  const stranger = await call(app, 'POST /api/admin/daily-report/test', { user: ADMIN, body: { to: 'stranger@x.mn' } });
  assert.equal(stranger.statusCode, 400);
  assert.equal(store.docs.get(DAILY_REPORT_KEY).value.lastSentDay, undefined);
  let last;
  for (let i = 0; i < TEST_LIMIT.max; i += 1) last = await call(app, 'POST /api/admin/daily-report/test', { user: ADMIN, body: {} });
  assert.equal(last.statusCode, 429);
});

test('test send reports 503 when mail is not configured', async () => {
  const { app, sent } = routeFixture({ mailer: { enabled: false, send: async () => ({ result: 'skipped' }) } });
  const res = await call(app, 'POST /api/admin/daily-report/test', { user: ADMIN, body: {} });
  assert.equal(res.statusCode, 503);
  assert.equal(sent.length, 0);
  assert.equal((await call(app, 'GET /api/admin/daily-report', { user: ADMIN })).body.mailerEnabled, false);
});

test('start schedules an unref-able interval, is idempotent and stop clears it', () => {
  const calls = [];
  const handle = { unref() { calls.push('unref'); } };
  const { service } = makeService();
  const svc = createDailyReport({ SiteConfig: fakeSiteConfig(), LoanRequest: {}, TrustRequest: {}, mailer: { enabled: true, send: async () => ({}) }, logger: quiet, setIntervalFn: (fn, ms) => { calls.push(ms); return handle; }, clearIntervalFn: h => calls.push(h === handle ? 'cleared' : 'wrong') });
  assert.equal(svc.start(), true);
  assert.equal(svc.start(), false);
  svc.stop();
  assert.deepEqual(calls, [60000, 'unref', 'cleared']);
  assert.ok(service);
});

test('publicConfig hides the daily report key', () => {
  assert.equal(isPublicConfigRow({ key: DAILY_REPORT_KEY, group: 'contact' }), false); // by prefix even in a public group
  assert.equal(isPublicConfigRow({ key: 'x', group: 'internal' }), false);
  assert.equal(isPublicConfigRow({ key: 'contact_phone', group: 'contact' }), true);
  assert.ok(PUBLIC_CONFIG_FILTER.key.$not.test(DAILY_REPORT_KEY));
});

test('product labels come only from own string keys of the product map; free text is aggregated as Бусад', async () => {
  const phoneLike = '99112233 Бат-Эрдэнэ УА99112233 '.repeat(8);
  const unknown = ['constructor', '__proto__', 'toString', 'hasOwnProperty', phoneLike, 'secret-free-text'];
  const loans = unknown.map(selectedProduct => ({ createdAt: iso('2026-11-30'), selectedProduct, amount: 1000, status: 'pending' }));
  loans.push({ createdAt: iso('2026-11-30'), selectedProduct: 'cons_loan', amount: 1000, status: 'pending' });
  const { service } = makeService({ loans, trusts: [] });
  const built = await service.build({ includeTrust: false });
  const names = built.report.loans.byProduct.map(row => row.name);
  assert.deepEqual([...names].sort(), ['Бусад', 'Хэрэглээний зээл'].sort());
  assert.equal(built.report.loans.byProduct.find(row => row.name === 'Бусад').count, unknown.length);
  const haystack = built.html + built.text;
  for (const raw of ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'secret-free-text', '99112233', 'Бат-Эрдэнэ']) assert.ok(!haystack.includes(raw), raw);
  // A map with non-string / inherited entries never leaks either.
  const report = buildReport({ now: NOW, includeTrust: false, productNames: { a: 'Нэр', b: 5 }, loanRows: [{ createdAt: iso('2026-11-30'), selectedProduct: 'b' }, { createdAt: iso('2026-11-30'), selectedProduct: 'a' }] });
  assert.deepEqual(report.loans.byProduct.map(row => row.name).sort(), ['Бусад', 'Нэр']);
});

const failingMailer = sent => ({ enabled: true, async send(message) { sent.push(message.to); return { result: 'failed', code: 'ECONN' }; } });

test('a day where every recipient failed is retried after the gap, at most MAX_ATTEMPTS times', async () => {
  let clock = NOW.getTime();
  const sent = [];
  const mailer = failingMailer(sent);
  const { service, store } = makeService({ mailer, now: () => new Date(clock) });
  assert.equal((await service.tick()).sent, 0);
  assert.equal(store.docs.get(DAILY_REPORT_KEY).value.lastResult.ok, false);
  assert.equal((await service.tick()).reason, 'retry_wait');
  clock += RETRY_GAP_MS - 1000;
  assert.equal((await service.tick()).reason, 'retry_wait');
  clock += 2000;
  assert.equal((await service.tick()).status, 'sent'); // attempt 2
  clock += RETRY_GAP_MS + 1000;
  assert.equal((await service.tick()).status, 'sent'); // attempt 3 (final)
  assert.equal(sent.length, MAX_ATTEMPTS);
  clock += STALE_CLAIM_MS + RETRY_GAP_MS;
  assert.notEqual((await service.tick()).status, 'sent');
  assert.equal(sent.length, MAX_ATTEMPTS);
  // The next UB day starts fresh.
  clock = new Date('2026-12-02T01:00:00Z').getTime();
  assert.equal((await service.tick()).status, 'sent');
  assert.equal(sent.length, MAX_ATTEMPTS + 1);
});

test('a partial success counts as delivered and is not retried', async () => {
  let clock = NOW.getTime();
  const sent = [];
  const mailer = { enabled: true, async send(message) { sent.push(message.to); return { result: message.to === 'bad@scm.mn' ? 'failed' : 'sent' }; } };
  const { service, store } = makeService({ mailer, settings: { ...SETTINGS, recipients: ['bad@scm.mn', 'ok@scm.mn'] }, now: () => new Date(clock) });
  assert.equal((await service.tick()).sent, 1);
  clock += STALE_CLAIM_MS * 3;
  assert.equal((await service.tick()).reason, 'already_sent');
  assert.equal(sent.length, 2);
  assert.equal(store.docs.get(DAILY_REPORT_KEY).value.completedDay, '2026-12-01');
});

test('a stale claim from a dead process is re-claimed (atomically), a fresh or completed one is not', async () => {
  const claimedAgo = minutes => ({ ...SETTINGS, lastSentDay: '2026-12-01', claimedMs: NOW.getTime() - minutes * 60000, attemptDay: '2026-12-01', attempts: 1 });
  const fresh = makeService({ settings: claimedAgo(5) });
  assert.equal((await fresh.service.tick()).reason, 'already_sent');
  assert.equal(fresh.sent.length, 0);
  const done = makeService({ settings: { ...claimedAgo(60), completedDay: '2026-12-01' } });
  assert.equal((await done.service.tick()).reason, 'already_sent');
  const exhausted = makeService({ settings: { ...claimedAgo(60), attempts: MAX_ATTEMPTS } });
  assert.equal((await exhausted.service.tick()).reason, 'max_attempts');
  const store = fakeSiteConfig(claimedAgo(20));
  const sent = [];
  const a = makeService({ store, sent }).service;
  const b = makeService({ store, sent }).service;
  const results = await Promise.all([a.tick(), b.tick()]);
  assert.equal(results.filter(r => r.status === 'sent').length, 1);
  assert.equal(sent.length, 1);
  const value = store.docs.get(DAILY_REPORT_KEY).value;
  assert.equal(value.completedDay, '2026-12-01');
  assert.equal(value.attempts, 2);
});

test('reserved config keys (internal_, news_, _) are flagged so generic CMS write routes reject them', async () => {
  const { isReservedConfigKey } = await import('./publicConfig.js');
  for (const key of [DAILY_REPORT_KEY, 'internal_x', 'news_settings', '_team_reset_v2']) assert.equal(isReservedConfigKey(key), true, key);
  for (const key of ['contact_phone', 'hero_slider_interval', 'financial_date']) assert.equal(isReservedConfigKey(key), false, key);
  // The CMS write handlers in server.js are not unit-testable (monolith); they call this helper before any write.
});
