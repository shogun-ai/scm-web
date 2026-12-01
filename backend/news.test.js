import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { EDUCATION_DISCLAIMER, NewsAiError, copiesSource, createNewsAi, inventedNumbers, wordCount } from './news/ai.js';
import { extractArticle, extractLinks, isCandidate, matchTopics, normalizeUrl, slugify } from './news/content.js';
import { buildFacebookPost, createFacebookPoster } from './news/facebook.js';
import { createMemoryStore } from './news/memoryStore.js';
import { createNewsBodyParser, registerNewsRoutes } from './news/routes.js';
import { UnsafeUrlError, allowedHostsOf, assertSafeUrl, guardedLookup, isPrivateIp, safeFetchText } from './news/safeFetch.js';
import { createNewsService, EDUCATION_CLAIM_KEY } from './news/service.js';
import { DEFAULT_SETTINGS, DEFAULT_SOURCES, NEWS_SETTINGS_KEY, defaultSettings, normalizeStoredSettings, validateSettings } from './news/settings.js';

// ---------- fixtures ----------
const quiet = { info() {}, error() {}, warn() {} };
const LIST_URL = 'https://news.example.mn/list';
const ART1 = 'https://news.example.mn/a/1';
const ART2 = 'https://news.example.mn/a/2';
const ART3 = 'https://news.example.mn/a/3';
const article = (title, paragraphs, extra = '') => `<html><head><meta property="og:title" content="${title}"><meta property="og:image" content="/img/cover.jpg"><meta property="article:published_time" content="2026-11-20T10:00:00Z">${extra}</head><body><nav>Цэс</nav><article>${paragraphs.map(p => `<p>${p}</p>`).join('')}</article></body></html>`;
const P1 = 'Монголбанк өнөөдөр бодлогын хүүг 12 хувьд хэвээр барихаар шийдвэрлэлээ. Инфляцын түвшин зорилтот хязгаарт ойртож байгааг Мөнгөний бодлогын хороо тэмдэглэсэн байна.';
const P2 = 'Банкны салбарын зээлийн өсөлт өмнөх улирлаас 3 хувиар нэмэгдсэн бөгөөд хөрөнгийн зах зээлд үнэт цаасны арилжаа идэвхжсэн талаар хороо дурдсан.';
const PAGES = {
  [LIST_URL]: `<html><body><a href="/a/1">Бодлогын хүүг 12 хувьд хэвээр барилаа гэж Монголбанк мэдэгдэв</a><a href="/a/2">Цаг агаарын мэдээ маргааш бороо орно гэж таамаглаж байна</a><a href="/a/3">Хүүхдийн зуны амралтын хөтөлбөр эхэллээ өнөөдөр нээлттэй боллоо</a><a href="/about">Бидний тухай</a></body></html>`,
  [ART1]: article('Бодлогын хүүг 12 хувьд хэвээр барилаа', [P1, P2]),
  [ART2]: article('Цаг агаарын мэдээ', ['Маргааш өдөртөө ихэнх нутгаар бороо орж, салхи баруунаас зүүн тийш 8-13 м/с хурдтай үлээнэ. Шөнийн хүйтэн -5 хэм хүртэл буурна гэж мэдээлж байна.', 'Хэвтээ үзэгдэх орчин сайн байх бөгөөд замын хөдөлгөөнд ямар нэгэн саад учрахгүй гэж цаг уурын мэргэжилтнүүд дүгнэж байна.']),
  [ART3]: article('Хүүхдийн зуны амралт', ['Хүүхдийн зуны амралтын хөтөлбөр өнөөдөр албан ёсоор эхэллээ. Оролцогчид спорт, урлагийн олон төрлийн дугуйланд хамрагдах боломжтой болсон байна.', 'Эцэг эхчүүд бүртгэлийн мэдээллээ байгууллагын вэбсайтаар дамжуулан шалгаж, шаардлагатай бол залгаж лавлах боломжтой болохыг сануулсан.']),
};
const SUMMARY = 'Төв банк бодлогын хүүгээ өөрчлөхгүй байхаар шийдсэн тухай мэдээлэв. Хорооны үзэж буйгаар үнийн өсөлт зорилтот түвшинд ойртсоор байна. Мөн зээлийн салбарын идэвхжил сүүлийн улиралд нэмэгдсэн гэж дурджээ.';
const EDU_BODY = Array.from({ length: 12 }, (_, i) => `Хэсэг ${i + 1}. ${'Санхүүгийн мэдлэгээ тогтмол дээшлүүлэх нь төсвөө төлөвлөхөд тус дөхөм болдог тул өөрийн орлого зарлагаа бичиж тэмдэглэх хэрэгтэй.'.repeat(1)} Ингэснээр шийдвэр гаргахдаа илүү тайван, үндэслэлтэй байх боломж бүрдэнэ.`).join('\n\n');

function fakeOpenai({ news = { title: 'Төв банк бодлогын хүүгээ хэвээр барилаа', summary: SUMMARY, category: 'Мөнгөний бодлого' }, edu = { title: 'Төсвөө хэрхэн төлөвлөх вэ', summary: 'Төсөв төлөвлөлтийн энгийн зарчмууд.', body: EDU_BODY } } = {}) {
  const calls = [];
  const verdict = { isArticle: true, promotional: false, relevance: 8, reason: 'Санхүүгийн зах зээлтэй холбоотой.' };
  return { calls, responses: { async create(args) { calls.push(args); return { output_text: JSON.stringify(/санхүүгийн боловсролын нийтлэл/.test(args.instructions) ? edu : { ...verdict, ...news }) }; } } };
}

function fakeSiteConfig() {
  const docs = new Map();
  return {
    docs,
    findOne: query => ({ lean: async () => (docs.has(query.key) ? { ...docs.get(query.key) } : null) }),
    async findOneAndUpdate(query, update, options) {
      if (!docs.has(query.key) && !options?.upsert) return null;
      docs.set(query.key, { ...(docs.get(query.key) || { key: query.key }), ...update.$set });
      return docs.get(query.key);
    },
    async updateOne(query, update, options) {
      const current = docs.get(query.key);
      if (!current) {
        if (!options?.upsert) return { modifiedCount: 0 };
        docs.set(query.key, { key: query.key, ...(update.$setOnInsert || {}), ...(update.$set || {}) });
        return { modifiedCount: 0, upsertedCount: 1 };
      }
      if (query.value?.$lt !== undefined && !(current.value < query.value.$lt)) return { modifiedCount: 0 };
      if (query.value?.$ne !== undefined && current.value === query.value.$ne) return { modifiedCount: 0 };
      docs.set(query.key, { ...current, ...(update.$set || {}) });
      return { modifiedCount: 1 };
    },
  };
}

