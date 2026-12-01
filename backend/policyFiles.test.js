// Private governance documents: public list, file proxy, upload, migration, source selection.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerPolicyRoutes, createPolicyFetcher, policySourceOf, toPublicPolicy, toAdminPolicy, legacyPublicIdOf, destroyPolicyAsset } from './policyFiles.js';

const PDF = Buffer.from('%PDF-1.7\nhello');
const HTML = Buffer.from('<html><script>alert(1)</script></html>');
const LEGACY_URL = 'https://res.cloudinary.com/demo/raw/upload/v1/scm_policies/old1.pdf';
const ids = { pub: 'a'.repeat(24), hidden: 'b'.repeat(24), legacy: 'c'.repeat(24), legacyHidden: 'd'.repeat(24), evil: 'e'.repeat(24) };

const seed = () => [
  { _id: ids.pub, title: 'Журам', category: 'policy', displayOnWeb: true, fileName: 'a.pdf', publicId: 'scm_policies_private/x1', deliveryType: 'authenticated', format: 'pdf', uploadDate: new Date('2026-01-01') },
  { _id: ids.hidden, title: 'Дотоод', category: 'policy', displayOnWeb: false, fileName: 'b.pdf', publicId: 'scm_policies_private/x2', deliveryType: 'authenticated', uploadDate: new Date('2026-01-02') },
  { _id: ids.legacy, title: 'Хуучин', category: 'report', fileName: 'c.pdf', fileUrl: LEGACY_URL, uploadDate: new Date('2026-01-03') },
  { _id: ids.legacyHidden, title: 'Хуучин дотоод', category: 'report', displayOnWeb: false, fileName: 'd.pdf', fileUrl: LEGACY_URL.replace('old1', 'old2'), uploadDate: new Date('2026-01-04') },
  { _id: ids.evil, title: 'Evil', category: 'report', fileName: 'e.pdf', fileUrl: 'https://evil.example/x.pdf', uploadDate: new Date('2026-01-05') },
];

