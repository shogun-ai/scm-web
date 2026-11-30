// "Солонго News": business logic — settings, fetch+AI ingest, education drafts, moderation, publishing (+ optional Facebook post), public views.
// Everything external (OpenAI, HTTP fetch, Facebook, DB, clock) is injected, so tests run offline with mocks.
import { CATEGORIES, EDUCATION_CATEGORY, NEWS_SETTINGS_KEY, defaultSettings, normalizeStoredSettings, validateSettings } from './settings.js';
import { cleanText, compilePathPattern, extractArticle, extractLinks, httpUrlOrEmpty, httpsUrlOrEmpty, isCandidate, oneLine, slugify } from './content.js';
import { allowedHostsOf } from './safeFetch.js';
import { DuplicateError, MAX_RETRIES } from './store.js';
import { EDUCATION_DISCLAIMER, NewsAiError } from './ai.js';
import { buildFacebookPost } from './facebook.js';

export const TRANSITIONS = Object.freeze({
  pending: ['published', 'rejected'],
  rejected: ['pending', 'published'],
  published: ['pending'],
});
export const FETCH_CLAIM_KEY = 'news_fetch_last_run';
export const EDUCATION_CLAIM_KEY = 'news_education_last_run';
export const FETCH_MIN_INTERVAL_MS = 3 * 3600 * 1000;
export const EDUCATION_MIN_INTERVAL_MS = 20 * 3600 * 1000;
export const MAX_NEW_PER_SOURCE = 8;
export const MAX_AI_PER_RUN = 12;
const DAY_MS = 24 * 3600 * 1000;
const RETRY_DELAY_MS = 12 * 3600 * 1000; // attempt n is retried after n * 12h (max MAX_RETRIES attempts)
const DUPLICATE_WINDOW_MS = 10 * 60 * 1000;
export const STALE_POSTING_MS = 10 * 60 * 1000;
const EDIT_FIELDS = ['title', 'summary', 'body', 'category', 'imageUrl', 'imageCredit'];

export class NewsError extends Error {
  constructor(status, message, code = '') { super(message); this.name = 'NewsError'; this.status = status; this.code = code; }
}