async function harness({ env = {}, openai = fakeOpenai(), pages = PAGES, withAi = true, settings, clock } = {}) {
  // The store shares the fake clock so createdAt never depends on the real date.
  const store = createMemoryStore({ now: () => new Date(time) });
  const SiteConfig = fakeSiteConfig();
  const fbCalls = [];
  const fetched = [];
  const fbPoster = async payload => { fbCalls.push(payload); return { id: '111_222', url: 'https://www.facebook.com/111_222' }; };
  const fetchText = async url => { fetched.push(url); if (!(url in pages)) throw new Error('HTTP 404'); return { url, text: pages[url], truncated: false }; };
  let time = clock || new Date('2026-11-30T05:00:00Z').getTime();
  const service = createNewsService({
    store, SiteConfig, ai: createNewsAi({ openai: withAi ? openai : null, model: 'test-model' }), fbPoster, fetchText, env, logger: quiet, fetchDelayMs: 0, now: () => new Date(time),
    publicBaseUrl: 'https://www.scm.mn',
    getCompanyPosts: async () => [{ _id: 'a'.repeat(24), title: 'Компанийн шинэ үйлчилгээ', contentSnippet: 'Бид шинэ үйлчилгээгээ танилцуулж байна.\n\nДэлгэрэнгүй мэдээлэл.', pubDate: new Date('2026-11-01T00:00:00Z'), imageUrl: 'https://cdn.example/x.jpg' }],
    getCompanyPost: async id => (id === 'a'.repeat(24) ? { _id: id, title: 'Компанийн шинэ үйлчилгээ', contentSnippet: 'Бид шинэ үйлчилгээгээ танилцуулж байна.', pubDate: new Date('2026-11-01T00:00:00Z') } : null),
  });
  await service.saveSettings({
    fetchEnabled: true, fbAutoPost: false, topics: ['зээл', 'бодлогын хүү', 'инфляц', 'хүү'],
    sources: [{ id: 'ex', name: 'Жишээ мэдээ', url: LIST_URL, linkSelector: '', enabled: true }],
    education: { enabled: false, perWeek: 2, topics: ['Зээл авахаас өмнө юу анхаарах вэ'] }, ...(settings || {}),
  });
  return { store, SiteConfig, service, fbCalls, fetched, openai, advance: ms => { time += ms; }, setTime: value => { time = value; } };
}

const ADMIN = { _id: 'u1', name: 'Админ', role: 'admin' };

// ---------- topic matching ----------
test('matchTopics: word-start, case-insensitive, Mongolian suffixes; no false hit inside other words', () => {
  assert.deepEqual(matchTopics('ЗЭЭЛИЙН хүү буурлаа', ['зээл', 'бонд']), ['зээл']);
  assert.deepEqual(matchTopics('Бодлогын хүү өсөв', ['бодлогын хүү']), ['бодлогын хүү']);
  assert.deepEqual(matchTopics('Хүүхдийн зуны амралт', ['хүү']), [], 'short keyword must not hit хүүхэд');
  assert.deepEqual(matchTopics('Зээлийн хүүгийн түвшин, хүү буурлаа, зээлд хамрагдах', ['хүү', 'зээл']), ['хүү', 'зээл']);
  assert.deepEqual(matchTopics('Зээлтэй иргэд', ['зээл']), ['зээл']);
  assert.deepEqual(matchTopics('Зээлжих чадвар', ['зээл']), [], 'unknown continuation is not a suffix');
  assert.deepEqual(matchTopics('Монголбанкны мэдээ', ['банк']), [], 'mid-word is not a match');
  assert.deepEqual(matchTopics('ББСБ-ийн зохицуулалт', ['ббсб']), ['ббсб']);
  assert.deepEqual(matchTopics('зээл', ['зэ', '', null, 5]), [], 'too short / invalid keywords are ignored');
  assert.deepEqual(matchTopics('', ['зээл']), []);
  assert.deepEqual(matchTopics('a.b* (c)', ['.*(']), [], 'regex metacharacters are escaped');
});

test('isCandidate: title hit, or two different topics in body text', () => {
  const topics = ['зээл', 'инфляц', 'бонд'];
  assert.equal(isCandidate({ title: 'Зээлийн хүү буурлаа', text: '', topics }).ok, true);
  assert.equal(isCandidate({ title: 'Өнөөдрийн мэдээ', text: 'Инфляц буурлаа. Бонд арилжаалагдав.', topics }).ok, true);
  assert.equal(isCandidate({ title: 'Өнөөдрийн мэдээ', text: 'Зөвхөн инфляцын тухай нэг дурдлага.', topics }).ok, false);
  assert.equal(isCandidate({ title: 'Спорт', text: 'Хөлбөмбөгийн тоглолт', topics }).ok, false);
});

test('normalizeUrl strips tracking, hash, trailing slash; rejects non-http', () => {
  assert.equal(normalizeUrl('https://A.mn/x/?utm_source=fb&b=1&a=2#top'), 'https://a.mn/x?a=2&b=1');
  assert.equal(normalizeUrl('javascript:alert(1)'), '');
  assert.equal(normalizeUrl('ftp://a.mn/x'), '');
  assert.equal(normalizeUrl('https://a.mn/'), 'https://a.mn/');
});

test('extractLinks: generic mode needs long titles; selector mode keeps source hosts only; MSE/Mongolbank style', () => {
  const hosts = allowedHostsOf(['https://mse.mn/news']);
  const mse = '<a class="group" href="/news/a-b"><span>Зах зээл</span><h3>Арилжааны тойм мэдээ</h3></a><a href="/news/c">х</a><a href="https://evil.example/news/z">Гаднын холбоос урт гарчигтай нийтлэл</a>';
  const out = extractLinks(mse, 'https://mse.mn/news', { selector: 'a[href^="/news/"]', allowedHosts: hosts });
  assert.deepEqual(out.map(x => [x.url, x.title]), [['https://mse.mn/news/a-b', 'Арилжааны тойм мэдээ']]);
  const generic = extractLinks('<a href="/a">Богино</a><a href="/b">Энэ бол гучаас илүү тэмдэгттэй урт гарчигтай мэдээ юм</a>', 'https://x.mn/', { allowedHosts: allowedHostsOf(['https://x.mn/']) });
  assert.deepEqual(generic.map(x => x.url), ['https://x.mn/b']);
  assert.deepEqual(extractLinks('<a href="/mn/r/1">Мөнгөний бодлогын хорооны хурлын тэмдэглэл</a>', 'https://www.mongolbank.mn/mn/', { selector: 'a[href^="/mn/r/"]', allowedHosts: allowedHostsOf(['https://www.mongolbank.mn/mn/']) }).length, 1);
  assert.deepEqual(extractLinks('<a href="/x">Урт гарчигтай нийтлэл энд байна</a>', 'https://x.mn/', { selector: '(((' }), [], 'invalid selector is harmless');
});

test('extractArticle: title, text without nav, og:image absolute, published date; scripts removed', () => {
  const html = article('Гарчиг тест', [P1, P2], '<script>alert(1)</script>');
  const parsed = extractArticle(html, 'https://news.example.mn/a/1');
  assert.equal(parsed.title, 'Гарчиг тест');
  assert.ok(parsed.text.includes('Монголбанк'));
  assert.ok(!parsed.text.includes('Цэс') && !parsed.text.includes('alert'));
  assert.equal(parsed.imageUrl, 'https://news.example.mn/img/cover.jpg');
  assert.equal(parsed.publishedAt.toISOString(), '2026-11-20T10:00:00.000Z');
  assert.equal(extractArticle('<meta property="og:image" content="javascript:x"><p>x</p>', 'https://a.mn/').imageUrl, '');
});

test('slugify transliterates Cyrillic to a URL-safe slug', () => {
  assert.match(slugify('Бодлогын хүү өөрчлөгдөв', 'ab12'), /^[a-z0-9-]+-ab12$/);
  assert.equal(slugify('Өнөөдөр', ''), 'onoodor');
  assert.equal(slugify('!!!', 'x'), 'news-x');
});

// ---------- settings ----------
test('default settings: seven sources (old four + Mongolbank, MSE, FRC), FB auto-post off, client-rendered ones disabled', () => {
  assert.equal(DEFAULT_SOURCES.length, 7);
  assert.deepEqual(DEFAULT_SOURCES.map(s => s.id), ['ikon', 'golomt-capital', 'tavanbogd-capital', 'tdb-securities', 'mongolbank', 'mse', 'frc']);
  assert.equal(DEFAULT_SETTINGS.fbAutoPost, false);
  assert.deepEqual(DEFAULT_SOURCES.filter(s => !s.enabled).map(s => s.id), ['tavanbogd-capital', 'frc'], 'client-rendered sources start disabled');
  assert.equal(validateSettings(defaultSettings()).error, undefined);
});

