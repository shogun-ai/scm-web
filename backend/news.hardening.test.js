// Review follow-ups for "Солонго News": ReDoS, public config exposure, Facebook robustness, AI budget, retries, pagination, Mongo store, IPv6.
import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { createNewsAi, foreignContacts, inventedNumbers } from './news/ai.js';
import { cleanText, extractArticle, extractLinks, httpsUrlOrEmpty, oneLine } from './news/content.js';
import { createFacebookPoster } from './news/facebook.js';
import { createMemoryStore } from './news/memoryStore.js';
import { assertSafeUrl, isPrivateIp } from './news/safeFetch.js';
import { createNewsService, STALE_POSTING_MS } from './news/service.js';
import { validateSettings, defaultSettings } from './news/settings.js';
import { DuplicateError, MAX_RETRIES, createMongoStore, defineNewsItemModel } from './news/store.js';
import { createPublicConfigHandlers, isPublicConfigRow } from './publicConfig.js';

const quiet = { info() {}, error() {}, warn() {} };
const ADMIN = { _id: 'u1', name: 'Админ', role: 'admin' };
const P1 = 'Монголбанк өнөөдөр бодлогын хүүг хэвээр барихаар шийдвэрлэлээ. Инфляцын түвшин зорилтот хязгаарт ойртож байгааг Мөнгөний бодлогын хороо тэмдэглэсэн байна.';
const P2 = 'Банкны салбарын зээлийн өсөлт өмнөх улирлаас нэмэгдсэн бөгөөд хөрөнгийн зах зээлд үнэт цаасны арилжаа идэвхжсэн талаар хороо дурдсан.';
const SUMMARY = 'Төв банк бодлогын хүүгээ өөрчлөхгүй байхаар шийдсэн тухай мэдээлэв. Хорооны үзэж буйгаар үнийн өсөлт зорилтот түвшинд ойртсоор байна. Мөн зээлийн салбарын идэхжил сүүлийн улиралд нэмэгдсэн гэж дурджээ.';
const article = (title, paragraphs) => `<html><head><meta property="og:title" content="${title}"></head><body><article>${paragraphs.map(p => `<p>${p}</p>`).join('')}</article></body></html>`;

function fakeSiteConfig({ failReads = false } = {}) {
  const docs = new Map();
  return {
    docs, failReads,
    findOne(query) { return { lean: async () => { if (this.failReads) throw new Error('db down'); return docs.has(query.key) ? { ...docs.get(query.key) } : null; } }; },
    async findOneAndUpdate(query, update) { docs.set(query.key, { ...(docs.get(query.key) || { key: query.key }), ...update.$set }); return docs.get(query.key); },
    async updateOne(query, update, options) {
      const current = docs.get(query.key);
      if (!current) { if (!options?.upsert) return { modifiedCount: 0 }; docs.set(query.key, { key: query.key, ...(update.$setOnInsert || {}), ...(update.$set || {}) }); return { modifiedCount: 0 }; }
      if (query.value?.$lt !== undefined && !(current.value < query.value.$lt)) return { modifiedCount: 0 };
      docs.set(query.key, { ...current, ...(update.$set || {}) });
      return { modifiedCount: 1 };
    },
  };
}

async function build({ pages = {}, sources, settings = {}, env = {}, reply, poster, siteConfig = fakeSiteConfig(), clock = { t: new Date('2026-11-30T05:00:00Z').getTime() } } = {}) {
  const store = createMemoryStore({ now: () => new Date(clock.t) });
  let calls = 0;
  const openai = { responses: { create: async () => { calls += 1; const out = typeof reply === 'function' ? reply(calls) : reply; if (out instanceof Error) throw out; return { output_text: JSON.stringify(out) }; } } };
  const fbCalls = [];
  const service = createNewsService({
    store, SiteConfig: siteConfig, ai: createNewsAi({ openai: reply === null ? null : openai, model: 'm' }), env, logger: quiet, fetchDelayMs: 0, now: () => new Date(clock.t), publicBaseUrl: 'https://www.scm.mn',
    fetchText: async url => { if (!(url in pages)) throw new Error('HTTP 404'); return { url, text: pages[url], truncated: false }; },
    fbPoster: poster || (async payload => { fbCalls.push(payload); return { id: '1_2', url: 'https://www.facebook.com/1_2' }; }),
  });
  await service.saveSettings({
    fetchEnabled: true, fbAutoPost: false, topics: ['зээл', 'бодлогын хүү'],
    sources: sources || [{ id: 'ex', name: 'Жишээ', url: 'https://news.example.mn/list', linkSelector: '', enabled: true }],
    education: { enabled: false, perWeek: 2, topics: ['Санхүүгийн сэдэв нэг гэж юу вэ'] }, ...settings,
  });
  return { service, store, siteConfig, fbCalls, clock, get aiCalls() { return calls; } };
}
const seed = (h, extra = {}) => h.store.insert({ type: 'news', status: 'pending', title: 'Бодлогын хүү хэвээр', summary: SUMMARY, category: 'Зээл', sourceName: 'Жишээ', sourceUrl: `https://news.example.mn/a/${Math.random()}`, ...extra });
const GOOD = { title: 'Төв банк бодлогын хүүгээ хэвээр барилаа', summary: SUMMARY, category: 'Мөнгөний бодлого' };

