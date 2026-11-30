// "Солонго News": wiring for server.js (model + store + AI + Facebook poster + service) and the cron schedule.
import { createNewsAi } from './ai.js';
import { createFacebookPoster } from './facebook.js';
import { safeFetchText } from './safeFetch.js';
import { createNewsService } from './service.js';
import { createMongoStore, defineNewsItemModel } from './store.js';

export const NEWS_FETCH_CRON = '15 */4 * * *';
export const NEWS_EDUCATION_CRON = '30 10 * * *';
export const NEWS_TIMEZONE = 'Asia/Ulaanbaatar';

export function createNewsModule({ mongoose, SiteConfig, openai, openaiModel, axios, Blog, env = process.env, logger = console }) {
  const NewsItem = defineNewsItemModel(mongoose);
  const store = createMongoStore(NewsItem);
  // A stronger model can be used just for news/education by setting NEWS_OPENAI_MODEL; otherwise OPENAI_MODEL is used.
  const ai = createNewsAi({ openai, model: String(env.NEWS_OPENAI_MODEL || '').trim() || openaiModel });
  const service = createNewsService({
    store, SiteConfig, ai, env, logger, fetchText: safeFetchText, fbPoster: createFacebookPoster({ axios, env }),
    getCompanyPosts: limit => Blog.find({ isCustom: true }).select('title contentSnippet imageUrl pubDate').sort({ pubDate: -1 }).limit(limit).lean(),
    getCompanyPost: id => Blog.findOne({ _id: id, isCustom: true }).select('title contentSnippet imageUrl pubDate').lean(),
  });

  // Never throws into the process; does nothing without OPENAI_API_KEY. Idempotent across instances via SiteConfig claims.
  function startScheduler(cron) {
    if (!ai.available()) { logger.info?.('[news] scheduler disabled: OPENAI_API_KEY missing'); return false; }
    const guard = (name, job) => () => { Promise.resolve().then(job).catch(error => logger.error?.(`[news] ${name} failed: ${String(error?.message || error).slice(0, 120)}`)); };
    cron.schedule(NEWS_FETCH_CRON, guard('fetch', () => service.runFetch()), { timezone: NEWS_TIMEZONE });
    cron.schedule(NEWS_EDUCATION_CRON, guard('education', () => service.runEducationSchedule()), { timezone: NEWS_TIMEZONE });
    // First fetch shortly after boot (the schedule claim keeps restarts from re-running within 3 hours).
    setTimeout(guard('fetch', () => service.runFetch()), 60_000).unref?.();
    return true;
  }

  return { service, store, NewsItem, ai, startScheduler };
}
