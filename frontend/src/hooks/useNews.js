import { useEffect, useState } from 'react';
import axios from 'axios';

// "Мэдээ, мэдээлэл" = published items only: AI-summarised external news and financial-literacy articles that an admin approved
// (GET /api/news/public), plus SCM's own posts. One shared request per page load so the nav, dock, home section and /news page agree.
export const API_BASE = import.meta.env.VITE_API_URL || (window.location.hostname === 'localhost' ? 'http://localhost:5000' : 'https://scm-okjs.onrender.com');
const NEWS_URL = `${API_BASE}/api/news/public?limit=60`;
const LEGACY_URL = `${API_BASE}/api/blogs?isCustom=true`; // older API deployments without /api/news/public
let shared = null;

const text = (value, max) => (typeof value === 'string' ? value.slice(0, max) : '');
const httpUrl = value => (typeof value === 'string' && /^https?:\/\//i.test(value) ? value : '');
const httpsUrl = value => (typeof value === 'string' && /^https:\/\//i.test(value) ? value : ''); // hot-linked images: https only

// Defensive shape: the UI only renders plain text and http(s) links from the API.
export const normalizeNewsItem = item => {
  if (!item || typeof item !== 'object' || !item.title || !item.slug) return null;
  return {
    id: text(String(item.id ?? item.slug), 60), slug: text(item.slug, 120), type: ['news', 'education', 'company'].includes(item.type) ? item.type : 'company',
    title: text(item.title, 300), summary: text(item.summary, 2000), body: text(item.body, 25000), disclaimer: text(item.disclaimer, 1000), category: text(item.category, 60),
    sourceName: text(item.sourceName, 80), sourceUrl: httpUrl(item.sourceUrl), imageUrl: httpsUrl(item.imageUrl), imageCredit: text(item.imageCredit, 120),
    publishedAt: typeof item.publishedAt === 'string' ? item.publishedAt : null,
  };
};

const fromLegacy = blog => (blog && blog.title && blog._id ? normalizeNewsItem({
  id: `c-${blog._id}`, slug: `c-${blog._id}`, type: 'company', title: blog.title, summary: String(blog.contentSnippet || '').slice(0, 240), body: blog.contentSnippet,
  category: 'Компанийн мэдээ', sourceName: 'Солонго Капитал', imageUrl: blog.imageUrl, publishedAt: blog.pubDate,
}) : null);

// DEV-ONLY preview: `npm run dev` + `?newsPreview=1` (remembered in sessionStorage) shows sample items. `import.meta.env.DEV` is a build-time
// constant, so in production builds this whole branch (and the dynamically imported fixture) is removed.
const previewActive = () => {
  if (!import.meta.env.DEV) return false;
  try {
    if (new URLSearchParams(window.location.search).get('newsPreview') === '1') sessionStorage.setItem('newsPreview', '1');
    return sessionStorage.getItem('newsPreview') === '1';
  } catch { return false; }
};
const loadPreview = async () => (import.meta.env.DEV ? (await import('./newsPreviewFixture.dev.js')).PREVIEW_NEWS.map(normalizeNewsItem).filter(Boolean) : []);

const load = (force = false) => {
  if (!shared || force) {
    if (previewActive()) { shared = loadPreview().then(posts => ({ status: 'done', posts })); return shared; }
    shared = axios.get(NEWS_URL, { timeout: 15000 })
      .then(response => ({ status: 'done', posts: (Array.isArray(response.data?.items) ? response.data.items : []).map(normalizeNewsItem).filter(Boolean) }))
      .catch(() => axios.get(LEGACY_URL, { timeout: 15000 })
        .then(response => ({ status: 'done', posts: (Array.isArray(response.data) ? response.data : []).filter(post => post?.isCustom !== false).map(fromLegacy).filter(Boolean) }))
        .catch(() => ({ status: 'error', posts: [] })));
  }
  return shared;
};

// -> { status: 'done', item } | { status: 'notfound' } | { status: 'error' }
export async function fetchNewsDetail(slug) {
  if (previewActive()) {
    const item = (await loadPreview()).find(post => post.slug === slug);
    return item ? { status: 'done', item } : { status: 'notfound' };
  }
  try {
    const response = await axios.get(`${API_BASE}/api/news/public/${encodeURIComponent(slug)}`, { timeout: 15000 });
    const item = normalizeNewsItem(response.data?.item);
    return item ? { status: 'done', item } : { status: 'notfound' };
  } catch (error) {
    return error?.response?.status === 404 ? { status: 'notfound' } : { status: 'error' };
  }
}

export function useNews() {
  const [state, setState] = useState({ status: 'loading', posts: [] });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    load(attempt > 0).then(result => { if (alive) setState(result); });
    return () => { alive = false; };
  }, [attempt]);
  const retry = () => { setState({ status: 'loading', posts: [] }); setAttempt(value => value + 1); };
  return { ...state, retry };
}