// ---------- 1. ReDoS ----------
test('H1 regression: pathological inputs are cleaned in linear time', () => {
  const inputs = ['<'.repeat(1_500_000), ' '.repeat(1_500_000), `a${' '.repeat(1_500_000)}`, '<a'.repeat(750_000), '\n \n '.repeat(400_000), `${'<'.repeat(100_000)}>`, '1 '.repeat(700_000)];
  for (const input of inputs) {
    const started = performance.now();
    cleanText(input, 12000); oneLine(input, 200); inventedNumbers(input, input); foreignContacts(input, input);
    assert.ok(performance.now() - started < 200, `slow input ${input.slice(0, 6)}...`);
  }
  assert.equal(cleanText('a <b>bold</b> <script>x</script> c'), 'a bold x c');
  const started = performance.now();
  const html = `<html><head><meta property="og:title" content="${'<'.repeat(1_000_000)}"></head><body><p>${'&lt;'.repeat(100_000)}</p></body></html>`;
  extractArticle(html, 'https://a.mn/x');
  extractLinks(`<a href="/x">${'<'.repeat(200_000)}</a>`, 'https://a.mn/');
  assert.ok(performance.now() - started < 1500, 'article extraction stays fast');
});

// ---------- 2. public config ----------
test('M1: public /api/config and /api/config/flat never return internal or news_* rows (real handlers)', async () => {
  const rows = [
    { key: 'hero_title', value: 'Сайн', label: 'Гарчиг', group: 'hero' },
    { key: 'news_settings', value: { fbAutoPost: true, sources: [{ url: 'https://x' }] }, label: 'x', group: 'internal' },
    { key: 'news_fetch_last_run', value: 1, label: 'x', group: 'internal' },
    { key: 'news_future_thing', value: 1, label: 'x', group: 'contact' },
    { key: 'loan_rejection_reasons', value: [], label: 'x', group: 'internal' },
    { key: '_team_reset_v2', value: 'done', label: 'x', group: 'internal' },
    { key: 'contact_phone', value: '7700', label: 'Утас', group: 'contact' },
  ];
  const seenFilters = [];
  const SiteConfig = { find: async filter => { seenFilters.push(filter); return rows; } }; // returns EVERYTHING: the handler must filter itself too
  const run = async handler => { let out; await handler({}, { json: data => { out = data; }, status() { return { json: data => { out = data; } }; } }); return out; };
  const handlers = createPublicConfigHandlers({ SiteConfig, extendFlat: flat => { flat.extra = true; } });
  const grouped = await run(handlers.grouped);
  const flat = await run(handlers.flat);
  assert.deepEqual(Object.keys(grouped).sort(), ['contact', 'hero']);
  assert.deepEqual(Object.keys(grouped.contact), ['contact_phone']);
  assert.deepEqual(Object.keys(flat).sort(), ['contact_phone', 'extra', 'hero_title']);
  for (const body of [grouped, flat]) assert.ok(!/news_|fbAutoPost|internal|_team_reset/.test(JSON.stringify(body)));
  assert.deepEqual(seenFilters[0].group, { $ne: 'internal' }, 'database-side filter is applied as well');
  assert.equal(isPublicConfigRow({ key: 'news_x', group: 'x' }), false);
  assert.equal(isPublicConfigRow({ key: 'hero', group: 'hero' }), true);
  const broken = await run(createPublicConfigHandlers({ SiteConfig: { find: async () => { throw new Error('secret db detail'); } } }).flat);
  assert.ok(!JSON.stringify(broken).includes('secret db detail'), 'errors are generic');
});

