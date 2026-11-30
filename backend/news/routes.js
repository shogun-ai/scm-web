// "Солонго News": HTTP routes.
//   Public (no auth, rate limited, published only):  GET /api/news/public, GET /api/news/public/:slug
//   Admin (authenticateUser + requireAdmin):          /api/admin/news/*
import express from 'express';
import { createSafetyNoticeGuard } from '../safetyNotices.js';
import { LEGACY_PURGE_CONFIRM } from './legacyBlogs.js';
import { NewsError } from './service.js';

const ADMIN_BODY_LIMIT = '128kb';
const LIST_STATUSES = ['pending', 'published', 'rejected', 'filtered']; // 'filtered' = items the fetcher dropped (admin diagnostics)
const TYPES = ['news', 'education'];

// Mounted early in server.js (before the 50mb default parser) so every /api/admin/news body is capped.
export function createNewsBodyParser() {
  const parser = express.json({ limit: ADMIN_BODY_LIMIT });
  return (req, res, next) => parser(req, res, error => {
    if (error) return res.status(error.type === 'entity.too.large' ? 413 : 400).json({ message: 'Хүсэлтийн хэмжээ эсвэл JSON бүтэц буруу байна.' });
    return next();
  });
}

const fail = (res, error, logger) => {
  if (error instanceof NewsError) return res.status(error.status).json({ message: error.message, ...(error.code ? { code: error.code } : {}) });
  logger?.error?.(`[news] route error: ${String(error?.message || error).slice(0, 160)}`);
  return res.status(500).json({ message: 'Алдаа гарлаа. Дахин оролдоно уу.' });
};

