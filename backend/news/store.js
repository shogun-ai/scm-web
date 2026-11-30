// "Солонго News": persistence (collection `news_items`). The service talks to this small interface only,
// so tests run against memoryStore.js and never need MongoDB.
import mongoose from 'mongoose';

export const STATUSES = Object.freeze(['pending', 'published', 'rejected', 'ignored']);
export const TYPES = Object.freeze(['news', 'education']);
export const MAX_RETRIES = 3; // transient/validation failures are retried this many times, then the URL stays ignored
export const FB_STATUSES = Object.freeze(['none', 'posting', 'posted', 'failed', 'skipped', 'unknown']);

export function defineNewsItemModel(connection = mongoose) {
  if (connection.models.NewsItem) return connection.models.NewsItem;
  const schema = new connection.Schema({
    type: { type: String, enum: TYPES, default: 'news', index: true },
    status: { type: String, enum: STATUSES, default: 'pending', index: true },
    title: { type: String, default: '', maxlength: 300 },
    summary: { type: String, default: '', maxlength: 2000 },
    body: { type: String, default: '', maxlength: 20000 },
    category: { type: String, default: 'Бусад', maxlength: 60 },
    slug: { type: String, maxlength: 120 },
    sourceName: { type: String, maxlength: 80 },
    sourceUrl: { type: String, maxlength: 500 },
    sourcePublishedAt: { type: Date },
    imageUrl: { type: String, maxlength: 500 },
    imageCredit: { type: String, maxlength: 120 },
    topic: { type: String, maxlength: 160 },
    matchedTopics: { type: [String], default: undefined },
    aiModel: { type: String, maxlength: 60 },
    note: { type: String, maxlength: 200 },
    relevance: { type: Number, min: 0, max: 10 }, // AI relevance score for SCM's audience (admin only)
    reason: { type: String, maxlength: 300 }, // why an item was filtered/rejected (admin diagnostics only, never public)
    attempts: { type: Number, default: 0 },
    retryAt: { type: Date },
    publishedAt: { type: Date },
    publishedBy: { type: String, maxlength: 80 },
    fb: {
      status: { type: String, enum: FB_STATUSES, default: 'none' },
      postId: { type: String, maxlength: 120 },
      postUrl: { type: String, maxlength: 300 },
      error: { type: String, maxlength: 300 },
      attempts: { type: Number, default: 0 },
      at: { type: Date },
    },
  }, { timestamps: true, collection: 'news_items' });
  schema.index({ sourceUrl: 1 }, { unique: true, partialFilterExpression: { sourceUrl: { $type: 'string' } } });
  schema.index({ slug: 1 }, { unique: true, partialFilterExpression: { slug: { $type: 'string' } } });
  schema.index({ status: 1, publishedAt: -1 });
  return connection.model('NewsItem', schema);
}

const plain = doc => {
  if (!doc) return null;
  const { _id, __v, ...rest } = doc;
  return { id: String(_id), ...rest, fb: { status: 'none', attempts: 0, ...(rest.fb || {}) } };
};
const duplicate = error => error?.code === 11000;
export class DuplicateError extends Error { constructor() { super('duplicate'); this.name = 'DuplicateError'; } }

export function createMongoStore(NewsItem) {
  return {
    isValidId: id => typeof id === 'string' && mongoose.isValidObjectId(id) && String(new mongoose.Types.ObjectId(id)) === id,
    // URLs that must not be fetched again. A tombstone with a due retry (retryAt passed, attempts < MAX_RETRIES) is NOT blocked.
    async existingUrls(urls, now = new Date()) {
      if (!urls.length) return new Set();
      const rows = await NewsItem.find({ sourceUrl: { $in: urls }, $nor: [{ status: 'ignored', retryAt: { $lte: now }, attempts: { $lt: MAX_RETRIES } }] }).select('sourceUrl').lean();
      return new Set(rows.map(row => row.sourceUrl));
    },
    async findByUrl(url) { return plain(await NewsItem.findOne({ sourceUrl: url }).lean()); },
    async insert(doc) {
      try { return plain((await NewsItem.create(doc)).toObject()); } catch (error) { if (duplicate(error)) throw new DuplicateError(); throw error; }
    },
    async get(id) { return plain(await NewsItem.findById(id).lean()); },
    // `patch` is a flat $set map (dotted keys allowed); `unset` an array of keys; `ifStatus` makes the update conditional (atomic transition).
    async update(id, patch, { ifStatus, ifFb, unset } = {}) {
      const filter = { _id: id, ...(ifStatus ? { status: Array.isArray(ifStatus) ? { $in: ifStatus } : ifStatus } : {}), ...(ifFb ? { 'fb.status': { $in: [].concat(ifFb) } } : {}) };
      const update = { $set: patch };
      if (unset?.length) update.$unset = Object.fromEntries(unset.map(key => [key, 1]));
      try { return plain(await NewsItem.findOneAndUpdate(filter, update, { new: true, runValidators: true }).lean()); } catch (error) { if (duplicate(error)) throw new DuplicateError(); throw error; }
    },
    async claimFacebook(id) {
      return plain(await NewsItem.findOneAndUpdate(
        { _id: id, status: 'published', $or: [{ 'fb.status': { $in: ['none', 'failed', 'skipped'] } }, { 'fb.status': { $exists: false } }] },
        { $set: { 'fb.status': 'posting', 'fb.at': new Date() }, $inc: { 'fb.attempts': 1 } }, { new: true },
      ).lean());
    },
    async remove(id) { return Boolean((await NewsItem.deleteOne({ _id: id })).deletedCount); },
    async list({ status, type, limit = 50, skip = 0 }) {
      const filter = { status: status || { $ne: 'ignored' }, ...(type ? { type } : {}) };
      const sort = status === 'published' ? { publishedAt: -1 } : { createdAt: -1 };
      return (await NewsItem.find(filter).sort(sort).skip(skip).limit(limit).lean()).map(plain);
    },
    async counts() {
      const rows = await NewsItem.aggregate([{ $match: { status: { $ne: 'ignored' } } }, { $group: { _id: '$status', count: { $sum: 1 } } }]);
      return Object.fromEntries(rows.map(row => [row._id, row.count]));
    },
    async publicList({ limit = 30, type }) {
      const filter = { status: 'published', ...(type ? { type } : {}) };
      return (await NewsItem.find(filter).select('-body -matchedTopics -note -reason -relevance -aiModel -publishedBy -fb -topic -attempts -retryAt').sort({ publishedAt: -1 }).limit(limit).lean()).map(plain);
    },
    async publicBySlug(slug) {
      return plain(await NewsItem.findOne({ status: 'published', slug }).select('-matchedTopics -note -reason -relevance -aiModel -publishedBy -fb -topic -attempts -retryAt').lean());
    },
    async slugExists(slug) { return Boolean(await NewsItem.exists({ slug })); },
    async recentEducation(since) {
      return (await NewsItem.find({ type: 'education', createdAt: { $gte: since } }).select('topic createdAt status').sort({ createdAt: -1 }).limit(200).lean()).map(plain);
    },
    async latestEducationTopics(limit = 60) {
      return (await NewsItem.find({ type: 'education' }).select('topic createdAt').sort({ createdAt: -1 }).limit(limit).lean()).map(plain);
    },
  };
}