// ---------- 3. Facebook robustness ----------
const fbHarness = async poster => {
  const h = await build({ env: { NEWS_FB_AUTOPOST: 'true' }, settings: { fbAutoPost: true }, poster });
  return h;
};

test('FB: a persist failure after a successful Graph post keeps the id and is never shown as failed', async () => {
  const h = await fbHarness(async () => ({ id: '77_88', url: 'https://www.facebook.com/77_88' }));
  const item = await seed(h);
  await h.service.transition(item.id, 'published', ADMIN);
  const realUpdate = h.store.update.bind(h.store);
  let failPosted = true;
  h.store.update = async (id, patch, options) => { if (patch['fb.status'] === 'posted' && failPosted) throw new Error('db blip'); return realUpdate(id, patch, options); };
  const result = await h.service.postToFacebook(item.id);
  assert.deepEqual([result.posted, result.reason], [true, 'unsaved']);
  const saved = await h.store.get(item.id);
  assert.equal(saved.fb.status, 'unknown');
  assert.equal(saved.fb.postId, '77_88');
  await assert.rejects(h.service.retryFacebook(item.id), error => error.code === 'NEEDS_CHECK', 'no blind retry');
  failPosted = false;
});

test('FB: a timeout (no HTTP answer) becomes "unknown", an API error stays "failed"; poster marks ambiguity', async () => {
  const timeout = Object.assign(new Error('timeout of 15000ms exceeded'), { ambiguous: true });
  const h = await fbHarness(async () => { throw timeout; });
  const item = await seed(h);
  const { item: published, facebook } = await h.service.publish(item.id, ADMIN);
  assert.deepEqual([facebook.reason, published.fb.status], ['unknown', 'unknown']);
  assert.match(published.fb.error, /шалгана уу/);
  await assert.rejects(h.service.retryFacebook(item.id), error => error.code === 'NEEDS_CHECK');
  // The admin looked at the Page and confirms it was NOT posted -> normal retry is unlocked.
  const failed = (await h.service.resolveFacebook(item.id, 'failed')).item;
  assert.equal(failed.fb.status, 'failed');
  assert.match(failed.fb.error, /давхар пост/);
  const api = await fbHarness(async () => { throw new Error('#200 Permissions'); });
  assert.equal((await api.service.publish((await seed(api)).id, ADMIN)).item.fb.status, 'failed');

  const calls = [];
  const axios = { post: async (...args) => { calls.push(args); const error = new Error('timeout'); error.code = 'ECONNABORTED'; throw error; } };
  await assert.rejects(createFacebookPoster({ axios, env: { FB_PAGE_ACCESS_TOKEN: 'T' } })({ message: 'a', link: 'https://x' }), error => error.ambiguous === true);
  const withResponse = { post: async () => { const error = new Error('x'); error.response = { data: { error: { code: 100, message: 'bad' } } }; throw error; } };
  await assert.rejects(createFacebookPoster({ axios: withResponse, env: { FB_PAGE_ACCESS_TOKEN: 'T' } })({ message: 'a', link: 'https://x' }), error => error.ambiguous === false);
});

test('FB: stale "posting" (>10 min) is recoverable by an admin, fresh one is not; resolve validates action', async () => {
  const h = await fbHarness();
  const item = await seed(h);
  await h.service.transition(item.id, 'published', ADMIN);
  await h.store.claimFacebook(item.id);
  await assert.rejects(h.service.retryFacebook(item.id), error => error.code === 'IN_PROGRESS');
  await assert.rejects(h.service.resolveFacebook(item.id, 'posted'), error => error.code === 'NOT_AMBIGUOUS');
  h.clock.t += STALE_POSTING_MS + 60_000;
  await assert.rejects(h.service.retryFacebook(item.id), error => error.code === 'NEEDS_CHECK');
  await assert.rejects(h.service.resolveFacebook(item.id, 'bogus'), error => error.status === 400);
  const resolved = (await h.service.resolveFacebook(item.id, 'posted')).item;
  assert.equal(resolved.fb.status, 'posted');
  await assert.rejects(h.service.resolveFacebook(item.id, 'posted'), error => error.code === 'NOT_AMBIGUOUS');
});