function harness({ docs = seed(), bytes = {}, dbFail = false, uploadFail = false, destroyResult = { result: 'ok' }, isAdmin, maxConcurrent, legacyGate } = {}) {
  const routes = new Map();
  const calls = { order: [], uploads: [], destroys: [], fetched: [], filters: [], legacy: [] };
  const reg = method => (path, ...handlers) => routes.set(`${method}:${path}`, handlers);
  const app = { get: reg('get'), post: reg('post'), patch: reg('patch'), delete: reg('delete') };
  const match = (doc, filter) => Object.entries(filter).every(([k, v]) => {
    if (!(v && typeof v === 'object')) return doc[k] === v;
    if ('$exists' in v && (doc[k] !== undefined) !== v.$exists) return false;
    return !('$ne' in v) || doc[k] !== v.$ne;
  });
  const Policy = function Policy(data) { Object.assign(this, { _id: 'f'.repeat(24) }, data); this.save = async () => { docs.push(this); }; };
  Policy.find = filter => { calls.filters.push(filter); const hits = docs.filter(d => match(d, filter)); return Object.assign(Promise.resolve(hits.map(d => ({ ...d }))), { sort: async () => hits.map(d => ({ ...d })) }); };
  Policy.findById = async id => { const hit = docs.find(d => String(d._id) === id); return hit ? { ...hit } : null; };
  Policy.findByIdAndUpdate = async (id, updates) => { const hit = docs.find(d => String(d._id) === id); if (hit) Object.assign(hit, updates); return hit ? { ...hit } : null; };
  Policy.findByIdAndDelete = async id => { calls.order.push('db-delete'); const i = docs.findIndex(d => String(d._id) === id); if (i >= 0) docs.splice(i, 1); };
  Policy.updateOne = async (query, update) => {
    calls.order.push('db-update');
    if (dbFail) throw new Error('db down');
    const hit = docs.find(d => String(d._id) === String(query._id) && (!query.deliveryType || d.deliveryType !== 'authenticated'));
    if (!hit) return { matchedCount: 0, modifiedCount: 0 };
    Object.assign(hit, update.$set);
    for (const k of Object.keys(update.$unset || {})) delete hit[k];
    return { matchedCount: 1, modifiedCount: 1 };
  };
  const cloudinary = {
    utils: { private_download_url: (id, format, o) => `https://api.cloudinary.com/v1_1/demo/${o.resource_type}/download?public_id=${encodeURIComponent(id)}&type=${o.type}&expires_at=${o.expires_at}` },
    uploader: {
      upload_stream: (options, cb) => ({ end: buf => { calls.order.push('upload'); calls.uploads.push({ options, buf }); if (uploadFail) cb(new Error('up')); else cb(null, { public_id: `${options.folder}/new${calls.uploads.length}` }); } }),
      destroy: async (id, options) => { calls.order.push('destroy'); calls.destroys.push({ id, options }); return destroyResult; },
    },
  };
  const multer = Object.assign(() => ({ single: () => (_req, _res, cb) => cb() }), { memoryStorage: () => ({}) });
  registerPolicyRoutes({
    app, multer, Policy, cloudinary, http: {}, authenticateUser: (_req, _res, next) => next(), requireAdmin: (_req, _res, next) => next(),
    isAdminRequest: isAdmin || (async req => req.headers?.authorization === 'Bearer admin'), maxConcurrent,
    fetchLegacy: async (url, options) => { calls.legacy.push({ url, options }); if (legacyGate) await legacyGate; return bytes.legacy ?? PDF; },
    fetchFile: async url => { calls.fetched.push(url); return bytes.private ?? PDF; },
    now: () => new Date('2026-11-20T03:00:00Z'), logger: { error() {} }, limiter: (_req, _res, next) => next(),
  });
  const invoke = async (key, req = {}) => {
    let finish; const done = new Promise(resolve => { finish = resolve; });
    const res = {
      code: 200, headers: {}, body: undefined,
      set(h, v) { if (typeof h === 'string') this.headers[h] = v; else Object.assign(this.headers, h); return this; }, status(c) { this.code = c; return this; },
      json(d) { this.body = d; finish(this); return this; }, send(d) { this.body = d; finish(this); return this; },
    };
    const handlers = routes.get(key);
    const request = { headers: {}, params: {}, query: {}, body: {}, ...req };
    const run = i => handlers[i](request, res, () => run(i + 1));
    await run(0);
    return done;
  };
  return { invoke, calls, docs, cloudinary };
}
const admin = { headers: { authorization: 'Bearer admin' } };
const noCloudinary = body => assert.doesNotMatch(JSON.stringify(body), /cloudinary|fileUrl|publicId|scm_policies/i);

test('public list hides internal docs, strips every storage detail and returns viewUrl', async () => {
  const { invoke } = harness();
  const res = await invoke('get:/api/policies');
  assert.equal(res.code, 200);
  assert.deepEqual(res.body.map(p => p._id).sort(), [ids.pub, ids.legacy].sort());
  for (const p of res.body) {
    assert.deepEqual(Object.keys(p).sort(), ['_id', 'category', 'displayOnWeb', 'title', 'uploadDate', 'viewUrl']);
    assert.equal(p.viewUrl, `/api/policies/${p._id}/file`);
  }
  noCloudinary(res.body);
});

test('list filters: category is validated, public cannot disable the displayOnWeb filter', async () => {
  const { invoke, calls } = harness();
  await invoke('get:/api/policies', { query: { category: 'report', displayOnWeb: 'false' } });
  assert.deepEqual(calls.filters[0], { category: 'report', displayOnWeb: { $ne: false } });
  const res = await invoke('get:/api/policies', { query: { category: { $ne: 'x' }, useInLoanAgent: 'true' } });
  assert.deepEqual(calls.filters[1], { displayOnWeb: { $ne: false }, useInLoanAgent: { $ne: false } });
  assert.equal(res.code, 200);
});

test('admin list includes internal docs, flags and isPrivate, but still no Cloudinary URL', async () => {
  const { invoke } = harness();
  const res = await invoke('get:/api/policies', admin);
  assert.equal(res.body.length, 5);
  assert.equal(res.body.find(p => p._id === ids.pub).isPrivate, true);
  assert.equal(res.body.find(p => p._id === ids.legacy).isPrivate, false);
  assert.equal(res.body.find(p => p._id === ids.legacy).needsMigration, true);
  assert.equal(res.body.find(p => p._id === ids.evil).hasFile, false);
  assert.equal(res.body.find(p => p._id === ids.evil).needsMigration, false);
  assert.ok('useInComplianceAgent' in res.body[0]);
  noCloudinary(res.body);
});