export function createNewsService({
  store, SiteConfig, ai, fbPoster, fetchText, env = process.env, now = () => new Date(), logger = console,
  publicBaseUrl, getCompanyPosts = async () => [], getCompanyPost = async () => null, sleep = ms => new Promise(resolve => setTimeout(resolve, ms)), fetchDelayMs = 400,
}) {
  const baseUrl = () => String(publicBaseUrl || env.NEWS_PUBLIC_BASE_URL || 'https://www.scm.mn').replace(/\/+$/, '');
  const fbEnvOn = () => env.NEWS_FB_AUTOPOST === 'true';
  let fetchRunning = false;
  let lastFetch = null;
  let educationRunning = false;
  let generating = false;

  // ---------- settings ----------
  // Scheduler / posting paths fail CLOSED: a DB error yields "everything off", never "defaults on". Admin reads pass failClosed:false and see the error.
  const failClosedSettings = () => {
    const base = defaultSettings();
    return { ...base, fetchEnabled: false, fbAutoPost: false, education: { ...base.education, enabled: false } };
  };
  async function getSettings({ failClosed = true } = {}) {
    try { return normalizeStoredSettings((await SiteConfig.findOne({ key: NEWS_SETTINGS_KEY }).lean())?.value); } catch (error) {
      if (!failClosed) throw error;
      logger.error?.('[news] settings unreadable, running fail-closed');
      return failClosedSettings();
    }
  }
  async function saveSettings(input) {
    const checked = validateSettings(input);
    if (checked.error) throw new NewsError(400, checked.error);
    await SiteConfig.findOneAndUpdate({ key: NEWS_SETTINGS_KEY }, { $set: { value: checked.value, label: 'Солонго News тохиргоо', group: 'internal', updatedAt: now() } }, { upsert: true });
    return checked.value;
  }
  async function capabilities() {
    const settings = await getSettings();
    return {
      aiEnabled: Boolean(ai?.available?.()), fbEnvEnabled: fbEnvOn(), fbTokenConfigured: Boolean(env.FB_PAGE_ACCESS_TOKEN || env.MESSENGER_PAGE_ACCESS_TOKEN),
      fbAutoPost: settings.fbAutoPost, fbWillPost: settings.fbAutoPost && fbEnvOn(),
    };
  }

  // Atomic "at most once per interval" claim shared by instances/restarts (SiteConfig numeric marker).
  const claimedBefore = new Map();
  async function claimRun(key, minIntervalMs) {
    const at = now();
    await SiteConfig.updateOne({ key }, { $setOnInsert: { value: 0, label: 'Солонго News сүүлийн ажиллалт', group: 'internal', updatedAt: at } }, { upsert: true });
    const before = (await SiteConfig.findOne({ key }).lean())?.value;
    const result = await SiteConfig.updateOne({ key, value: { $lt: at.getTime() - minIntervalMs } }, { $set: { value: at.getTime(), updatedAt: at } });
    const claimed = (result?.modifiedCount ?? result?.nModified ?? 0) === 1;
    if (claimed) claimedBefore.set(key, typeof before === 'number' ? before : 0);
    return claimed;
  }
  // Gives the slot back (used when the job failed before producing anything), so the next tick may retry.
  async function releaseRun(key) {
    if (!claimedBefore.has(key)) return;
    const previous = claimedBefore.get(key);
    claimedBefore.delete(key);
    await SiteConfig.updateOne({ key }, { $set: { value: previous, updatedAt: now() } }).catch(() => {});
  }

  // ---------- ingest (external news -> AI summary -> pending) ----------
  // Permanent: the article is simply not about our topics (or the admin deleted it).
  const permanentTombstone = async (link, source, note, reason = '') => {
    const why = oneLine(reason, 300);
    const existing = await store.findByUrl(link.url);
    if (existing) { if (existing.status === 'ignored') await store.update(existing.id, { note, ...(why ? { reason: why } : {}) }, { unset: ['retryAt'] }); return; }
    try { await store.insert({ type: 'news', status: 'ignored', sourceUrl: link.url, sourceName: source.name, note, ...(why ? { reason: why } : {}) }); } catch (error) { if (!(error instanceof DuplicateError)) throw error; }
  };
  // Transient/validation failures: retried later, at most MAX_RETRIES times in total, then the URL stays ignored.
  const retryTombstone = async (link, source, note, reason = '') => {
    const existing = await store.findByUrl(link.url);
    if (existing && existing.status !== 'ignored') return;
    const attempts = (existing?.attempts || 0) + 1;
    const why = oneLine(reason, 300);
    const patch = { status: 'ignored', note, attempts, sourceName: source.name, ...(why ? { reason: why } : {}), ...(attempts < MAX_RETRIES ? { retryAt: new Date(now().getTime() + attempts * RETRY_DELAY_MS) } : {}) };
    if (existing) await store.update(existing.id, patch, { unset: attempts >= MAX_RETRIES ? ['retryAt'] : [] });
    else { try { await store.insert({ type: 'news', sourceUrl: link.url, ...patch }); } catch (error) { if (!(error instanceof DuplicateError)) throw error; } }
  };
  // New pending item; revives a retry-tombstone of the same URL instead of colliding with it.
  const saveCandidate = async (link, doc) => {
    const existing = await store.findByUrl(link.url);
    if (!existing) return store.insert(doc);
    if (existing.status !== 'ignored') return null;
    return store.update(existing.id, doc, { unset: ['retryAt', 'note', 'reason'] });
  };

  async function prepareSource(source) {
    const stats = { id: source.id, name: source.name, links: 0, fresh: 0, created: 0, ignored: 0, errors: 0 };
    const hosts = allowedHostsOf([source.url]);
    const entry = { source, hosts, stats, queue: [] };
    let list;
    try { list = await fetchText(source.url, { allowedHosts: hosts }); } catch { stats.errors += 1; return entry; }
    const links = extractLinks(list.text, list.url || source.url, { selector: source.linkSelector, allowedHosts: hosts, pathPattern: compilePathPattern(source.articlePattern), max: 40 });
    stats.links = links.length;
    const known = await store.existingUrls(links.map(link => link.url), now());
    entry.queue = links.filter(link => !known.has(link.url)).slice(0, MAX_NEW_PER_SOURCE);
    stats.fresh = entry.queue.length;
    return entry;
  }

  // Keeps the first few error messages per source so a failing run can be diagnosed (messages never contain secrets).
  const noteError = (stats, message) => { stats.errors += 1; (stats.errorSamples ||= []).length < 3 && stats.errorSamples.push(oneLine(message, 160)); };

  // One article. Returns false when the whole run must stop (AI unavailable).
  async function processLink(entry, link, topics, budget) {
    const { source, hosts, stats } = entry;
    let article;
    try {
      if (fetchDelayMs) await sleep(fetchDelayMs);
      const page = await fetchText(link.url, { allowedHosts: hosts });
      article = extractArticle(page.text, page.url || link.url);
    } catch (error) { noteError(stats, `fetch ${new URL(link.url).pathname.slice(0, 40)}: ${error?.message}`); return true; }
    const title = article.title || link.title;
    const verdict = isCandidate({ title, text: article.text, topics });
    if (!verdict.ok) { await permanentTombstone(link, source, 'off_topic', 'Түлхүүр үгэнд таараагүй (гарчиг болон текст).'); stats.ignored += 1; return true; }
    if (article.text.length < 200) { await retryTombstone(link, source, 'too_short', `Нийтлэлийн текст хэт богино (${article.text.length} тэмдэгт).`); stats.ignored += 1; return true; }
    budget.ai -= 1;
    try {
      const written = await ai.summarize({ sourceName: source.name, url: link.url, title, text: article.text });
      const saved = await saveCandidate(link, {
        type: 'news', status: 'pending', title: written.title, summary: written.summary, category: written.category,
        sourceName: source.name, sourceUrl: link.url, ...(article.publishedAt ? { sourcePublishedAt: article.publishedAt } : {}),
        ...(article.imageUrl ? { imageUrl: article.imageUrl, imageCredit: source.name } : {}), aiModel: written.model, relevance: written.relevance, matchedTopics: verdict.topics.slice(0, 10),
      });
      if (saved) stats.created += 1;
    } catch (error) {
      if (error instanceof DuplicateError) return true;
      if (error instanceof NewsAiError && error.code === 'unavailable') { stats.errors += 1; budget.ai = 0; return false; }
      if (error instanceof NewsAiError && error.code === 'irrelevant') { await permanentTombstone(link, source, 'irrelevant', error.message); stats.ignored += 1; return true; }
      const invalid = error instanceof NewsAiError && error.code === 'invalid';
      if (!invalid) noteError(stats, `ai ${new URL(link.url).pathname.slice(0, 40)}: ${error?.message}`); else stats.errors += 1;
      await retryTombstone(link, source, invalid ? 'ai_rejected' : 'ai_error', error?.message);
    }
    return true;
  }

  // manual=true (admin button) ignores the schedule claim; the in-process lock still prevents overlap.
  async function runFetch({ manual = false } = {}) {
    if (!ai?.available?.()) return { status: 'skipped', reason: 'ai_unavailable' };
    if (fetchRunning) return { status: 'skipped', reason: 'busy' };
    fetchRunning = true; // set before the first await so isFetching() is true as soon as the admin request returns
    try {
      const settings = await getSettings({ failClosed: !manual });
      if (!manual && !settings.fetchEnabled) return { status: 'skipped', reason: 'disabled' };
      if (!manual && !(await claimRun(FETCH_CLAIM_KEY, FETCH_MIN_INTERVAL_MS))) return { status: 'skipped', reason: 'already_ran' };
      const budget = { ai: MAX_AI_PER_RUN };
      const entries = [];
      for (const source of settings.sources.filter(item => item.enabled)) {
        try { entries.push(await prepareSource(source)); } catch (error) {
          logger.error?.(`[news] source ${source.id} failed: ${String(error?.message || error).slice(0, 120)}`);
          entries.push({ source, stats: { id: source.id, name: source.name, links: 0, fresh: 0, created: 0, ignored: 0, errors: 1 }, queue: [] });
        }
      }
      // Round-robin: one article per source per pass, so a busy source cannot use the whole AI budget.
      let running = true;
      while (running && budget.ai > 0 && entries.some(entry => entry.queue.length)) {
        for (const entry of entries) {
          const link = entry.queue.shift();
          if (!link) continue;
          try { running = await processLink(entry, link, settings.topics, budget); } catch (error) {
            entry.stats.errors += 1;
            logger.error?.(`[news] ${entry.source.id} article failed: ${String(error?.message || error).slice(0, 120)}`);
          }
          if (!running || budget.ai <= 0) break;
        }
      }
      const sources = entries.map(entry => entry.stats);
      const created = sources.reduce((sum, item) => sum + item.created, 0);
      logger.info?.(`[news] fetch done sources=${sources.length} created=${created}`);
      lastFetch = { at: now(), created, errors: sources.reduce((sum, item) => sum + item.errors, 0), errorSamples: sources.flatMap(item => (item.errorSamples || []).map(text => `${item.name}: ${text}`)).slice(0, 6) };
      return { status: 'done', created, sources };
    } finally { fetchRunning = false; }
  }

  // ---------- education ----------
  async function generateEducation({ topic }) {
    const clean = oneLine(topic, 121);
    if (clean.length < 5 || clean.length > 120) throw new NewsError(400, 'Сэдэв 5–120 тэмдэгт байна.');
    if (!ai?.available?.()) throw new NewsError(503, 'OPENAI_API_KEY тохируулагдаагүй байна.', 'AI_UNAVAILABLE');
    // Server-side guard against double clicks / parallel requests creating duplicate drafts.
    if (generating) throw new NewsError(409, 'Нийтлэл бичиж байна. Дуустал түр хүлээнэ үү.', 'IN_PROGRESS');
    generating = true;
    try {
      const recent = await store.recentEducation(new Date(now().getTime() - DUPLICATE_WINDOW_MS));
      if (recent.some(item => String(item.topic || '').toLowerCase() === clean.toLowerCase())) throw new NewsError(409, 'Энэ сэдвээр ноорог дөнгөж үүссэн байна. Хүлээгдэж буй жагсаалтаас харна уу.', 'DUPLICATE');
      let written;
      try { written = await ai.writeEducation({ topic: clean }); } catch (error) {
        if (error instanceof NewsAiError) throw new NewsError(error.code === 'unavailable' ? 503 : 502, error.message, 'AI_FAILED');
        throw error;
      }
      return await store.insert({ type: 'education', status: 'pending', title: written.title, summary: written.summary, body: written.body, category: EDUCATION_CATEGORY, topic: clean, aiModel: written.model });
    } finally { generating = false; }
  }

  async function runEducationSchedule() {
    if (!ai?.available?.()) return { status: 'skipped', reason: 'ai_unavailable' };
    if (educationRunning) return { status: 'skipped', reason: 'busy' };
    educationRunning = true;
    let claimed = false;
    try {
      const { education } = await getSettings();
      if (!education.enabled || education.perWeek < 1 || !education.topics.length) return { status: 'skipped', reason: 'disabled' };
      const at = now();
      const recent = await store.recentEducation(new Date(at.getTime() - 7 * DAY_MS));
      if (recent.length >= education.perWeek) return { status: 'skipped', reason: 'quota_reached' };
      const gap = (7 / education.perWeek) * DAY_MS * 0.85;
      if (recent[0] && at.getTime() - new Date(recent[0].createdAt).getTime() < gap) return { status: 'skipped', reason: 'too_soon' };
      claimed = await claimRun(EDUCATION_CLAIM_KEY, EDUCATION_MIN_INTERVAL_MS);
      if (!claimed) return { status: 'skipped', reason: 'already_ran' };
      const used = new Map();
      for (const row of await store.latestEducationTopics(80)) if (row.topic && !used.has(row.topic)) used.set(row.topic, new Date(row.createdAt).getTime());
      const topic = [...education.topics].sort((a, b) => (used.get(a) ?? 0) - (used.get(b) ?? 0))[0];
      const item = await generateEducation({ topic });
      claimed = false;
      return { status: 'done', id: item.id, topic };
    } catch (error) {
      if (claimed) await releaseRun(EDUCATION_CLAIM_KEY); // the AI call failed: do not burn today's slot
      throw error;
    } finally { educationRunning = false; }
  }

  // ---------- moderation ----------
  async function mustGet(id) {
    if (!store.isValidId(id)) throw new NewsError(400, 'ID буруу байна.');
    const item = await store.get(id);
    if (!item || item.status === 'ignored') throw new NewsError(404, 'Мэдээ олдсонгүй.');
    return item;
  }

  async function updateItem(id, input) {
    const item = await mustGet(id);
    if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(key => !EDIT_FIELDS.includes(key))) throw new NewsError(400, 'Хүсэлт буруу байна.');
    const patch = {}; const unset = [];
    if ('title' in input) { const v = oneLine(input.title, 201); if (!v || v.length > 200) throw new NewsError(400, 'Гарчиг 1–200 тэмдэгт байна.'); patch.title = v; }
    if ('summary' in input) { const v = cleanText(input.summary, 1501); if (!v || v.length > 1500) throw new NewsError(400, 'Хураангуй 1–1500 тэмдэгт байна.'); patch.summary = v; }
    if ('body' in input) {
      if (item.type !== 'education') throw new NewsError(400, 'Зөвхөн боловсролын нийтлэл эх бичвэртэй.');
      const v = cleanText(input.body, 20001); if (!v || v.length > 20000) throw new NewsError(400, 'Нийтлэл 1–20000 тэмдэгт байна.'); patch.body = v;
    }
    if ('category' in input) { if (!CATEGORIES.includes(input.category)) throw new NewsError(400, 'Ангилал буруу байна.'); patch.category = input.category; }
    if ('imageUrl' in input) {
      if (input.imageUrl === '' || input.imageUrl === null) { unset.push('imageUrl', 'imageCredit'); } else { const v = httpsUrlOrEmpty(input.imageUrl); if (!v) throw new NewsError(400, 'Зургийн хаяг https:// эхэлсэн байх ёстой.'); patch.imageUrl = v; }
    }
    if ('imageCredit' in input && !unset.includes('imageCredit')) patch.imageCredit = oneLine(input.imageCredit, 120);
    if (!Object.keys(patch).length && !unset.length) throw new NewsError(400, 'Өөрчлөх талбар байхгүй.');
    const updated = await store.update(id, patch, { unset });
    if (!updated) throw new NewsError(404, 'Мэдээ олдсонгүй.');
    return updated;
  }

  async function uniqueSlug(title) {
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const slug = slugify(title, Math.random().toString(36).slice(2, 8));
      if (!(await store.slugExists(slug))) return slug;
    }
    throw new NewsError(500, 'Холбоос үүсгэж чадсангүй.');
  }

  async function transition(id, to, user) {
    const item = await mustGet(id);
    if (!(TRANSITIONS[item.status] || []).includes(to)) throw new NewsError(409, `"${item.status}" төлөвөөс "${to}" руу шилжих боломжгүй.`, 'BAD_TRANSITION');
    const patch = { status: to };
    if (to === 'published') {
      if (!item.title?.trim() || !item.summary?.trim()) throw new NewsError(400, 'Гарчиг болон хураангуй хоосон байна.');
      if (item.type === 'education' && !item.body?.trim()) throw new NewsError(400, 'Нийтлэлийн эх бичвэр хоосон байна.');
      if (!item.slug) patch.slug = await uniqueSlug(item.title);
      patch.publishedAt = now();
      patch.publishedBy = oneLine(user?.name || user?.email || 'admin', 80);
    }
    let updated = null;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      try { updated = await store.update(id, patch, { ifStatus: item.status }); break; } catch (error) {
        if (!(error instanceof DuplicateError) || !patch.slug || attempt === 3) throw error;
        patch.slug = await uniqueSlug(item.title); // slug collided between check and write: pick another
      }
    }
    if (!updated) throw new NewsError(409, 'Төлөв өөрчлөгдсөн байна. Дахин ачаална уу.', 'CONFLICT');
    return updated;
  }

  // Posts a published item to the Facebook Page only when BOTH the admin toggle and env NEWS_FB_AUTOPOST === 'true' are on.
  // Outcomes: posted | failed (Facebook answered with an error: safe to retry) | unknown (no answer, or the result could not be saved:
  // the post may exist, so NO blind retry - an admin must check Facebook and resolve it).
  const safeUpdate = async (id, patch, options) => { try { return await store.update(id, patch, options); } catch { return null; } };
  async function postToFacebook(id) {
    const settings = await getSettings();
    if (!(settings.fbAutoPost && fbEnvOn())) return { posted: false, reason: 'disabled' };
    const claimed = await store.claimFacebook(id);
    if (!claimed) return { posted: false, reason: 'not_claimable' };
    let result;
    try {
      if (typeof fbPoster !== 'function') throw new Error('Facebook poster тохируулагдаагүй байна.');
      result = await fbPoster(buildFacebookPost(claimed, baseUrl()));
    } catch (error) {
      const ambiguous = error?.ambiguous === true;
      const text = ambiguous ? `Facebook хариу өгөөгүй тул пост гарсан эсэх тодорхойгүй. Facebook Page дээрээ шалгана уу. (${oneLine(error?.message || '', 150)})` : oneLine(error?.message || 'Алдаа', 300);
      await safeUpdate(id, { 'fb.status': ambiguous ? 'unknown' : 'failed', 'fb.error': text.slice(0, 300), 'fb.at': now() }, { ifFb: 'posting' });
      return { posted: false, reason: ambiguous ? 'unknown' : 'failed' };
    }
    const postId = oneLine(result?.id, 120);
    const done = { 'fb.status': 'posted', 'fb.postId': postId, 'fb.postUrl': httpUrlOrEmpty(result?.url, 300), 'fb.at': now() };
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try { await store.update(id, done, { unset: ['fb.error'] }); return { posted: true }; } catch { /* retry once, then fall through */ }
    }
    // The post exists but we could not record it: keep the id, never show it as "failed" (that would invite a duplicate post).
    logger.error?.(`[news] facebook post ${postId} was created but could not be saved for item ${id}`);
    await safeUpdate(id, { 'fb.status': 'unknown', 'fb.postId': postId, 'fb.error': 'Facebook руу нийтэлсэн боловч төлөвийг хадгалж чадсангүй. Facebook дээр шалгана уу.', 'fb.at': now() });
    return { posted: true, reason: 'unsaved' };
  }

  async function publish(id, user) {
    await transition(id, 'published', user);
    const facebook = await postToFacebook(id);
    return { item: await store.get(id), facebook };
  }

  const needsCheck = fb => fb?.status === 'unknown' || (fb?.status === 'posting' && now().getTime() - new Date(fb.at || 0).getTime() > STALE_POSTING_MS);

  async function retryFacebook(id) {
    const item = await mustGet(id);
    if (item.status !== 'published') throw new NewsError(409, 'Зөвхөн нийтлэгдсэн мэдээг Facebook руу нийтэлнэ.', 'NOT_PUBLISHED');
    if (item.fb?.status === 'posted') throw new NewsError(409, 'Facebook руу аль хэдийн нийтэлсэн байна.', 'ALREADY_POSTED');
    if (needsCheck(item.fb)) throw new NewsError(409, 'Пост Facebook дээр гарсан эсэх тодорхойгүй. Эхлээд Facebook Page дээрээ шалгаад, доорх "Гарсан" эсвэл "Гараагүй" сонголтыг хийнэ үү.', 'NEEDS_CHECK');
    if (item.fb?.status === 'posting') throw new NewsError(409, 'Нийтэлж байна. Түр хүлээнэ үү.', 'IN_PROGRESS');
    const settings = await getSettings();
    if (!(settings.fbAutoPost && fbEnvOn())) throw new NewsError(409, 'Facebook автомат нийтлэл идэвхгүй байна (тохиргоо болон NEWS_FB_AUTOPOST хоёулаа асаалттай байх ёстой).', 'FB_DISABLED');
    const facebook = await postToFacebook(id);
    return { item: await store.get(id), facebook };
  }

  // Admin decision after checking the Page: 'posted' (it is there) or 'failed' (it is not; allows the normal retry, accepting duplicate risk).
  async function resolveFacebook(id, action) {
    const item = await mustGet(id);
    if (item.status !== 'published') throw new NewsError(409, 'Зөвхөн нийтлэгдсэн мэдээнд хамаарна.', 'NOT_PUBLISHED');
    if (!needsCheck(item.fb)) throw new NewsError(409, 'Энэ постыг гараар баталгаажуулах шаардлагагүй.', 'NOT_AMBIGUOUS');
    let updated;
    if (action === 'posted') updated = await store.update(id, { 'fb.status': 'posted', 'fb.at': now() }, { ifFb: ['unknown', 'posting'], unset: ['fb.error'] });
    else if (action === 'failed') updated = await store.update(id, { 'fb.status': 'failed', 'fb.error': 'Админ Facebook дээр гараагүй гэж тэмдэглэсэн. Дахин оролдвол давхар пост гарч болзошгүй.', 'fb.at': now() }, { ifFb: ['unknown', 'posting'] });
    else throw new NewsError(400, 'Үйлдэл буруу байна.');
    if (!updated) throw new NewsError(409, 'Төлөв өөрчлөгдсөн байна. Дахин ачаална уу.', 'CONFLICT');
    return { item: updated };
  }

  // External news keep a tombstone (URL only) so the next fetch does not resurrect them; education drafts are removed.
  async function remove(id) {
    const item = await mustGet(id);
    if (item.sourceUrl) {
      await store.update(id, { status: 'ignored', note: 'deleted', title: '', summary: '', body: '' }, { unset: ['slug', 'imageUrl', 'imageCredit', 'publishedAt', 'publishedBy', 'matchedTopics', 'fb'] });
    } else await store.remove(id);
    return { id };
  }

  async function adminList({ status, type, page = 1, limit = 30 }) {
    const safeLimit = Math.min(Math.max(Number.parseInt(limit, 10) || 30, 1), 100);
    const skip = (Math.max(Number.parseInt(page, 10) || 1, 1) - 1) * safeLimit;
    const [rows, counts] = await Promise.all([store.list({ status: status === 'filtered' ? 'ignored' : status, type, limit: safeLimit + 1, skip }), store.counts()]);
    return { items: rows.slice(0, safeLimit), page: Math.max(Number.parseInt(page, 10) || 1, 1), hasMore: rows.length > safeLimit, counts: { pending: counts.pending || 0, published: counts.published || 0, rejected: counts.rejected || 0 } };
  }

  // ---------- public ----------
  const DEFAULT_IMAGE_CREDIT = 'Эх сурвалж';
  const publicShape = (item, { detail = false } = {}) => {
    const education = item.type === 'education';
    return {
      id: String(item.id), slug: item.slug, type: item.type, title: item.title, summary: item.summary, category: item.category || 'Бусад',
      sourceName: education ? 'Солонго Капитал' : item.sourceName || '', sourceUrl: education ? '' : httpUrlOrEmpty(item.sourceUrl), imageUrl: httpsUrlOrEmpty(item.imageUrl),
      imageCredit: item.imageUrl ? (item.imageCredit || (education ? '' : DEFAULT_IMAGE_CREDIT)) : '', publishedAt: item.publishedAt || item.createdAt || null,
      ...(detail ? { body: education ? item.body || '' : '', disclaimer: education ? EDUCATION_DISCLAIMER : '' } : {}),
    };
  };
  const companyShape = (post, { detail = false } = {}) => {
    const text = cleanText(post.contentSnippet, 20000);
    const id = `c-${String(post._id)}`;
    return {
      id, slug: id, type: 'company', title: oneLine(post.title, 200), summary: oneLine(text, 240), category: 'Компанийн мэдээ', sourceName: 'Солонго Капитал', sourceUrl: '',
      imageUrl: httpsUrlOrEmpty(post.imageUrl), imageCredit: '', publishedAt: post.pubDate || null, ...(detail ? { body: text, disclaimer: '' } : {}),
    };
  };
  const byDate = (a, b) => new Date(b.publishedAt || 0) - new Date(a.publishedAt || 0);

  async function publicList({ limit = 30, type } = {}) {
    const max = Math.min(Math.max(Number.parseInt(limit, 10) || 30, 1), 60);
    const wanted = ['news', 'education', 'company'].includes(type) ? type : null;
    const [items, posts] = await Promise.all([
      wanted === 'company' ? [] : store.publicList({ limit: max, type: wanted || undefined }),
      !wanted || wanted === 'company' ? Promise.resolve(getCompanyPosts(max)).catch(() => []) : [],
    ]);
    const merged = [...items.filter(item => item.slug && item.title).map(item => publicShape(item)), ...(Array.isArray(posts) ? posts : []).filter(post => post?.title).map(post => companyShape(post))];
    return merged.sort(byDate).slice(0, max);
  }

  async function publicDetail(slug) {
    const value = String(slug || '');
    const company = /^c-([a-f0-9]{24})$/.exec(value);
    if (company) { const post = await getCompanyPost(company[1]); return post?.title ? companyShape(post, { detail: true }) : null; }
    if (!/^[a-z0-9][a-z0-9-]{0,119}$/.test(value)) return null;
    const item = await store.publicBySlug(value);
    return item?.title ? publicShape(item, { detail: true }) : null;
  }

  return {
    isFetching: () => fetchRunning, lastFetch: () => lastFetch,
    getSettings, saveSettings, capabilities, claimRun, runFetch, generateEducation, runEducationSchedule,
    updateItem, transition, publish, retryFacebook, resolveFacebook, remove, adminList, getItem: mustGet, postToFacebook, publicList, publicDetail,
  };
}