export function registerNewsRoutes({ app, news, authenticateUser, requireAdmin, createLog = async () => {}, logger = console, guards = {}, legacyBlogs = null }) {
  const publicGuard = guards.public || createSafetyNoticeGuard({ max: 600 });
  const adminGuard = guards.admin || createSafetyNoticeGuard({ max: 240, keyFn: req => String(req.user?._id || req.ip) });
  const heavyGuard = guards.heavy || createSafetyNoticeGuard({ max: 8, keyFn: req => String(req.user?._id || req.ip) });
  const admin = [authenticateUser, requireAdmin, adminGuard];
  const run = (handler, { noStore = true } = {}) => async (req, res) => {
    try {
      if (noStore) res.set('Cache-Control', 'no-store');
      await handler(req, res);
    } catch (error) { fail(res, error, logger); }
  };
  const audit = (req, action, details) => createLog(req.user, action, String(details).slice(0, 200));

  // ----- public -----
  app.get('/api/news/public', publicGuard, run(async (req, res) => {
    const type = typeof req.query.type === 'string' ? req.query.type : undefined;
    if (type && !['news', 'education', 'company'].includes(type)) return res.status(400).json({ message: 'Төрөл буруу байна.' });
    res.set('Cache-Control', 'public, max-age=60');
    res.json({ items: await news.publicList({ limit: req.query.limit, type }) });
  }, { noStore: false }));
  app.get('/api/news/public/:slug', publicGuard, run(async (req, res) => {
    const item = await news.publicDetail(req.params.slug);
    if (!item) return res.status(404).json({ message: 'Мэдээ олдсонгүй.' });
    res.set('Cache-Control', 'public, max-age=60');
    res.json({ item });
  }, { noStore: false }));

  // ----- admin -----
  app.get('/api/admin/news/overview', ...admin, run(async (_req, res) => {
    const [capabilities, list] = await Promise.all([news.capabilities(), news.adminList({ status: 'pending', limit: 1 })]);
    res.json({ capabilities, counts: list.counts, fetching: news.isFetching(), lastFetch: news.lastFetch() });
  }));

  app.get('/api/admin/news/items', ...admin, run(async (req, res) => {
    const status = typeof req.query.status === 'string' ? req.query.status : 'pending';
    const type = typeof req.query.type === 'string' && req.query.type ? req.query.type : undefined;
    if (!LIST_STATUSES.includes(status) || (type && !TYPES.includes(type))) return res.status(400).json({ message: 'Шүүлтүүр буруу байна.' });
    res.json(await news.adminList({ status, type, page: req.query.page, limit: req.query.limit }));
  }));
  app.get('/api/admin/news/items/:id', ...admin, run(async (req, res) => { res.json({ item: await news.getItem(req.params.id) }); }));
  app.put('/api/admin/news/items/:id', ...admin, run(async (req, res) => {
    const item = await news.updateItem(req.params.id, req.body);
    await audit(req, 'news_edited', item.id);
    res.json({ item });
  }));
  for (const [action, to, log] of [['publish', 'published', 'news_published'], ['reject', 'rejected', 'news_rejected'], ['restore', 'pending', 'news_restored'], ['unpublish', 'pending', 'news_unpublished']]) {
    app.post(`/api/admin/news/items/:id/${action}`, ...admin, run(async (req, res) => {
      if (to === 'published') {
        const { item, facebook } = await news.publish(req.params.id, req.user);
        await audit(req, log, `${item.id} fb=${facebook.posted ? 'posted' : facebook.reason}`);
        return res.json({ item, facebook });
      }
      const item = await news.transition(req.params.id, to, req.user);
      await audit(req, log, item.id);
      return res.json({ item });
    }));
  }
  app.post('/api/admin/news/items/:id/facebook', ...admin, run(async (req, res) => {
    const { item, facebook } = await news.retryFacebook(req.params.id);
    await audit(req, 'news_facebook_retry', `${item.id} ${item.fb?.status}`);
    res.json({ item, facebook });
  }));
  app.post('/api/admin/news/items/:id/facebook/resolve', ...admin, run(async (req, res) => {
    const action = req.body && typeof req.body === 'object' ? req.body.action : undefined;
    const { item } = await news.resolveFacebook(req.params.id, action);
    await audit(req, 'news_facebook_resolved', `${item.id} ${item.fb?.status}`);
    res.json({ item });
  }));
  app.delete('/api/admin/news/items/:id', ...admin, run(async (req, res) => {
    const result = await news.remove(req.params.id);
    await audit(req, 'news_deleted', result.id);
    res.json(result);
  }));

  app.get('/api/admin/news/settings', ...admin, run(async (_req, res) => {
    const [settings, capabilities] = await Promise.all([news.getSettings({ failClosed: false }), news.capabilities()]);
    res.json({ settings, capabilities });
  }));
  app.put('/api/admin/news/settings', ...admin, run(async (req, res) => {
    const settings = await news.saveSettings(req.body);
    await audit(req, 'news_settings_changed', `sources=${settings.sources.length} topics=${settings.topics.length} fbAutoPost=${settings.fbAutoPost}`);
    res.json({ settings, capabilities: await news.capabilities() });
  }));

  // Old scraped external news (Blog docs with isCustom != true). Own posts (isCustom: true) are never counted or deleted.
  if (legacyBlogs) {
    app.get('/api/admin/news/legacy-blogs', ...admin, run(async (_req, res) => { res.json({ count: await legacyBlogs.count() }); }));
    app.post('/api/admin/news/legacy-blogs/purge', ...admin, heavyGuard, run(async (req, res) => {
      const confirm = req.body && typeof req.body === 'object' ? req.body.confirm : undefined;
      if (confirm !== LEGACY_PURGE_CONFIRM) return res.status(400).json({ message: `Баталгаажуулахын тулд "${LEGACY_PURGE_CONFIRM}" гэж бичнэ үү.` });
      const { deleted } = await legacyBlogs.purge();
      await audit(req, 'news_legacy_blogs_purged', `deleted=${deleted}`);
      res.json({ deleted });
    }));
  }

  app.post('/api/admin/news/fetch', ...admin, heavyGuard, run(async (req, res) => {
    // Long-running (many page fetches + AI): answer immediately, the admin UI polls /overview.
    if (news.isFetching()) return res.status(409).json({ message: 'Мэдээ татаж байна. Түр хүлээнэ үү.' });
    if (!(await news.capabilities()).aiEnabled) return res.status(503).json({ message: 'OPENAI_API_KEY тохируулагдаагүй байна.' });
    news.runFetch({ manual: true }).catch(() => logger.error?.('[news] manual fetch failed'));
    await audit(req, 'news_fetch_manual', 'started');
    res.status(202).json({ status: 'started' });
  }));
  app.post('/api/admin/news/education', ...admin, heavyGuard, run(async (req, res) => {
    const topic = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body.topic : undefined;
    if (typeof topic !== 'string') return res.status(400).json({ message: 'Сэдэв оруулна уу.' });
    const item = await news.generateEducation({ topic });
    await audit(req, 'news_education_generated', item.id);
    res.status(201).json({ item });
  }));
}