// ---------- 4. AI budget ----------
test('AI budget is shared round-robin: every source gets articles even when one source is first and large', async () => {
  const pages = {}; const sources = [];
  for (const name of ['a', 'b', 'c']) {
    const base = `https://${name}.example.mn`;
    sources.push({ id: name, name: `Эх ${name}`, url: `${base}/list`, linkSelector: '', enabled: true });
    pages[`${base}/list`] = `<html><body>${Array.from({ length: 8 }, (_, i) => `<a href="/n/${i}">Зээлийн хүүгийн талаарх урт гарчигтай мэдээ дугаар ${i} ${name}</a>`).join('')}</body></html>`;
    for (let i = 0; i < 8; i += 1) pages[`${base}/n/${i}`] = article(`Зээлийн хүүгийн мэдээ ${name} ${i}`, [P1, P2]);
  }
  const h = await build({ pages, sources, reply: GOOD });
  const result = await h.service.runFetch({ manual: true });
  assert.equal(h.aiCalls, 12, 'run budget is respected');
  assert.deepEqual(result.sources.map(source => source.created), [4, 4, 4]);
});

// ---------- 5. numbers + retry tombstones ----------
test('numbers are extracted one by one: "2023, 2024" is not 20232024', () => {
  assert.deepEqual(inventedNumbers('2023 ба 2024', 'тоо 20232024'), ['2023', '2024']);
  assert.deepEqual(inventedNumbers('2023, 2024', 'Он: 2023, 2024'), []);
  assert.deepEqual(inventedNumbers('1,048,821 төгрөг', '1,048,821 төгрөг'), []);
  assert.deepEqual(inventedNumbers('12.5 хувь', '12,5 хувь'), []);
});

test('AI text with URLs, e-mails or phone numbers absent from the source is flagged', () => {
  assert.equal(foreignContacts('Дэлгэрэнгүйг https://evil.example/x дээр харна уу', 'Мэдээ').length, 1);
  assert.equal(foreignContacts('Холбогдох: info@evil.example', 'Мэдээ').length, 1);
  assert.equal(foreignContacts('Утас 99112233 руу залгана уу', 'Мэдээ').length, 1);
  assert.equal(foreignContacts('Утас 99112233', 'Лавлах утас 99112233').length, 0);
  assert.equal(foreignContacts('2020-2024 онд', 'Он 2020 болон 2024').length, 0);
  assert.equal(foreignContacts('Дэлгэрэнгүй https://a.mn/x', 'эх сурвалж https://a.mn/x').length, 0);
});

test('validation/transient failures are retried up to MAX_RETRIES with growing delay, then stay ignored; off_topic is permanent', async () => {
  const pages = {
    'https://news.example.mn/list': '<html><body><a href="/a/1">Бодлогын хүүг хэвээр барилаа гэж Монголбанк мэдэгдэв</a><a href="/a/2">Цаг агаарын мэдээ маргааш бороо орно гэж таамаглаж байна</a></body></html>',
    'https://news.example.mn/a/1': article('Бодлогын хүү хэвээр', [P1, P2]),
    'https://news.example.mn/a/2': article('Цаг агаар', ['Маргааш өдөртөө ихэнх нутгаар бороо орж, салхи баруунаас зүүн тийш үлээнэ гэж цаг уурын мэргэжилтнүүд мэдээлж байна.', 'Шөнийн хүйтэн буурч, замын хөдөлгөөнд ямар нэгэн саад учрахгүй гэж дүгнэж байна гэдгийг онцолсон.']),
  };
  let mode = 'bad';
  const h = await build({ pages, reply: () => (mode === 'bad' ? { title: 'Т', summary: 'Богино.', category: 'Зээл' } : GOOD) });
  const rowOf = url => [...h.store.rows.values()].find(row => row.sourceUrl === url);
  await h.service.runFetch({ manual: true });
  assert.equal(h.aiCalls, 1);
  assert.deepEqual([rowOf('https://news.example.mn/a/1').attempts, rowOf('https://news.example.mn/a/2').note], [1, 'off_topic']);
  assert.equal(rowOf('https://news.example.mn/a/2').retryAt, undefined, 'off_topic has no retry');
  await h.service.runFetch({ manual: true });
  assert.equal(h.aiCalls, 1, 'not retried before the delay');
  h.clock.t += 13 * 3600 * 1000;
  await h.service.runFetch({ manual: true });
  assert.equal(h.aiCalls, 2);
  assert.equal(rowOf('https://news.example.mn/a/1').attempts, 2);
  h.clock.t += 25 * 3600 * 1000;
  await h.service.runFetch({ manual: true });
  assert.equal(h.aiCalls, 3);
  assert.equal(rowOf('https://news.example.mn/a/1').attempts, MAX_RETRIES);
  assert.equal(rowOf('https://news.example.mn/a/1').retryAt, undefined);
  h.clock.t += 30 * 24 * 3600 * 1000;
  await h.service.runFetch({ manual: true });
  assert.equal(h.aiCalls, 3, 'after MAX_RETRIES the URL is permanently ignored');
  assert.equal(rowOf('https://news.example.mn/a/2').status, 'ignored');

  // A retry that finally succeeds revives the same row as a normal pending item.
  mode = 'good';
  const ok = await build({ pages, reply: () => (mode === 'bad' ? { title: 'Т', summary: 'Богино.', category: 'Зээл' } : GOOD) });
  mode = 'bad';
  await ok.service.runFetch({ manual: true });
  mode = 'good'; ok.clock.t += 13 * 3600 * 1000;
  const second = await ok.service.runFetch({ manual: true });
  assert.equal(second.created, 1);
  const revived = [...ok.store.rows.values()].find(row => row.sourceUrl === 'https://news.example.mn/a/1');
  assert.deepEqual([revived.status, revived.retryAt, revived.note], ['pending', undefined, undefined]);
  assert.equal([...ok.store.rows.values()].filter(row => row.sourceUrl === 'https://news.example.mn/a/1').length, 1);
});

