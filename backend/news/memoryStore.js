// In-memory implementation of the news store interface (used by tests and local dry runs; never touches MongoDB).
import { DuplicateError, MAX_RETRIES } from './store.js';

const clone = value => (value === undefined ? undefined : structuredClone(value));
const setPath = (target, path, value) => {
  const parts = path.split('.');
  let node = target;
  for (const part of parts.slice(0, -1)) { if (!node[part] || typeof node[part] !== 'object') node[part] = {}; node = node[part]; }
  node[parts.at(-1)] = value;
};
const unsetPath = (target, path) => {
  const parts = path.split('.');
  let node = target;
  for (const part of parts.slice(0, -1)) { node = node?.[part]; if (!node) return; }
  delete node[parts.at(-1)];
};

export function createMemoryStore({ now = () => new Date() } = {}) {
  const rows = new Map();
  let seq = 0;
  const view = row => (row ? { ...clone(row), fb: { status: 'none', attempts: 0, ...(row.fb || {}) } } : null);
  const conflict = (candidate, ignoreId) => [...rows.values()].some(row => row.id !== ignoreId
    && ((candidate.sourceUrl && row.sourceUrl === candidate.sourceUrl) || (candidate.slug && row.slug === candidate.slug)));
  const publicView = (row, withBody = false) => {
    if (!row) return null;
    const { matchedTopics, note, reason, relevance, aiModel, publishedBy, fb, topic, body, attempts, retryAt, ...rest } = view(row);
    void matchedTopics; void note; void reason; void relevance; void aiModel; void publishedBy; void fb; void topic; void attempts; void retryAt;
    return { ...rest, ...(withBody ? { body } : {}), fb: { status: 'none', attempts: 0 } };
  };
  const byDateDesc = key => (a, b) => new Date(b[key] || 0) - new Date(a[key] || 0);

  return {
    rows,
    isValidId: id => typeof id === 'string' && /^m\d+$/.test(id),
    async existingUrls(urls, at = now()) {
      const due = row => row.status === 'ignored' && row.retryAt && new Date(row.retryAt) <= at && (row.attempts || 0) < MAX_RETRIES;
      return new Set(urls.filter(url => [...rows.values()].some(row => row.sourceUrl === url && !due(row))));
    },
    async findByUrl(url) { return view([...rows.values()].find(row => row.sourceUrl === url)); },
    async insert(doc) {
      if (conflict(doc)) throw new DuplicateError();
      seq += 1;
      const at = now();
      const row = { status: 'pending', type: 'news', ...clone(doc), id: `m${seq}`, createdAt: at, updatedAt: at };
      rows.set(row.id, row);
      return view(row);
    },
    async get(id) { return view(rows.get(id)); },
    async update(id, patch, { ifStatus, ifFb, unset } = {}) {
      const row = rows.get(id);
      if (!row) return null;
      if (ifStatus && ![].concat(ifStatus).includes(row.status)) return null;
      if (ifFb && ![].concat(ifFb).includes(row.fb?.status || 'none')) return null;
      const next = clone(row);
      for (const [key, value] of Object.entries(patch)) setPath(next, key, clone(value));
      for (const key of unset || []) unsetPath(next, key);
      if (conflict(next, id)) throw new DuplicateError();
      next.updatedAt = now();
      rows.set(id, next);
      return view(next);
    },
    async claimFacebook(id) {
      const row = rows.get(id);
      if (!row || row.status !== 'published' || !['none', 'failed', 'skipped', undefined].includes(row.fb?.status)) return null;
      row.fb = { ...(row.fb || {}), status: 'posting', at: now(), attempts: (row.fb?.attempts || 0) + 1 };
      return view(row);
    },
    async remove(id) { return rows.delete(id); },
    async list({ status, type, limit = 50, skip = 0 }) {
      return [...rows.values()].filter(row => (status ? row.status === status : row.status !== 'ignored') && (!type || row.type === type))
        .sort(byDateDesc(status === 'published' ? 'publishedAt' : 'createdAt')).slice(skip, skip + limit).map(view);
    },
    async counts() {
      const out = {};
      for (const row of rows.values()) if (row.status !== 'ignored') out[row.status] = (out[row.status] || 0) + 1;
      return out;
    },
    async publicList({ limit = 30, type }) {
      return [...rows.values()].filter(row => row.status === 'published' && (!type || row.type === type)).sort(byDateDesc('publishedAt')).slice(0, limit).map(publicView);
    },
    async publicBySlug(slug) { return publicView([...rows.values()].find(row => row.status === 'published' && row.slug === slug), true); },
    async slugExists(slug) { return [...rows.values()].some(row => row.slug === slug); },
    async recentEducation(since) { return [...rows.values()].filter(row => row.type === 'education' && new Date(row.createdAt) >= since).sort(byDateDesc('createdAt')).map(view); },
    async latestEducationTopics(limit = 60) { return [...rows.values()].filter(row => row.type === 'education').sort(byDateDesc('createdAt')).slice(0, limit).map(view); },
  };
}