test('file route: anon gets 404 for hidden docs, admin gets 200 with safe headers', async () => {
  const { invoke } = harness();
  const anon = await invoke('get:/api/policies/:id/file', { params: { id: ids.hidden } });
  assert.equal(anon.code, 404);
  noCloudinary(anon.body);
  const legacyHidden = await invoke('get:/api/policies/:id/file', { params: { id: ids.legacyHidden } });
  assert.equal(legacyHidden.code, 404);
  const ok = await invoke('get:/api/policies/:id/file', { params: { id: ids.hidden }, ...admin });
  assert.equal(ok.code, 200);
  assert.equal(ok.headers['Content-Type'], 'application/pdf');
  assert.equal(ok.headers['Content-Disposition'], 'inline');
  assert.equal(ok.headers['Cache-Control'], 'private, no-store');
  assert.equal(ok.headers['X-Content-Type-Options'], 'nosniff');
  assert.match(ok.headers['Access-Control-Expose-Headers'], /Content-Disposition/);
  assert.deepEqual(ok.body, PDF);
});

test('file route: bad id 400, unknown 404, non-PDF bytes 415, ssrf url not fetched, upstream failure leaks nothing', async () => {
  const h = harness({ bytes: { private: HTML } });
  assert.equal((await h.invoke('get:/api/policies/:id/file', { params: { id: 'zz' } })).code, 400);
  assert.equal((await h.invoke('get:/api/policies/:id/file', { params: { id: '1'.repeat(24) } })).code, 404);
  const html = await h.invoke('get:/api/policies/:id/file', { params: { id: ids.pub } });
  assert.equal(html.code, 415);
  noCloudinary(html.body);
  const evil = await h.invoke('get:/api/policies/:id/file', { params: { id: ids.evil } });
  assert.equal(evil.code, 404);
  assert.equal(h.calls.legacy.length, 0);
  assert.ok(!h.calls.fetched.some(u => u.includes('evil')));
});

test('source selection: private uses signed download url, legacy uses fetchLegacy, others have no source', async () => {
  const calls = { legacy: [], fetched: [] };
  const cloudinary = { utils: { private_download_url: (id, f, o) => `signed:${id}:${o.type}:${o.expires_at}` } };
  const fetcher = createPolicyFetcher({ cloudinary, http: {}, fetchFile: async url => { calls.fetched.push(url); return PDF; }, fetchLegacy: async (url, o) => { calls.legacy.push({ url, options: o }); return PDF; }, now: () => new Date('2026-11-20T03:00:00Z') });
  const [pub, , legacy, , evil] = seed();
  assert.equal(policySourceOf(pub), 'private');
  assert.equal(policySourceOf(legacy), 'legacy');
  assert.equal(policySourceOf(evil), null);
  assert.equal(policySourceOf({ deliveryType: 'authenticated', publicId: 'other/x' }), null);
  await fetcher(pub);
  assert.deepEqual(calls.fetched, [`signed:scm_policies_private/x1:authenticated:${Math.floor(Date.parse('2026-11-20T03:00:00Z') / 1000) + 120}`]);
  await fetcher(legacy);
  assert.deepEqual(calls.legacy, [{ url: LEGACY_URL, options: { maxBytes: 30 * 1024 * 1024 } }]);
  await assert.rejects(() => fetcher(evil));
});

test('upload: non-PDF bytes rejected and nothing sent to Cloudinary', async () => {
  const h = harness();
  const res = await h.invoke('post:/api/policies', { file: { buffer: HTML, originalname: 'x.pdf' }, body: { category: 'policy', title: 't' } });
  assert.equal(res.code, 400);
  assert.equal(h.calls.uploads.length, 0);
  assert.equal((await h.invoke('post:/api/policies', { body: { category: 'policy' } })).code, 400);
  assert.equal((await h.invoke('post:/api/policies', { file: { buffer: PDF, originalname: 'x.pdf' }, body: { category: 'bogus' } })).code, 400);
});