// ---------- 6. pagination ----------
test('adminList paginates with hasMore', async () => {
  const h = await build({});
  for (let i = 0; i < 5; i += 1) await seed(h);
  const first = await h.service.adminList({ status: 'pending', page: 1, limit: 2 });
  const last = await h.service.adminList({ status: 'pending', page: 3, limit: 2 });
  assert.deepEqual([first.items.length, first.hasMore, first.page], [2, true, 1]);
  assert.deepEqual([last.items.length, last.hasMore], [1, false]);
  assert.equal(first.counts.pending, 5);
  assert.equal((await h.service.adminList({ status: 'pending', page: 2, limit: 100 })).items.length, 0);
});

// ---------- 9. lows ----------
test('publish retries with a new slug when the unique slug index collides; store list for public excludes body', async () => {
  const h = await build({});
  const item = await seed(h);
  const real = h.store.update.bind(h.store);
  let thrown = 0; const slugs = [];
  h.store.update = async (id, patch, options) => { if (patch.slug) { slugs.push(patch.slug); if (thrown < 2) { thrown += 1; throw new DuplicateError(); } } return real(id, patch, options); };
  const published = await h.service.transition(item.id, 'published', ADMIN);
  assert.equal(thrown, 2);
  assert.equal(new Set(slugs).size, 3);
  assert.equal(published.slug, slugs[2]);
  const edu = await h.store.insert({ type: 'education', status: 'published', title: 'Т', summary: 'С', body: 'Бүтэн текст', slug: 'edu-1', publishedAt: new Date() });
  assert.ok(edu);
  assert.equal('body' in (await h.store.publicList({}))[0], false);
  assert.equal((await h.store.publicBySlug('edu-1')).body, 'Бүтэн текст');
});