test('validateSettings rejects bad shapes and limits', () => {
  const base = () => defaultSettings();
  const bad = [
    null, [], { ...base(), extra: 1 }, { ...base(), fbAutoPost: 'yes' }, { ...base(), sources: 'x' },
    { ...base(), sources: [{ id: 'A B', name: 'x', url: 'https://a.mn', linkSelector: '', enabled: true }] },
    { ...base(), sources: [{ id: 'a', name: 'x', url: 'ftp://a.mn', linkSelector: '', enabled: true }] },
    { ...base(), sources: [{ id: 'a', name: 'x', url: 'javascript:alert(1)', linkSelector: '', enabled: true }] },
    { ...base(), sources: [{ id: 'a', name: 'x', url: 'https://a.mn', linkSelector: 'x'.repeat(101), enabled: true }] },
    { ...base(), sources: [{ id: 'a', name: 'x', url: 'https://a.mn', linkSelector: '', enabled: true }, { id: 'a', name: 'y', url: 'https://b.mn', linkSelector: '', enabled: true }] },
    { ...base(), sources: Array.from({ length: 21 }, (_, i) => ({ id: `s${i}`, name: 'x', url: `https://a${i}.mn`, linkSelector: '', enabled: true })) },
    { ...base(), topics: ['аб'] }, { ...base(), topics: [5] }, { ...base(), topics: Array.from({ length: 61 }, (_, i) => `тема${i}`) },
    { ...base(), education: { enabled: true, perWeek: 8, topics: [] } }, { ...base(), education: { enabled: 'x', perWeek: 1, topics: [] } },
    { ...base(), education: { enabled: true, perWeek: 1, topics: ['богино'.slice(0, 3)] } },
  ];
  for (const input of bad) assert.ok(validateSettings(input).error, JSON.stringify(input)?.slice(0, 70));
  const ok = validateSettings({ ...base(), topics: ['  Зээл  ', 'зээл', 'Бонд'] });
  assert.deepEqual(ok.value.topics, ['Зээл', 'Бонд'], 'trimmed and de-duplicated case-insensitively');
});

test('normalizeStoredSettings falls back to defaults on corrupt data', () => {
  assert.equal(normalizeStoredSettings(undefined).sources.length, 7);
  assert.equal(normalizeStoredSettings('x').fbAutoPost, false);
  const mixed = normalizeStoredSettings({ sources: [{ id: 'ok', name: 'A', url: 'https://a.mn', linkSelector: '', enabled: true }, { id: 'bad id' }], topics: 'x', fbAutoPost: 'true' });
  assert.deepEqual(mixed.sources.map(s => s.id), ['ok']);
  assert.equal(mixed.fbAutoPost, false);
  assert.ok(mixed.topics.length > 3);
});

// ---------- SSRF ----------
test('isPrivateIp blocks loopback, private, link-local, CGNAT, mapped, unique-local and junk', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '0.0.0.0', '100.64.0.1', '224.0.0.1', '::1', '::', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '::ffff:7f00:1', 'not-an-ip', '']) assert.equal(isPrivateIp(ip), true, ip);
  for (const ip of ['8.8.8.8', '203.0.113.5'.replace('203.0.113.5', '93.184.216.34'), '2606:4700:4700::1111']) assert.equal(isPrivateIp(ip), false, ip);
  assert.equal(isPrivateIp('172.32.0.1'), false);
});

test('assertSafeUrl: scheme, credentials, localhost, private IP, port and host allow-list', () => {
  const hosts = allowedHostsOf(['https://www.mongolbank.mn/mn/']);
  assert.equal(assertSafeUrl('https://www.mongolbank.mn/mn/r/1', { allowedHosts: hosts }).hostname, 'www.mongolbank.mn');
  assert.equal(assertSafeUrl('https://mongolbank.mn/x', { allowedHosts: hosts }).hostname, 'mongolbank.mn', 'www twin allowed');
  for (const url of ['file:///etc/passwd', 'ftp://www.mongolbank.mn/', 'javascript:alert(1)', 'https://user:pw@www.mongolbank.mn/', 'http://localhost/', 'http://127.0.0.1/', 'http://[::1]/', 'http://10.0.0.5/', 'http://169.254.169.254/latest/meta-data', 'https://www.mongolbank.mn:8443/', 'https://evil.example/', 'https://service.internal/', 'not a url', '']) {
    assert.throws(() => assertSafeUrl(url, { allowedHosts: hosts }), UnsafeUrlError, url);
  }
  assert.throws(() => assertSafeUrl('http://localhost:5000/api/users'), UnsafeUrlError, 'localhost blocked even without allow-list');
  assert.throws(() => assertSafeUrl('http://192.168.0.1/'), UnsafeUrlError);
});

test('guardedLookup rejects hosts resolving to private addresses (DNS rebinding) and passes public ones', async () => {
  const resolve = address => (host, options, cb) => cb(null, [{ address, family: address.includes(':') ? 6 : 4 }]);
  const run = lookup => new Promise(done => guardedLookup(lookup)('x.example', { all: true }, (error, result) => done({ error, result })));
  assert.ok((await run(resolve('127.0.0.1'))).error instanceof UnsafeUrlError);
  assert.ok((await run(resolve('169.254.169.254'))).error instanceof UnsafeUrlError);
  assert.ok((await run((h, o, cb) => cb(null, [{ address: '8.8.8.8', family: 4 }, { address: '10.0.0.1', family: 4 }]))).error instanceof UnsafeUrlError, 'any private answer blocks');
  const ok = await run(resolve('93.184.216.34'));
  assert.equal(ok.error, null);
  assert.equal(ok.result[0].address, '93.184.216.34');
});

const fakeTransport = routes => ({
  request(url, options, callback) {
    const req = { on() { return req; }, destroy() {}, end() {
      const spec = routes[url.href];
      const body = Readable.from([Buffer.from(spec?.body ?? '')]);
      body.statusCode = spec?.status ?? 404; body.headers = spec?.headers ?? {};
      callback(body);
    } };
    return req;
  },
});