test('upload: PDF stored authenticated in private folder, no fileUrl saved or returned', async () => {
  const h = harness();
  const res = await h.invoke('post:/api/policies', { file: { buffer: PDF, originalname: 'Журам.pdf' }, body: { category: 'policy', title: 'Шинэ' } });
  assert.equal(res.code, 200);
  assert.deepEqual(h.calls.uploads[0].options, { folder: 'scm_policies_private', resource_type: 'raw', type: 'authenticated' });
  const saved = h.docs.at(-1);
  assert.equal(saved.deliveryType, 'authenticated');
  assert.equal(saved.publicId, 'scm_policies_private/new1');
  assert.equal(saved.format, 'pdf');
  assert.equal(saved.fileUrl, undefined);
  assert.equal(res.body.isPrivate, true);
  noCloudinary(res.body);
});

test('migration: upload -> db update -> destroy old, unsets fileUrl, idempotent', async () => {
  const h = harness();
  const res = await h.invoke('post:/api/policies/migrate-private');
  assert.equal(res.body.migrated, 2);
  assert.equal(res.body.skipped, 1); // evil url is not an allowed legacy source
  assert.deepEqual(res.body.failed, []);
  assert.deepEqual(h.calls.order, ['upload', 'db-update', 'destroy', 'db-update', 'upload', 'db-update', 'destroy', 'db-update']);
  assert.deepEqual(h.calls.destroys[0], { id: 'scm_policies/old1.pdf', options: { resource_type: 'raw', type: 'upload', invalidate: true } });
  assert.deepEqual(res.body.cleanupFailed, []);
  const migrated = h.docs.find(d => String(d._id) === ids.legacy);
  assert.equal(migrated.deliveryType, 'authenticated');
  assert.equal(migrated.fileUrl, undefined);
  assert.equal(migrated.legacyFileUrl, undefined); // cleared once destroy was confirmed
  noCloudinary(res.body);
  const again = await h.invoke('post:/api/policies/migrate-private');
  assert.equal(again.body.migrated, 0);
  assert.equal(h.calls.uploads.length, 2);
});

test('migration: db failure keeps original untouched and removes the orphaned private copy', async () => {
  const h = harness({ dbFail: true });
  const res = await h.invoke('post:/api/policies/migrate-private');
  assert.equal(res.body.migrated, 0);
  assert.equal(res.body.failed.length, 2);
  assert.ok(h.calls.destroys.every(d => d.options.type === 'authenticated' && d.id.startsWith('scm_policies_private/')));
  assert.equal(h.docs.find(d => String(d._id) === ids.legacy).fileUrl, LEGACY_URL);
  noCloudinary(res.body);
});

test('migration: upload failure and non-PDF legacy bytes are per-doc failures with no destroy', async () => {
  const up = harness({ uploadFail: true });
  const a = await up.invoke('post:/api/policies/migrate-private');
  assert.equal(a.body.failed.length, 2);
  assert.equal(up.calls.destroys.length, 0);
  assert.ok(!up.calls.order.includes('db-update'));
  const bad = harness({ bytes: { legacy: HTML } });
  const b = await bad.invoke('post:/api/policies/migrate-private');
  assert.equal(b.body.migrated, 0);
  assert.equal(bad.calls.uploads.length, 0);
  assert.equal(bad.calls.destroys.length, 0);
});

test('delete destroys authenticated asset with type authenticated, legacy as public raw (with and without extension)', async () => {
  const h = harness();
  await h.invoke('delete:/api/policies/:id', { params: { id: ids.pub } });
  assert.deepEqual(h.calls.destroys[0], { id: 'scm_policies_private/x1', options: { resource_type: 'raw', type: 'authenticated', invalidate: true } });
  const h2 = harness({ destroyResult: { result: 'not found' } });
  await h2.invoke('delete:/api/policies/:id', { params: { id: ids.legacy } });
  assert.deepEqual(h2.calls.destroys.map(d => d.id), ['scm_policies/old1.pdf', 'scm_policies/old1']);
  assert.equal(await destroyPolicyAsset(h2.cloudinary, { fileUrl: 'https://x/y' }), false);
});