test('education: parallel/duplicate requests are rejected; a failed scheduled run gives its daily slot back', async () => {
  let release; const gate = new Promise(resolve => { release = resolve; });
  const topic = 'Төсвөө хэрхэн төлөвлөх вэ';
  const body = Array.from({ length: 12 }, (_, i) => `Хэсэг ${i}. Санхүүгийн мэдлэгээ тогтмол дээшлүүлэх нь төсвөө төлөвлөхөд тус дөхөм болдог тул орлого зарлагаа бичиж тэмдэглэх хэрэгтэй. Ингэснээр шийдвэр гаргахдаа тайван байх боломж бүрдэнэ.`).join('\n\n');
  const edu = { title: 'Төсөв', summary: 'Товч.', body };
  const h = await build({ reply: calls => (calls === 1 ? gate.then(() => edu) : edu) });
  // reply may be a promise only through build's sync path, so drive the guard through two overlapping calls instead
  const slow = createNewsService({
    store: h.store, SiteConfig: h.siteConfig, logger: quiet, env: {}, fetchText: async () => { throw new Error('x'); },
    ai: { available: () => true, writeEducation: async () => { await gate; return { ...edu, model: 'm' }; } },
  });
  const first = slow.generateEducation({ topic });
  await assert.rejects(slow.generateEducation({ topic: 'Өөр сэдэв гэж юу вэ' }), error => error.code === 'IN_PROGRESS');
  release();
  assert.equal((await first).status, 'pending');
  await assert.rejects(slow.generateEducation({ topic }), error => error.code === 'DUPLICATE');

  let failing = true;
  const sched = createNewsService({
    store: createMemoryStore(), SiteConfig: fakeSiteConfig(), logger: quiet, env: {}, fetchText: async () => { throw new Error('x'); },
    ai: { available: () => true, writeEducation: async () => { if (failing) throw new Error('down'); return { ...edu, model: 'm' }; } },
  });
  await sched.saveSettings({ ...defaultSettings(), education: { enabled: true, perWeek: 3, topics: ['Санхүүгийн сэдэв нэг гэж юу вэ'] } });
  await assert.rejects(sched.runEducationSchedule(), /down/);
  failing = false;
  assert.equal((await sched.runEducationSchedule()).status, 'done', 'claim was released, so the next tick can retry immediately');
});

test('settings read failure is fail-closed for the scheduler and posting; admin reads surface the error', async () => {
  const siteConfig = fakeSiteConfig();
  const h = await build({ siteConfig, env: { NEWS_FB_AUTOPOST: 'true' }, settings: { fbAutoPost: true } });
  siteConfig.failReads = true;
  assert.equal((await h.service.runFetch()).reason, 'disabled');
  assert.equal((await h.service.runEducationSchedule()).reason, 'disabled');
  const caps = await h.service.capabilities();
  assert.deepEqual([caps.fbAutoPost, caps.fbWillPost], [false, false]);
  const item = await seed(h);
  const { facebook } = await h.service.publish(item.id, ADMIN);
  assert.equal(facebook.posted, false);
  assert.equal(h.fbCalls.length, 0);
  await assert.rejects(h.service.getSettings({ failClosed: false }), /db down/);
});

test('manual fetch is flagged as running before the first await (UI polling relies on it)', async () => {
  const h = await build({ pages: { 'https://news.example.mn/list': '<html></html>' }, reply: GOOD });
  const run = h.service.runFetch({ manual: true });
  assert.equal(h.service.isFetching(), true);
  await run;
  assert.equal(h.service.isFetching(), false);
  assert.ok(h.service.lastFetch());
});

test('images: https only', () => {
  assert.equal(httpsUrlOrEmpty('https://a.mn/i.jpg'), 'https://a.mn/i.jpg');
  for (const bad of ['http://a.mn/i.jpg', 'javascript:alert(1)', '//a.mn/i.jpg', 'https://u:p@a.mn/i.jpg', '']) assert.equal(httpsUrlOrEmpty(bad), '', bad);
  const parsed = extractArticle('<meta property="og:image" content="http://a.mn/i.jpg"><p>x</p>', 'https://a.mn/');
  assert.equal(parsed.imageUrl, '');
});

// ---------- 10. IPv6 + source URL validation ----------
test('IPv6: only global unicast is allowed; special-purpose and embedded-IPv4 forms are blocked', () => {
  for (const ip of ['::7f00:1', '::127.0.0.1', '2002:7f00:1::', '2002:a00:1::', '2001:0:4136:e378:8000:63bf:3fff:fdd2', '100::1', '64:ff9b::7f00:1', 'fec0::1', 'fc00::1', 'fe80::1', 'ff02::1', '::', '::1',
    '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:a00:1', '2001:db8::1', '3fff::1', '::ffff:0:7f00:1', '5f00::1', '0:0:0:0:0:0:7f00:1']) assert.equal(isPrivateIp(ip), true, ip);
  for (const ip of ['2606:4700:4700::1111', '2001:4860:4860::8888', '2a00:1450:4001:81b::200e', '::ffff:8.8.8.8']) assert.equal(isPrivateIp(ip), false, ip);
});

