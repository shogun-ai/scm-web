// Legacy scraped Blog cleanup: admin-only, explicit confirmation, exact filter, own posts (isCustom: true) untouched.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createLegacyBlogCleanup, LEGACY_BLOG_FILTER } from './news/legacyBlogs.js';
import { registerNewsRoutes } from './news/routes.js';

const ADMIN = { _id: 'u1', role: 'admin' };

// Mock Blog model that evaluates { isCustom: { $ne: true } } over in-memory docs.
function fakeBlog(docs) {
  const calls = [];
  const matches = (doc, filter) => (filter.isCustom?.$ne !== undefined ? doc.isCustom !== filter.isCustom.$ne : false);
  return {
    docs, calls,
    async countDocuments(filter) { calls.push(['count', filter]); return docs.filter(d => matches(d, filter)).length; },
    async deleteMany(filter) {
      calls.push(['deleteMany', filter]);
      const keep = docs.filter(d => !matches(d, filter));
      const deletedCount = docs.length - keep.length;
      docs.splice(0, docs.length, ...keep);
      return { deletedCount };
    },
  };
}
const sample = () => [{ id: 1, isCustom: true }, { id: 2, isCustom: true }, { id: 3 }, { id: 4, isCustom: false }, { id: 5, isCustom: null }];

function harness(blog) {
  const routes = new Map();
  const app = Object.fromEntries(['get', 'post', 'put', 'delete'].map(m => [m, (path, ...h) => routes.set(`${m}:${path}`, h)]));
  const logs = [];
  const authenticateUser = (req, res, next) => (req.user ? next() : res.status(401).json({ message: 'Unauthorized' }));
  const requireAdmin = (req, res, next) => (req.user?.role === 'admin' ? next() : res.status(403).json({ message: 'Forbidden' }));
  registerNewsRoutes({ app, news: {}, authenticateUser, requireAdmin, createLog: async (user, action, details) => { logs.push({ action, details }); }, logger: { error() {} }, legacyBlogs: createLegacyBlogCleanup(blog) });
  const invoke = async (method, path, req = {}) => {
    const handlers = routes.get(`${method}:${path}`);
    assert.ok(handlers, `route ${method}:${path}`);
    let finish;
    const done = new Promise(resolve => { finish = resolve; });
    const res = { code: 200, set() { return this; }, status(c) { this.code = c; return this; }, json(d) { this.data = d; finish(this); return this; } };
    const request = { user: ADMIN, query: {}, body: {}, params: {}, ip: '1.1.1.1', ...req };
    const run = async i => { if (i >= handlers.length) return; await handlers[i](request, res, () => run(i + 1)); };
    await run(0);
    return Promise.race([done, new Promise(resolve => setTimeout(() => resolve(res), 20))]);
  };
  return { invoke, logs };
}

test('legacy blogs: filter is exactly { isCustom: { $ne: true } }', async () => {
  assert.deepEqual(LEGACY_BLOG_FILTER, { isCustom: { $ne: true } });
  const blog = fakeBlog(sample());
  const cleanup = createLegacyBlogCleanup(blog);
  assert.equal(await cleanup.count(), 3);
  assert.deepEqual(await cleanup.purge(), { deleted: 3 });
  assert.deepEqual(blog.calls.map(([, f]) => f), [{ isCustom: { $ne: true } }, { isCustom: { $ne: true } }]);
  assert.deepEqual(blog.docs.map(d => d.id), [1, 2], 'own posts survive');
});

test('legacy blogs: admin-only (401/403) and nothing is touched', async () => {
  const blog = fakeBlog(sample());
  const h = harness(blog);
  for (const [method, path] of [['get', '/api/admin/news/legacy-blogs'], ['post', '/api/admin/news/legacy-blogs/purge']]) {
    assert.equal((await h.invoke(method, path, { user: undefined, body: { confirm: 'УСТГАХ' } })).code, 401);
    assert.equal((await h.invoke(method, path, { user: { _id: 'e', role: 'employee' }, body: { confirm: 'УСТГАХ' } })).code, 403);
  }
  assert.equal(blog.calls.length, 0);
  assert.equal(blog.docs.length, 5);
});

test('legacy blogs: purge requires the exact confirmation word', async () => {
  const blog = fakeBlog(sample());
  const h = harness(blog);
  for (const body of [undefined, {}, { confirm: '' }, { confirm: 'устгах' }, { confirm: 'YES' }, { confirm: true }, { confirm: ['УСТГАХ'] }, 'УСТГАХ']) {
    assert.equal((await h.invoke('post', '/api/admin/news/legacy-blogs/purge', { body })).code, 400, JSON.stringify(body));
  }
  assert.equal(blog.calls.length, 0);
  assert.equal(blog.docs.length, 5);
});

test('legacy blogs: admin count and purge delete only non-custom docs and audit counts only', async () => {
  const blog = fakeBlog(sample());
  const h = harness(blog);
  assert.deepEqual((await h.invoke('get', '/api/admin/news/legacy-blogs')).data, { count: 3 });
  const res = await h.invoke('post', '/api/admin/news/legacy-blogs/purge', { body: { confirm: 'УСТГАХ' } });
  assert.equal(res.code, 200);
  assert.deepEqual(res.data, { deleted: 3 });
  assert.deepEqual(blog.docs.map(d => d.id), [1, 2]);
  assert.deepEqual(h.logs, [{ action: 'news_legacy_blogs_purged', details: 'deleted=3' }]);
  assert.deepEqual((await h.invoke('get', '/api/admin/news/legacy-blogs')).data, { count: 0 });
});