test('safeFetchText: fetches allowed hosts, re-validates every redirect hop, enforces size and content type', async () => {
  const hosts = allowedHostsOf(['https://news.example.mn/']);
  const transports = { 'https:': fakeTransport({
    'https://news.example.mn/ok': { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' }, body: '<p>Сайн</p>' },
    'https://news.example.mn/go': { status: 302, headers: { location: '/ok' } },
    'https://news.example.mn/evil': { status: 302, headers: { location: 'http://169.254.169.254/latest' } },
    'https://news.example.mn/other': { status: 302, headers: { location: 'https://evil.example/x' } },
    'https://news.example.mn/big': { status: 200, headers: { 'content-type': 'text/html' }, body: 'x'.repeat(5000) },
    'https://news.example.mn/img': { status: 200, headers: { 'content-type': 'image/png' }, body: 'x' },
    'https://news.example.mn/err': { status: 500, headers: {} },
  }), 'http:': fakeTransport({}) };
  const opts = { allowedHosts: hosts, transports, lookup: (h, o, cb) => cb(null, [{ address: '93.184.216.34', family: 4 }]) };
  assert.equal((await safeFetchText('https://news.example.mn/ok', opts)).text, '<p>Сайн</p>');
  assert.equal((await safeFetchText('https://news.example.mn/go', opts)).url, 'https://news.example.mn/ok');
  await assert.rejects(safeFetchText('https://news.example.mn/evil', opts), UnsafeUrlError);
  await assert.rejects(safeFetchText('https://news.example.mn/other', opts), UnsafeUrlError);
  await assert.rejects(safeFetchText('http://127.0.0.1/', opts), UnsafeUrlError);
  await assert.rejects(safeFetchText('https://news.example.mn/img', opts), /Дэмжигдээгүй/);
  await assert.rejects(safeFetchText('https://news.example.mn/err', opts), /HTTP 500/);
  const big = await safeFetchText('https://news.example.mn/big', { ...opts, maxBytes: 100 });
  assert.equal(big.truncated, true);
  assert.ok(big.text.length <= 100);
});

// ---------- AI validation ----------
test('copiesSource / inventedNumbers / wordCount', () => {
  const source = 'Монголбанк өнөөдөр бодлогын хүүг 12 хувьд хэвээр барихаар шийдвэрлэлээ гэж мэдэгдэв';
  assert.equal(copiesSource('Монголбанк өнөөдөр бодлогын хүүг 12 хувьд хэвээр барихаар шийдвэрлэлээ', source), true);
  assert.equal(copiesSource(SUMMARY, `${P1} ${P2}`), false);
  assert.deepEqual(inventedNumbers('Хүү 15 хувь боллоо', 'Хүү 12 хувь байна'), ['15']);
  assert.deepEqual(inventedNumbers('Хүү 12.5 хувь', 'Хүү 12,5 хувь'), []);
  assert.deepEqual(inventedNumbers('1 ба 2 зүйл', 'нэг'), [], 'single digits are ignored');
  assert.equal(wordCount('нэг, хоёр  гурав'), 3);
});

test('ai.summarize: parses JSON, enforces category list; rejects copies, invented numbers, short output; works with mock only', async () => {
  const text = `${P1} ${P2}`;
  const ok = await createNewsAi({ openai: fakeOpenai(), model: 'm1' }).summarize({ sourceName: 'X', url: 'https://x.mn/1', title: 'Бодлогын хүү', text });
  assert.deepEqual([ok.category, ok.model], ['Мөнгөний бодлого', 'm1']);
  const strange = await createNewsAi({ openai: fakeOpenai({ news: { title: 'Т', summary: SUMMARY, category: 'Санхүүгийн боловсрол' } }), model: 'm' }).summarize({ sourceName: 'X', url: 'u', title: 'Бодлогын хүү', text });
  assert.equal(strange.category, 'Бусад', 'education/unknown category is not accepted for external news');
  const bad = [
    { title: 'Т', summary: `${P1}`, category: 'Зээл' },
    { title: 'Т', summary: `${SUMMARY} Хүү 99 хувь болно.`, category: 'Зээл' },
    { title: 'Т', summary: 'Богино.', category: 'Зээл' },
    { title: '', summary: SUMMARY, category: 'Зээл' },
  ];
  for (const news of bad) await assert.rejects(createNewsAi({ openai: fakeOpenai({ news }), model: 'm' }).summarize({ sourceName: 'X', url: 'u', title: 'Бодлогын хүү', text }), error => error instanceof NewsAiError && error.code === 'invalid', JSON.stringify(news).slice(0, 50));
  await assert.rejects(createNewsAi({ openai: null, model: 'm' }).summarize({ sourceName: 'X', url: 'u', title: 't', text }), error => error.code === 'unavailable');
  const broken = { responses: { create: async () => ({ output_text: 'not json' }) } };
  await assert.rejects(createNewsAi({ openai: broken, model: 'm' }).summarize({ sourceName: 'X', url: 'u', title: 't', text }), error => error.code === 'invalid');
  const down = { responses: { create: async () => { throw Object.assign(new Error('secret sk-123 leaked'), { status: 500 }); } } };
  await assert.rejects(createNewsAi({ openai: down, model: 'm' }).summarize({ sourceName: 'X', url: 'u', title: 't', text }), error => error.code === 'failed' && !/sk-123/.test(error.message));
});

test('ai.writeEducation: word-count bounds and no specific percentages', async () => {
  const ok = await createNewsAi({ openai: fakeOpenai(), model: 'm' }).writeEducation({ topic: 'Төсвөө төлөвлөх' });
  assert.ok(wordCount(ok.body) >= 300);
  const short = createNewsAi({ openai: fakeOpenai({ edu: { title: 'Т', summary: 'С', body: 'Хэт богино нийтлэл.' } }), model: 'm' });
  await assert.rejects(short.writeEducation({ topic: 'Төсвөө төлөвлөх' }), error => error.code === 'invalid');
  const rates = createNewsAi({ openai: fakeOpenai({ edu: { title: 'Т', summary: 'С', body: `${EDU_BODY}\n\nЗээлийн хүү 18% байна.` } }), model: 'm' });
  await assert.rejects(rates.writeEducation({ topic: 'Төсвөө төлөвлөх' }), error => error.code === 'invalid');
});

// ---------- ingest ----------
test('runFetch: only on-topic articles become pending items with credit; off-topic ones are ignored; second run is idempotent', async () => {
  const h = await harness();
  const first = await h.service.runFetch({ manual: true });
  assert.equal(first.status, 'done');
  assert.equal(first.created, 1);
  const pending = await h.store.list({ status: 'pending' });
  assert.equal(pending.length, 1);
  const item = pending[0];
  assert.deepEqual([item.type, item.status, item.sourceName, item.sourceUrl, item.aiModel], ['news', 'pending', 'Жишээ мэдээ', ART1, 'test-model']);
  assert.equal(item.imageUrl, 'https://news.example.mn/img/cover.jpg');
  assert.equal(item.imageCredit, 'Жишээ мэдээ');
  assert.equal(new Date(item.sourcePublishedAt).toISOString(), '2026-11-20T10:00:00.000Z');
  assert.ok(!item.slug, 'not published => no public slug');
  assert.equal(h.openai.calls.length, 1, 'AI only for the on-topic article');
  assert.equal((await h.store.list({ status: 'published' })).length, 0, 'never auto-published');
  assert.equal(h.fbCalls.length, 0);
  const ignored = [...h.store.rows.values()].filter(row => row.status === 'ignored');
  assert.deepEqual(ignored.map(row => row.sourceUrl).sort(), [ART2, ART3].sort());

  const fetchedBefore = h.fetched.length;
  const second = await h.service.runFetch({ manual: true });
  assert.equal(second.created, 0);
  assert.equal(h.openai.calls.length, 1, 'no second AI call');
  assert.equal(h.fetched.length, fetchedBefore + 1, 'only the list page is fetched again (all links already known)');
  assert.equal(h.store.rows.size, 3, 'no duplicates, nothing deleted');
});

test('runFetch: existing items are never deleted; dedupe is by normalized URL', async () => {
  const h = await harness();
  const existing = await h.store.insert({ type: 'news', status: 'published', title: 'Хуучин мэдээ', summary: 'Хураангуй', slug: 'old-news-1', sourceUrl: `${ART1}?utm_source=fb`, publishedAt: new Date() });
  await h.store.insert({ type: 'education', status: 'pending', title: 'Т', summary: 'С', body: 'Б' });
  const result = await h.service.runFetch({ manual: true });
  assert.equal(result.status, 'done');
  assert.ok(await h.store.get(existing.id));
  assert.equal([...h.store.rows.values()].filter(row => row.type === 'education').length, 1);
  assert.equal([...h.store.rows.values()].filter(row => row.status === 'pending' && row.type === 'news').length, 1, 'ART1 stored again because the stored URL had a tracking param (different string) — only an exact normalized match dedupes');
});

test('runFetch: skipped without OpenAI key, when disabled, when busy, and the schedule claim blocks a second scheduled run', async () => {
  const noAi = await harness({ withAi: false });
  assert.deepEqual(await noAi.service.runFetch({ manual: true }), { status: 'skipped', reason: 'ai_unavailable' });
  assert.equal(noAi.fetched.length, 0);
  const off = await harness({ settings: { fetchEnabled: false } });
  assert.equal((await off.service.runFetch()).reason, 'disabled');
  const h = await harness();
  assert.equal((await h.service.runFetch()).status, 'done');
  assert.equal((await h.service.runFetch()).reason, 'already_ran', 'claimed by the previous scheduled run');
  h.advance(4 * 3600 * 1000);
  assert.equal((await h.service.runFetch()).status, 'done', 'allowed again after the interval');
});

test('runFetch: fetch errors never throw; AI "invalid" output leaves a tombstone, transient AI failure does not', async () => {
  const failing = await harness({ pages: { [LIST_URL]: PAGES[LIST_URL] } });
  const r = await failing.service.runFetch({ manual: true });
  assert.equal(r.status, 'done');
  assert.ok(r.sources[0].errors >= 1);
  const listDown = await harness({ pages: {} });
  assert.equal((await listDown.service.runFetch({ manual: true })).sources[0].errors, 1);
  const invalid = await harness({ openai: fakeOpenai({ news: { title: 'Т', summary: 'Богино.', category: 'Зээл' } }) });
  await invalid.service.runFetch({ manual: true });
  assert.ok([...invalid.store.rows.values()].some(row => row.status === 'ignored' && row.note === 'ai_rejected'));
  const flaky = await harness({ openai: { responses: { create: async () => { throw new Error('network'); } } } });
  const flakyResult = await flaky.service.runFetch({ manual: true });
  assert.ok(flakyResult.sources[0].errors >= 1);
  const flakyRow = [...flaky.store.rows.values()].find(row => row.sourceUrl === ART1);
  assert.deepEqual([flakyRow.status, flakyRow.note, flakyRow.attempts], ['ignored', 'ai_error', 1], 'transient failure leaves a retryable tombstone, not a permanent block');
  assert.ok(flakyRow.retryAt);
});

// ---------- education ----------
test('generateEducation: pending education draft; validates topic; needs AI', async () => {
  const h = await harness();
  const item = await h.service.generateEducation({ topic: 'Төсвөө хэрхэн төлөвлөх вэ' });
  assert.deepEqual([item.type, item.status, item.category, item.topic], ['education', 'pending', 'Санхүүгийн боловсрол', 'Төсвөө хэрхэн төлөвлөх вэ']);
  assert.ok(item.body.length > 500);
  await assert.rejects(h.service.generateEducation({ topic: 'аб' }), error => error.status === 400);
  await assert.rejects(h.service.generateEducation({ topic: 'x'.repeat(121) }), error => error.status === 400);
  await assert.rejects((await harness({ withAi: false })).service.generateEducation({ topic: 'Төсвөө хэрхэн төлөвлөх вэ' }), error => error.status === 503);
});

test('runEducationSchedule: respects enabled flag, weekly quota and spacing; rotates topics; once per day', async () => {
  const topics = ['Сэдэв нэг гэж юу вэ', 'Сэдэв хоёр гэж юу вэ'];
  const h = await harness({ settings: { education: { enabled: true, perWeek: 2, topics } } });
  assert.equal((await (await harness()).service.runEducationSchedule()).reason, 'disabled');
  const first = await h.service.runEducationSchedule();
  assert.equal(first.status, 'done');
  assert.equal((await h.service.runEducationSchedule()).reason, 'too_soon');
  h.advance(4 * 24 * 3600 * 1000);
  const second = await h.service.runEducationSchedule();
  assert.equal(second.status, 'done');
  assert.notEqual(second.topic, first.topic, 'least recently used topic first');
  h.advance(4 * 24 * 3600 * 1000);
  assert.equal([...h.store.rows.values()].filter(row => row.type === 'education').length, 2);
  assert.ok(h.SiteConfig.docs.has(EDUCATION_CLAIM_KEY));
  const quota = await harness({ settings: { education: { enabled: true, perWeek: 1, topics } } });
  await quota.service.runEducationSchedule();
  quota.advance(2 * 24 * 3600 * 1000);
  assert.equal((await quota.service.runEducationSchedule()).reason, 'quota_reached');
});

// ---------- status transitions ----------
const seedPending = (h, extra = {}) => h.store.insert({ type: 'news', status: 'pending', title: 'Бодлогын хүү хэвээр', summary: SUMMARY, category: 'Мөнгөний бодлого', sourceName: 'Жишээ мэдээ', sourceUrl: ART1, ...extra });

test('status transitions: pending->published/rejected, rejected->pending, published->pending; others are 409', async () => {
  const h = await harness();
  const item = await seedPending(h);
  const rejected = await h.service.transition(item.id, 'rejected', ADMIN);
  assert.equal(rejected.status, 'rejected');
  await assert.rejects(h.service.transition(item.id, 'rejected', ADMIN), error => error.status === 409 && error.code === 'BAD_TRANSITION');
  assert.equal((await h.service.transition(item.id, 'pending', ADMIN)).status, 'pending');
  const published = await h.service.transition(item.id, 'published', ADMIN);
  assert.equal(published.status, 'published');
  assert.match(published.slug, /^[a-z0-9-]+$/);
  assert.equal(published.publishedBy, 'Админ');
  await assert.rejects(h.service.transition(item.id, 'rejected', ADMIN), error => error.status === 409, 'published must be unpublished first');
  assert.equal((await h.service.transition(item.id, 'pending', ADMIN)).status, 'pending');
  assert.equal((await h.service.transition(item.id, 'published', ADMIN)).slug, published.slug, 'slug is stable across re-publish');
  await assert.rejects(h.service.transition('m999', 'published', ADMIN), error => error.status === 404);
  await assert.rejects(h.service.transition('not-an-id', 'published', ADMIN), error => error.status === 400);
  const empty = await seedPending(h, { title: '', sourceUrl: ART2 });
  await assert.rejects(h.service.transition(empty.id, 'published', ADMIN), error => error.status === 400);
  const eduNoBody = await h.store.insert({ type: 'education', status: 'pending', title: 'Т', summary: 'С', body: '' });
  await assert.rejects(h.service.transition(eduNoBody.id, 'published', ADMIN), error => error.status === 400);
});

test('updateItem: whitelisted, validated, sanitised edits; body only for education', async () => {
  const h = await harness();
  const item = await seedPending(h, { imageUrl: 'https://x.mn/i.jpg', imageCredit: 'X' });
  const edited = await h.service.updateItem(item.id, { title: '  Шинэ <b>гарчиг</b>  ', summary: 'Шинэ\u0000 хураангуй', category: 'Зээл' });
  assert.equal(edited.title, 'Шинэ гарчиг');
  assert.equal(edited.summary, 'Шинэ хураангуй');
  for (const bad of [{ title: '' }, { title: 'x'.repeat(201) }, { summary: 'x'.repeat(1501) }, { category: 'Хакер' }, { status: 'published' }, { sourceUrl: 'https://evil' }, { imageUrl: 'javascript:alert(1)' }, { body: 'x' }, {}, null, []]) {
    await assert.rejects(h.service.updateItem(item.id, bad), error => error.status === 400, JSON.stringify(bad));
  }
  const cleared = await h.service.updateItem(item.id, { imageUrl: '' });
  assert.equal(cleared.imageUrl, undefined);
  assert.equal(cleared.imageCredit, undefined);
  const edu = await h.store.insert({ type: 'education', status: 'pending', title: 'Т', summary: 'С', body: 'Б' });
  assert.equal((await h.service.updateItem(edu.id, { body: 'Шинэ <script>alert(1)</script> текст' })).body, 'Шинэ alert(1) текст');
  assert.equal(h.store.rows.get(item.id).status, 'pending', 'edit never changes status');
});

test('remove: external news leave a URL tombstone (no resurrection); education drafts are really deleted', async () => {
  const h = await harness();
  await h.service.runFetch({ manual: true });
  const [news] = await h.store.list({ status: 'pending' });
  await h.service.remove(news.id);
  assert.equal((await h.store.list({ status: 'pending' })).length, 0);
  assert.equal((await h.store.list({})).length, 0, 'tombstones are hidden from admin lists');
  await assert.rejects(h.service.getItem(news.id), error => error.status === 404);
  const calls = h.openai.calls.length;
  await h.service.runFetch({ manual: true });
  assert.equal(h.openai.calls.length, calls, 'deleted article is not summarised again');
  const edu = await h.store.insert({ type: 'education', status: 'pending', title: 'Т', summary: 'С', body: 'Б' });
  await h.service.remove(edu.id);
  assert.equal(h.store.rows.has(edu.id), false);
});

// ---------- publish -> Facebook ----------
test('publish posts to Facebook ONLY when the admin toggle AND env NEWS_FB_AUTOPOST=true are both on', async () => {
  const combos = [
    { toggle: false, env: undefined, posts: 0 }, { toggle: true, env: undefined, posts: 0 }, { toggle: true, env: 'false', posts: 0 },
    { toggle: false, env: 'true', posts: 0 }, { toggle: true, env: 'TRUE', posts: 0 }, { toggle: true, env: 'true', posts: 1 },
  ];
  for (const combo of combos) {
    const h = await harness({ env: combo.env === undefined ? {} : { NEWS_FB_AUTOPOST: combo.env }, settings: { fbAutoPost: combo.toggle } });
    const item = await seedPending(h);
    const { item: published, facebook } = await h.service.publish(item.id, ADMIN);
    assert.equal(published.status, 'published', JSON.stringify(combo));
    assert.equal(h.fbCalls.length, combo.posts, JSON.stringify(combo));
    assert.equal(facebook.posted, combo.posts === 1);
    assert.equal(published.fb.status, combo.posts ? 'posted' : 'none');
  }
});

test('Facebook post content: title + summary + "Эх сурвалж" + scm.mn link; result recorded; never double-posts', async () => {
  const h = await harness({ env: { NEWS_FB_AUTOPOST: 'true' }, settings: { fbAutoPost: true } });
  const item = await seedPending(h);
  const { item: published } = await h.service.publish(item.id, ADMIN);
  assert.equal(h.fbCalls.length, 1);
  const [call] = h.fbCalls;
  assert.ok(call.message.startsWith('Бодлогын хүү хэвээр\n\n'));
  assert.ok(call.message.includes(SUMMARY));
  assert.ok(call.message.endsWith('Эх сурвалж: Жишээ мэдээ'));
  assert.equal(call.link, `https://www.scm.mn/news/${published.slug}`);
  assert.deepEqual([published.fb.status, published.fb.postId, published.fb.postUrl], ['posted', '111_222', 'https://www.facebook.com/111_222']);
  await h.service.transition(item.id, 'pending', ADMIN);
  await h.service.publish(item.id, ADMIN);
  assert.equal(h.fbCalls.length, 1, 're-publishing an already posted item does not post again');
  await assert.rejects(h.service.retryFacebook(item.id), error => error.code === 'ALREADY_POSTED');
  const edu = await h.store.insert({ type: 'education', status: 'pending', title: 'Санхүүгийн боловсрол', summary: 'Богино тайлбар', body: 'Нийтлэл' });
  await h.service.publish(edu.id, ADMIN);
  assert.ok(!h.fbCalls[1].message.includes('Эх сурвалж'), 'education has no external credit');
  assert.match(h.fbCalls[1].link, /^https:\/\/www\.scm\.mn\/news\/[a-z0-9-]+$/);
});

test('Facebook failure is recorded (publish still succeeds); retry works and is guarded by both toggles', async () => {
  const h = await harness({ env: { NEWS_FB_AUTOPOST: 'true' }, settings: { fbAutoPost: true } });
  let fail = true;
  const calls = [];
  const service = createNewsService({
    store: h.store, SiteConfig: h.SiteConfig, ai: createNewsAi({ openai: null, model: 'm' }), env: { NEWS_FB_AUTOPOST: 'true' }, logger: quiet, publicBaseUrl: 'https://www.scm.mn',
    fbPoster: async payload => { calls.push(payload); if (fail) throw new Error('#200 Permissions error: pages_manage_posts'); return { id: '9_9', url: 'https://www.facebook.com/9_9' }; }, fetchText: async () => { throw new Error('unused'); },
  });
  const item = await seedPending(h);
  const { item: published, facebook } = await service.publish(item.id, ADMIN);
  assert.equal(published.status, 'published');
  assert.deepEqual([facebook.posted, facebook.reason, published.fb.status], [false, 'failed', 'failed']);
  assert.match(published.fb.error, /pages_manage_posts/);
  assert.equal(published.fb.attempts, 1);
  fail = false;
  const retried = await service.retryFacebook(item.id);
  assert.equal(retried.item.fb.status, 'posted');
  assert.equal(retried.item.fb.error, undefined);
  assert.equal(calls.length, 2);
  await service.saveSettings({ ...(await service.getSettings()), fbAutoPost: false });
  const other = await seedPending(h, { sourceUrl: ART2 });
  await service.publish(other.id, ADMIN);
  await assert.rejects(service.retryFacebook(other.id), error => error.code === 'FB_DISABLED');
  assert.equal(calls.length, 2, 'nothing posted while toggled off');
  const draft = await seedPending(h, { sourceUrl: ART3 });
  await assert.rejects(service.retryFacebook(draft.id), error => error.code === 'NOT_PUBLISHED');
});

test('missing poster/token marks the post failed instead of throwing; concurrent publish posts once', async () => {
  const h = await harness({ env: { NEWS_FB_AUTOPOST: 'true' }, settings: { fbAutoPost: true } });
  const noPoster = createNewsService({ store: h.store, SiteConfig: h.SiteConfig, ai: createNewsAi({ openai: null, model: 'm' }), env: { NEWS_FB_AUTOPOST: 'true' }, logger: quiet, fetchText: async () => { throw new Error('x'); } });
  const item = await seedPending(h);
  const { item: published } = await noPoster.publish(item.id, ADMIN);
  assert.equal(published.fb.status, 'failed');
  const second = await seedPending(h, { sourceUrl: ART2 });
  await h.service.transition(second.id, 'published', ADMIN);
  const results = await Promise.all([h.service.postToFacebook(second.id), h.service.postToFacebook(second.id)]);
  assert.equal(results.filter(r => r.posted).length, 1);
  assert.equal(h.fbCalls.length, 1);
});

test('createFacebookPoster: Graph /feed call with token only in the body; errors are sanitised; no network', async () => {
  const calls = [];
  const axios = { post: async (url, body, config) => { calls.push({ url, body, config }); return { data: { id: '123_456' } }; } };
  const env = { FB_PAGE_ACCESS_TOKEN: 'TOKEN-VALUE', FB_GRAPH_VERSION: 'v21.0', NEWS_FB_PAGE_ID: '1234567890' };
  const result = await createFacebookPoster({ axios, env })({ message: 'Сайн', link: 'https://www.scm.mn/news/x' });
  assert.deepEqual(result, { id: '123_456', url: 'https://www.facebook.com/123_456' });
  assert.equal(calls[0].url, 'https://graph.facebook.com/v21.0/1234567890/feed');
  assert.ok(!calls[0].url.includes('TOKEN-VALUE'));
  assert.ok(calls[0].body.includes('access_token=TOKEN-VALUE') && calls[0].body.includes('link='));
  const leaky = { post: async () => { const error = new Error('Request failed TOKEN-VALUE'); error.response = { data: { error: { code: 190, message: 'Invalid token TOKEN-VALUE' } } }; throw error; } };
  await assert.rejects(createFacebookPoster({ axios: leaky, env })({ message: 'a', link: 'https://x' }), error => /#190/.test(error.message) && !error.message.includes('TOKEN-VALUE'));
  await assert.rejects(createFacebookPoster({ axios, env: {} })({ message: 'a', link: 'https://x' }), /token/);
  await assert.rejects(createFacebookPoster({ axios, env: { ...env, NEWS_FB_PAGE_ID: '../../evil' } })({ message: 'a', link: 'https://x' }), /NEWS_FB_PAGE_ID/);
  assert.equal(buildFacebookPost({ type: 'news', title: 'Т', summary: 'С', sourceName: 'Ikon', slug: 'a-b' }, 'https://www.scm.mn/').link, 'https://www.scm.mn/news/a-b');
});

// ---------- public API ----------
test('public list/detail: only published items, minimal fields, company posts included, no internal data', async () => {
  const h = await harness({ env: { NEWS_FB_AUTOPOST: 'true' }, settings: { fbAutoPost: true } });
  const pending = await seedPending(h, { title: 'Хүлээгдэж буй', sourceUrl: ART1 });
  const rejected = await seedPending(h, { title: 'Татгалзсан', sourceUrl: ART2 });
  await h.service.transition(rejected.id, 'rejected', ADMIN);
  const live = await seedPending(h, { title: 'Нийтлэгдсэн мэдээ', sourceUrl: ART3, imageUrl: 'https://x.mn/i.jpg', imageCredit: 'Жишээ мэдээ', matchedTopics: ['зээл'], note: 'secret-note' });
  await h.service.publish(live.id, ADMIN);
  const edu = await h.store.insert({ type: 'education', status: 'pending', title: 'Боловсрол', summary: 'Тайлбар', body: 'Нийтлэлийн бүтэн текст', topic: 'дотоод сэдэв', aiModel: 'secret-model' });
  await h.service.publish(edu.id, ADMIN);
  await h.store.insert({ type: 'news', status: 'ignored', sourceUrl: 'https://x.mn/ignored', title: 'Нуугдсан' });

  const list = await h.service.publicList({});
  assert.deepEqual(list.map(x => x.title).sort(), ['Боловсрол', 'Компанийн шинэ үйлчилгээ', 'Нийтлэгдсэн мэдээ'].sort());
  assert.ok(!list.some(x => ['Хүлээгдэж буй', 'Татгалзсан', 'Нуугдсан'].includes(x.title)));
  const json = JSON.stringify(list);
  for (const secret of ['secret-note', 'secret-model', 'дотоод сэдэв', 'matchedTopics', 'aiModel', 'publishedBy', 'fb"', 'postId', 'Нийтлэлийн бүтэн текст']) assert.ok(!json.includes(secret), `list leaks ${secret}`);
  assert.deepEqual(Object.keys(list[0]).sort(), ['category', 'id', 'imageCredit', 'imageUrl', 'publishedAt', 'slug', 'sourceName', 'sourceUrl', 'summary', 'title', 'type']);
  const news = list.find(x => x.type === 'news');
  assert.deepEqual([news.sourceName, news.sourceUrl, news.imageCredit], ['Жишээ мэдээ', ART3.replace('/a/3', '/a/3'), 'Жишээ мэдээ']);
  assert.deepEqual((await h.service.publicList({ type: 'education' })).map(x => x.type), ['education']);
  assert.deepEqual((await h.service.publicList({ type: 'company' })).map(x => x.type), ['company']);
  assert.equal((await h.service.publicList({ limit: 1 })).length, 1);

  const detail = await h.service.publicDetail(news.slug);
  assert.equal(detail.title, 'Нийтлэгдсэн мэдээ');
  assert.equal(detail.body, '', 'external news carries only the AI summary, never source text');
  const eduDetail = await h.service.publicDetail(list.find(x => x.type === 'education').slug);
  assert.equal(eduDetail.body, 'Нийтлэлийн бүтэн текст');
  assert.equal(eduDetail.disclaimer, EDUCATION_DISCLAIMER);
  assert.equal(eduDetail.sourceUrl, '');
  assert.equal(eduDetail.sourceName, 'Солонго Капитал');
  assert.equal((await h.service.publicDetail('c-' + 'a'.repeat(24))).type, 'company');
  for (const slug of ['c-' + 'b'.repeat(24), 'UPPER', '../etc', '', undefined, 'x'.repeat(200), pending.id]) assert.equal(await h.service.publicDetail(slug), null, String(slug));
  await h.service.transition(live.id, 'pending', ADMIN);
  assert.equal(await h.service.publicDetail(news.slug), null, 'unpublished items disappear immediately');
});

// ---------- routes ----------
function routeHarness(base) {
  const routes = new Map();
  const app = Object.fromEntries(['get', 'post', 'put', 'delete'].map(method => [method, (path, ...handlers) => routes.set(`${method}:${path}`, handlers)]));
  const logs = [];
  const authenticateUser = (req, res, next) => (req.user ? next() : res.status(401).json({ message: 'Unauthorized' }));
  const requireAdmin = (req, res, next) => (req.user?.role === 'admin' ? next() : res.status(403).json({ message: 'Forbidden' }));
  registerNewsRoutes({ app, news: base.service, authenticateUser, requireAdmin, createLog: async (user, action, details) => { logs.push({ action, details }); }, logger: quiet });
  const invoke = async (method, path, req = {}) => {
    const handlers = routes.get(`${method}:${path}`);
    assert.ok(handlers, `route ${method}:${path}`);
    let finish;
    const done = new Promise(resolve => { finish = resolve; });
    const response = { code: 200, headers: {}, set(key, value) { this.headers[key] = value; return this; }, status(code) { this.code = code; return this; }, json(data) { this.data = data; finish(this); return this; } };
    const request = { user: ADMIN, query: {}, body: {}, params: {}, ip: '1.1.1.1', ...req };
    const run = async index => { if (index >= handlers.length) return; await handlers[index](request, response, () => run(index + 1)); };
    await run(0);
    return Promise.race([done, new Promise(resolve => setTimeout(() => resolve(response), 20))]);
  };
  return { invoke, logs, routes };
}

test('routes: admin endpoints require authentication and the admin role; public ones are open', async () => {
  const h = await harness();
  const r = routeHarness(h);
  const adminRoutes = [...r.routes.keys()].filter(key => key.includes('/api/admin/news'));
  assert.ok(adminRoutes.length >= 14);
  for (const key of adminRoutes) {
    const cut = key.indexOf(':');
    const [method, path] = [key.slice(0, cut), key.slice(cut + 1)];
    assert.equal((await r.invoke(method, path, { user: { role: 'employee', _id: 'e1' }, params: { id: 'm1' } })).code, 403, `${key} employee`);
    assert.equal((await r.invoke(method, path, { user: undefined, params: { id: 'm1' } })).code, 401, `${key} anonymous`);
  }
  assert.equal((await r.invoke('get', '/api/news/public', { user: undefined })).code, 200);
  assert.equal((await r.invoke('get', '/api/news/public/:slug', { user: undefined, params: { slug: 'nope' } })).code, 404);
});

test('routes: public endpoints return only published data with caching headers; bad params rejected', async () => {
  const h = await harness({ env: {}, settings: {} });
  const r = routeHarness(h);
  const pending = await seedPending(h, { title: 'Нууц ноорог' });
  const live = await seedPending(h, { title: 'Нээлттэй мэдээ', sourceUrl: ART2 });
  await h.service.publish(live.id, ADMIN);
  const list = await r.invoke('get', '/api/news/public', { user: undefined });
  assert.deepEqual(list.data.items.map(x => x.title).sort(), ['Компанийн шинэ үйлчилгээ', 'Нээлттэй мэдээ'].sort());
  assert.ok(!JSON.stringify(list.data).includes('Нууц ноорог'));
  assert.equal(list.headers['Cache-Control'], 'public, max-age=60');
  assert.equal((await r.invoke('get', '/api/news/public', { user: undefined, query: { type: 'hack' } })).code, 400);
  const slug = list.data.items.find(x => x.type === 'news').slug;
  assert.equal((await r.invoke('get', '/api/news/public/:slug', { user: undefined, params: { slug } })).data.item.title, 'Нээлттэй мэдээ');
  assert.equal((await r.invoke('get', '/api/news/public/:slug', { user: undefined, params: { slug: pending.id } })).code, 404);
});

test('routes: admin moderation flow, validation errors, audit log without content, no-store', async () => {
  const h = await harness({ env: { NEWS_FB_AUTOPOST: 'true' }, settings: { fbAutoPost: true } });
  const r = routeHarness(h);
  const item = await seedPending(h);
  const pendingList = await r.invoke('get', '/api/admin/news/items', { query: { status: 'pending' } });
  assert.equal(pendingList.headers['Cache-Control'], 'no-store');
  assert.equal(pendingList.data.items.length, 1);
  assert.equal(pendingList.data.counts.pending, 1);
  assert.equal((await r.invoke('get', '/api/admin/news/items', { query: { status: 'ignored' } })).code, 400);
  assert.equal((await r.invoke('get', '/api/admin/news/items', { query: { status: 'pending', type: 'x' } })).code, 400);
  assert.equal((await r.invoke('put', '/api/admin/news/items/:id', { params: { id: item.id }, body: { title: '' } })).code, 400);
  assert.equal((await r.invoke('put', '/api/admin/news/items/:id', { params: { id: item.id }, body: { title: 'Шинэчилсэн' } })).data.item.title, 'Шинэчилсэн');
  const published = await r.invoke('post', '/api/admin/news/items/:id/publish', { params: { id: item.id } });
  assert.equal(published.data.item.status, 'published');
  assert.equal(published.data.facebook.posted, true);
  assert.equal(h.fbCalls.length, 1);
  assert.equal((await r.invoke('post', '/api/admin/news/items/:id/reject', { params: { id: item.id } })).code, 409);
  assert.equal((await r.invoke('post', '/api/admin/news/items/:id/unpublish', { params: { id: item.id } })).data.item.status, 'pending');
  assert.equal((await r.invoke('post', '/api/admin/news/items/:id/reject', { params: { id: item.id } })).data.item.status, 'rejected');
  assert.equal((await r.invoke('post', '/api/admin/news/items/:id/restore', { params: { id: item.id } })).data.item.status, 'pending');
  assert.equal((await r.invoke('get', '/api/admin/news/items/:id', { params: { id: 'zzz' } })).code, 400);
  assert.equal((await r.invoke('get', '/api/admin/news/items/:id', { params: { id: 'm404' } })).code, 404);
  assert.equal((await r.invoke('delete', '/api/admin/news/items/:id', { params: { id: item.id } })).code, 200);
  assert.ok(r.logs.length >= 6 && r.logs.every(entry => entry.details.length <= 200));
  assert.ok(!JSON.stringify(r.logs).includes('Шинэчилсэн'), 'audit log carries ids, not content');
});

test('routes: settings GET/PUT validates, never exposes secrets; fetch/education endpoints guarded', async () => {
  const h = await harness({ env: { FB_PAGE_ACCESS_TOKEN: 'SECRET-TOKEN', OPENAI_API_KEY: 'sk-secret' } });
  const r = routeHarness(h);
  const got = await r.invoke('get', '/api/admin/news/settings');
  assert.equal(got.code, 200);
  assert.deepEqual(Object.keys(got.data.capabilities).sort(), ['aiEnabled', 'fbAutoPost', 'fbEnvEnabled', 'fbTokenConfigured', 'fbWillPost']);
  assert.equal(got.data.capabilities.fbTokenConfigured, true);
  assert.ok(!JSON.stringify(got.data).includes('SECRET-TOKEN') && !JSON.stringify(got.data).includes('sk-secret'));
  assert.equal(got.data.capabilities.fbWillPost, false);
  const bad = await r.invoke('put', '/api/admin/news/settings', { body: { ...got.data.settings, sources: [{ id: 'x', name: 'x', url: 'file:///etc/passwd', linkSelector: '', enabled: true }] } });
  assert.equal(bad.code, 400);
  const saved = await r.invoke('put', '/api/admin/news/settings', { body: { ...got.data.settings, topics: ['зээл', 'бонд'], fbAutoPost: true } });
  assert.equal(saved.code, 200);
  assert.equal(saved.data.settings.fbAutoPost, true);
  assert.equal(saved.data.capabilities.fbWillPost, false, 'env flag still off');
  assert.equal((await r.invoke('post', '/api/admin/news/education', { body: {} })).code, 400);
  assert.equal((await r.invoke('post', '/api/admin/news/education', { body: { topic: 'аб' } })).code, 400);
  const draft = await r.invoke('post', '/api/admin/news/education', { body: { topic: 'Хадгаламж ба хөрөнгө оруулалт' } });
  assert.equal(draft.code, 201);
  assert.equal(draft.data.item.status, 'pending');
  const started = await r.invoke('post', '/api/admin/news/fetch');
  assert.equal(started.code, 202);
  const noAi = routeHarness(await harness({ withAi: false }));
  assert.equal((await noAi.invoke('post', '/api/admin/news/fetch')).code, 503);
  assert.equal((await noAi.invoke('post', '/api/admin/news/education', { body: { topic: 'Хадгаламж ба хөрөнгө оруулалт' } })).code, 503);
});

test('createNewsBodyParser: rejects oversized and malformed JSON with a JSON error', async () => {
  const parser = createNewsBodyParser();
  const send = body => new Promise(resolve => {
    const raw = Buffer.from(body);
    const req = Readable.from([raw]);
    Object.assign(req, { headers: { 'content-type': 'application/json', 'content-length': String(raw.length) }, method: 'PUT', body: undefined });
    const res = { status(code) { this.code = code; return this; }, json(data) { resolve({ code: this.code, data }); return this; } };
    parser(req, res, () => resolve({ code: 200, body: req.body }));
  });
  assert.deepEqual((await send('{"a":1}')).body, { a: 1 });
  assert.equal((await send(JSON.stringify({ a: 'x'.repeat(200000) }))).code, 413);
  assert.equal((await send('{bad')).code, 400);
});

test('memory store enforces unique sourceUrl and slug like the DB indexes', async () => {
  const store = createMemoryStore();
  await store.insert({ sourceUrl: 'https://a.mn/1', slug: 's1' });
  await assert.rejects(store.insert({ sourceUrl: 'https://a.mn/1' }), /duplicate/);
  await assert.rejects(store.insert({ slug: 's1' }), /duplicate/);
  assert.equal((await store.existingUrls(['https://a.mn/1', 'https://a.mn/2'])).size, 1);
});

test('news settings are stored with group internal (public exposure is tested in news.hardening.test.js)', async () => {
  const h = await harness();
  assert.equal(h.SiteConfig.docs.get(NEWS_SETTINGS_KEY).group, 'internal');
});