test('migration: destroy failure keeps legacyFileUrl, reports cleanupFailed, and a re-run retries cleanup', async () => {
  const state = { result: 'error' };
  const h = harness();
  h.cloudinary.uploader.destroy = async (id, options) => { h.calls.order.push('destroy'); h.calls.destroys.push({ id, options }); return { result: state.result }; };
  const res = await h.invoke('post:/api/policies/migrate-private');
  assert.equal(res.body.migrated, 2);
  assert.deepEqual(res.body.cleanupFailed.sort(), [ids.legacy, ids.legacyHidden].sort());
  const doc = h.docs.find(d => String(d._id) === ids.legacy);
  assert.equal(doc.deliveryType, 'authenticated');
  assert.equal(doc.fileUrl, undefined);
  assert.equal(doc.legacyFileUrl, LEGACY_URL);
  assert.equal(toAdminPolicy(doc).cleanupPending, true);
  noCloudinary(res.body);
  noCloudinary(toAdminPolicy(doc).title);
  assert.doesNotMatch(JSON.stringify(toAdminPolicy(doc)), /legacyFileUrl|res\.cloudinary/);
  state.result = 'ok';
  const uploadsBefore = h.calls.uploads.length;
  const retry = await h.invoke('post:/api/policies/migrate-private');
  assert.equal(h.calls.uploads.length, uploadsBefore); // nothing re-uploaded
  assert.deepEqual(retry.body.cleanupFailed, []);
  assert.equal(h.docs.find(d => String(d._id) === ids.legacy).legacyFileUrl, undefined);
  assert.ok(h.calls.destroys.every(d => d.options.invalidate === true));
});

test('migration: concurrent run answers 409', async () => {
  let release; const gate = new Promise(resolve => { release = resolve; });
  const h = harness({ legacyGate: gate });
  const first = h.invoke('post:/api/policies/migrate-private');
  await new Promise(resolve => setImmediate(resolve));
  const second = await h.invoke('post:/api/policies/migrate-private');
  assert.equal(second.code, 409);
  release();
  assert.equal((await first).body.migrated, 2);
  assert.equal((await h.invoke('post:/api/policies/migrate-private')).code, 200); // flag released
});

test('isAdminRequest throwing is treated as anonymous', async () => {
  const h = harness({ isAdmin: async () => { throw new Error('bad jwt'); } });
  const list = await h.invoke('get:/api/policies', admin);
  assert.equal(list.body.length, 2);
  assert.equal((await h.invoke('get:/api/policies/:id/file', { params: { id: ids.hidden }, ...admin })).code, 404);
});

test('admin-only list route returns admin shape for every doc', async () => {
  const h = harness();
  const res = await h.invoke('get:/api/policies/admin');
  assert.equal(res.body.length, 5);
  assert.ok(res.body.every(p => 'hasFile' in p && 'needsMigration' in p));
  noCloudinary(res.body);
});

test('file proxy: in-flight cap answers 503 and releases afterwards', async () => {
  let release; const gate = new Promise(resolve => { release = resolve; });
  const h = harness({ maxConcurrent: 1, legacyGate: gate });
  const first = h.invoke('get:/api/policies/:id/file', { params: { id: ids.legacy } });
  await new Promise(resolve => setImmediate(resolve));
  const busy = await h.invoke('get:/api/policies/:id/file', { params: { id: ids.pub } });
  assert.equal(busy.code, 503);
  noCloudinary(busy.body);
  release();
  assert.equal((await first).code, 200);
  assert.equal((await h.invoke('get:/api/policies/:id/file', { params: { id: ids.pub } })).code, 200);
});

test('helpers: public/admin shapes and legacy public id parsing', () => {
  const [pub] = seed();
  noCloudinary(toPublicPolicy(pub));
  noCloudinary(toAdminPolicy(pub));
  assert.equal(legacyPublicIdOf(LEGACY_URL), 'scm_policies/old1.pdf');
  assert.equal(legacyPublicIdOf('not a url'), '');
  assert.equal(legacyPublicIdOf('https://res.cloudinary.com/demo/image/upload/v2/scm_policies/pic'), 'scm_policies/pic');
});