test('source URLs are SSRF-checked when settings are saved', () => {
  const withUrl = url => ({ ...defaultSettings(), sources: [{ id: 'x', name: 'X', url, linkSelector: '', enabled: true }] });
  for (const url of ['http://127.0.0.1/news', 'http://localhost/news', 'http://169.254.169.254/latest', 'https://example.mn:8443/news', 'http://[::1]/', 'http://10.0.0.5/', 'https://user:pw@example.mn/']) {
    assert.match(validateSettings(withUrl(url)).error || '', /Эх сурвалж #1/, url);
  }
  assert.equal(validateSettings(withUrl('https://news.example.mn/list')).error, undefined);
  assert.doesNotThrow(() => assertSafeUrl('https://news.example.mn/list'));
});

// ---------- 8. Mongo store (no database: recorded calls + real Mongoose casting/validation) ----------
const NewsItem = defineNewsItemModel(mongoose);
function recordingModel(results = {}) {
  const calls = [];
  const chain = (name, args, value) => { const entry = { name, args }; calls.push(entry); const q = { select(x) { entry.select = x; return q; }, sort(x) { entry.sort = x; return q; }, skip(x) { entry.skip = x; return q; }, limit(x) { entry.limit = x; return q; }, lean: async () => value }; return q; };
  return {
    calls,
    find: (...a) => chain('find', a, results.find ?? []), findOne: (...a) => chain('findOne', a, results.findOne ?? null), findById: (...a) => chain('findById', a, results.findById ?? null),
    findOneAndUpdate: (...a) => chain('findOneAndUpdate', a, results.findOneAndUpdate ?? null), exists: async (...a) => { calls.push({ name: 'exists', args: a }); return null; },
    deleteOne: async (...a) => { calls.push({ name: 'deleteOne', args: a }); return { deletedCount: 1 }; }, aggregate: async (...a) => { calls.push({ name: 'aggregate', args: a }); return [{ _id: 'pending', count: 2 }]; },
    create: async doc => { calls.push({ name: 'create', args: [doc] }); return { toObject: () => ({ _id: '507f1f77bcf86cd799439011', ...doc }) }; },
  };
}
const castFilter = filter => NewsItem.find(filter).cast(NewsItem);
const castUpdate = (filter, update, options) => { const query = NewsItem.findOneAndUpdate(filter, update, options); return query._castUpdate(query.getUpdate()); };
const ID = '507f1f77bcf86cd799439011';

test('Mongo store: update builds a castable $set/$unset with the optional status and Facebook guards', async () => {
  const model = recordingModel({ findOneAndUpdate: { _id: ID, status: 'published' } });
  const store = createMongoStore(model);
  await store.update(ID, { status: 'published', 'fb.status': 'posted', 'fb.attempts': 2, publishedAt: new Date() }, { ifStatus: 'pending', ifFb: ['unknown', 'posting'], unset: ['fb.error', 'retryAt'] });
  const [filter, update, options] = model.calls[0].args;
  assert.equal(filter._id, ID);
  assert.deepEqual(filter.status, 'pending');
  assert.deepEqual(filter['fb.status'], { $in: ['unknown', 'posting'] });
  assert.deepEqual(update.$unset, { 'fb.error': 1, retryAt: 1 });
  assert.deepEqual([options.new, options.runValidators], [true, true]);
  const casted = castUpdate(filter, update, options);
  assert.equal(casted.$set['fb.status'], 'posted');
  assert.equal(casted.$set['fb.attempts'], 2);
  assert.ok(casted.$set.publishedAt instanceof Date);
  assert.deepEqual(Object.keys(casted.$unset).sort(), ['fb.error', 'retryAt']);
  assert.equal(castFilter(filter)._id.toString(), ID);
  assert.throws(() => castUpdate({ _id: ID }, { $set: { 'fb.attempts': 'many' } }, {}), /Cast|cast/);
  assert.throws(() => castUpdate({ _id: ID }, { $set: { publishedAt: 'not-a-date' } }, {}), /Cast|cast/);
});

test('Mongo store: claimFacebook only matches published items that are not posting/posted/unknown (atomic claim)', async () => {
  const model = recordingModel({ findOneAndUpdate: null });
  const store = createMongoStore(model);
  assert.equal(await store.claimFacebook(ID), null);
  const [filter, update, options] = model.calls[0].args;
  assert.equal(filter.status, 'published');
  assert.deepEqual(filter.$or, [{ 'fb.status': { $in: ['none', 'failed', 'skipped'] } }, { 'fb.status': { $exists: false } }]);
  assert.equal(update.$set['fb.status'], 'posting');
  assert.deepEqual(update.$inc, { 'fb.attempts': 1 });
  assert.equal(options.new, true);
  const casted = castUpdate(filter, update, options);
  assert.equal(casted.$set['fb.status'], 'posting');
  assert.ok(castFilter(filter).$or);
});

test('Mongo store: existingUrls leaves due retry tombstones unblocked; list/public queries are bounded and projected', async () => {
  const model = recordingModel({ find: [{ sourceUrl: 'https://a.mn/1' }] });
  const store = createMongoStore(model);
  const now = new Date('2026-11-30T00:00:00Z');
  assert.deepEqual([...await store.existingUrls(['https://a.mn/1', 'https://a.mn/2'], now)], ['https://a.mn/1']);
  assert.equal((await store.existingUrls([])).size, 0);
  const [filter] = model.calls[0].args;
  assert.deepEqual(filter.sourceUrl, { $in: ['https://a.mn/1', 'https://a.mn/2'] });
  assert.deepEqual(filter.$nor, [{ status: 'ignored', retryAt: { $lte: now }, attempts: { $lt: MAX_RETRIES } }]);
  const cast = castFilter(filter);
  assert.ok(cast.$nor[0].retryAt.$lte instanceof Date);

  await store.list({ status: 'pending', type: 'news', limit: 31, skip: 30 });
  const list = model.calls.find(call => call.sort);
  assert.deepEqual([list.limit, list.skip, list.sort], [31, 30, { createdAt: -1 }]);
  await store.list({ limit: 5 });
  assert.deepEqual(model.calls.at(-1).args[0].status, { $ne: 'ignored' }, 'tombstones never listed');
  await store.publicList({ limit: 10, type: 'news' });
  const publicCall = model.calls.at(-1);
  assert.equal(publicCall.args[0].status, 'published');
  for (const hidden of ['-body', '-fb', '-note', '-aiModel', '-matchedTopics', '-publishedBy', '-topic']) assert.ok(publicCall.select.includes(hidden), hidden);
  await store.publicBySlug('x-1');
  const detail = model.calls.at(-1);
  assert.ok(!detail.select.includes('-body') && detail.select.includes('-fb'));
  assert.equal(store.isValidId(ID), true);
  assert.equal(store.isValidId('507f1f77bcf86cd79943901'), false);
  assert.equal(store.isValidId({ $ne: 1 }), false);
});

test('Mongo model: schema validation, enums and partial unique indexes', async () => {
  assert.equal(new NewsItem({ type: 'news', status: 'pending', title: 'T' }).validateSync(), undefined);
  assert.equal(new NewsItem({ fb: { status: 'unknown' } }).validateSync(), undefined);
  for (const bad of [{ status: 'live' }, { type: 'video' }, { fb: { status: 'bogus' } }, { title: 'x'.repeat(301) }, { summary: 'x'.repeat(2001) }, { sourceUrl: 'x'.repeat(501) }, { category: 'x'.repeat(61) }]) {
    assert.ok(new NewsItem(bad).validateSync(), JSON.stringify(bad).slice(0, 40));
  }
  assert.equal(new NewsItem({ title: 'T' }).fb.status, 'none');
  const indexes = NewsItem.schema.indexes();
  const partial = (key) => indexes.find(([fields, options]) => fields[key] === 1 && options.unique);
  assert.deepEqual(partial('sourceUrl')[1].partialFilterExpression, { sourceUrl: { $type: 'string' } });
  assert.deepEqual(partial('slug')[1].partialFilterExpression, { slug: { $type: 'string' } });
  assert.ok(indexes.some(([fields]) => fields.status === 1 && fields.publishedAt === -1));
  assert.equal(NewsItem.collection.collectionName, 'news_items');
  // inserting documents WITHOUT sourceUrl/slug stays legal because the unique indexes are partial on string values
  const doc = new NewsItem({ type: 'education', title: 'T' }).toObject();
  assert.equal('sourceUrl' in doc, false);
  assert.equal('slug' in doc, false);
});

test('Mongo store: insert maps duplicate-key errors to DuplicateError', async () => {
  const model = recordingModel();
  model.create = async () => { throw Object.assign(new Error('E11000'), { code: 11000 }); };
  await assert.rejects(createMongoStore(model).insert({ sourceUrl: 'https://a.mn/1' }), DuplicateError);
  const failing = recordingModel();
  failing.create = async () => { throw new Error('other'); };
  await assert.rejects(createMongoStore(failing).insert({}), /other/);
});
