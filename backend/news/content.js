// "Солонго News": pure helpers — topic matching, URL normalisation, list/article HTML extraction, text sanitising.
import * as cheerio from 'cheerio';

// ---------- text ----------
// Plain text only: strip control chars and anything that looks like markup. The UI renders it as text anyway.
// Every regex below runs on input that was length-capped first and uses only linear patterns (no `x*\n` style backtracking).
export function cleanText(value, max = 20000) {
  return String(value ?? '').slice(0, Math.max(0, max) * 2)
    .replace(/<[^<>]*>/g, ' ')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u2028\u2029\uFEFF]/g, '')
    .replace(/[ \t\u00A0]+/g, ' ')
    .split('\n').map(line => line.trim()).join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max);
}
export const oneLine = (value, max) => cleanText(value, max * 2).replace(/\s+/g, ' ').trim().slice(0, max);

// ---------- topics ----------
const escapeRegExp = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Matching is at a word start and case-insensitive. Keywords of 4 letters or fewer must be a whole word or carry a Mongolian case
// suffix ("зээл" -> "зээлийн", "хүү" -> "хүүгийн"), so "хүү" does not hit "хүүхэд". Longer keywords match as a word prefix.
const SHORT_SUFFIX = '(?:ийн|ын|ний|ны|ийг|ыг|ийх|гийн|гээс|гээр|гийг|ээс|оос|өөс|аас|ээр|оор|өөр|аар|тэй|той|тай|д|т|г|ж|н)';
export function matchTopics(text, topics) {
  const haystack = String(text || '').toLowerCase();
  if (!haystack) return [];
  const hits = [];
  for (const topic of Array.isArray(topics) ? topics : []) {
    const keyword = String(topic || '').trim().toLowerCase();
    if (keyword.length < 3) continue;
    const body = escapeRegExp(keyword).replace(/\s+/g, String.raw`\s+`);
    const tail = keyword.length <= 4 ? String.raw`(?:(?![\p{L}\p{N}])|${SHORT_SUFFIX}(?![\p{L}\p{N}]))` : '';
    if (new RegExp(String.raw`(?<![\p{L}\p{N}])${body}${tail}`, 'u').test(haystack)) hits.push(topic);
  }
  return hits;
}

// Candidate rule: the title hits at least one topic, or the body text hits at least two different topics.
export function isCandidate({ title, text, topics }) {
  const titleHits = matchTopics(title, topics);
  if (titleHits.length) return { ok: true, topics: titleHits };
  const bodyHits = matchTopics(String(text || '').slice(0, 6000), topics);
  return bodyHits.length >= 2 ? { ok: true, topics: bodyHits } : { ok: false, topics: [] };
}

// ---------- urls ----------
const TRACKING = /^(utm_|fbclid$|gclid$|mc_|ref$|source$)/i;
export function normalizeUrl(input) {
  try {
    const url = new URL(String(input));
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    url.hash = '';
    url.hostname = url.hostname.toLowerCase();
    for (const key of [...url.searchParams.keys()]) if (TRACKING.test(key)) url.searchParams.delete(key);
    url.searchParams.sort();
    if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/, '');
    return url.href.length <= 500 ? url.href : '';
  } catch { return ''; }
}

export const httpUrlOrEmpty = (value, max = 500) => {
  try {
    const url = new URL(String(value || ''));
    return (url.protocol === 'http:' || url.protocol === 'https:') && !url.username && !url.password && url.href.length <= max ? url.href : '';
  } catch { return ''; }
};
// Images are hot-linked into https pages, so only https is accepted.
export const httpsUrlOrEmpty = (value, max = 500) => {
  const url = httpUrlOrEmpty(value, max);
  return url.startsWith('https://') ? url : '';
};

const SKIP_EXT = /\.(jpe?g|png|gif|webp|svg|pdf|docx?|xlsx?|pptx?|zip|rar|mp[34]|css|js|ico)(\?|$)/i;

// ---------- list pages ----------
// -> [{ url, title }]. `selector` (optional) picks anchors (or elements containing an anchor); without it every anchor with a long title qualifies.
// Admin-supplied "article path" pattern (matched against the URL path only, max 300 chars). null = no pattern / invalid pattern.
export function compilePathPattern(pattern) {
  const text = String(pattern || '').trim();
  if (!text || text.length > 80) return null;
  try { return new RegExp(text); } catch { return null; }
}

// `pathPattern` (RegExp): only URLs whose path matches count as articles (keeps service/contact/about pages out).
export function extractLinks(html, baseUrl, { selector = '', allowedHosts, pathPattern = null, max = 40 } = {}) {
  const $ = cheerio.load(String(html || ''));
  const base = normalizeUrl(baseUrl);
  const found = new Map();
  const consider = (anchor, requireLongTitle) => {
    const href = $(anchor).attr('href');
    if (!href || /^(#|mailto:|tel:|javascript:)/i.test(href.trim())) return;
    let absolute;
    try { absolute = new URL(href.trim(), baseUrl).href; } catch { return; }
    const url = normalizeUrl(absolute);
    if (!url || url === base || SKIP_EXT.test(url)) return;
    if (allowedHosts && !allowedHosts.has(new URL(url).hostname.toLowerCase())) return;
    if (pathPattern && !pathPattern.test(new URL(url).pathname.slice(0, 300))) return;
    const heading = $(anchor).find('h1,h2,h3,h4,h5').first().text();
    const title = oneLine(heading || $(anchor).text(), 300);
    if (requireLongTitle ? title.length <= 30 : title.length < 8) return;
    if (!found.has(url)) found.set(url, { url, title });
  };
  const trimmed = String(selector || '').trim();
  if (trimmed) {
    let nodes = [];
    try { nodes = $(trimmed).toArray(); } catch { nodes = []; }
    for (const node of nodes) {
      if (node.tagName === 'a') consider(node, false);
      else $(node).find('a[href]').first().each((_, anchor) => consider(anchor, false));
    }
  } else {
    $('a[href]').each((_, anchor) => consider(anchor, true));
  }
  return [...found.values()].slice(0, max);
}

// ---------- article pages ----------
const parseDate = value => {
  const raw = String(value || '').trim();
  if (!raw) return null;
  const date = new Date(raw);
  const time = date.getTime();
  const now = Date.now();
  if (!Number.isFinite(time) || time > now + 36 * 3600 * 1000 || time < now - 20 * 365 * 86400000) return null;
  return date;
};

// -> { title, text, imageUrl, publishedAt }
export function extractArticle(html, pageUrl) {
  const $ = cheerio.load(String(html || ''));
  const meta = name => $(`meta[property="${name}"], meta[name="${name}"]`).first().attr('content') || '';
  const title = oneLine(meta('og:title') || $('h1').first().text() || $('title').first().text(), 200);
  let image = '';
  const og = meta('og:image') || meta('twitter:image');
  if (og) { try { image = httpsUrlOrEmpty(new URL(og.slice(0, 600), pageUrl).href, 500); } catch { image = ''; } }

  let publishedAt = parseDate(meta('article:published_time') || meta('og:article:published_time') || meta('datePublished'));
  if (!publishedAt) publishedAt = parseDate($('time[datetime]').first().attr('datetime'));
  if (!publishedAt) {
    for (const node of $('script[type="application/ld+json"]').toArray().slice(0, 5)) {
      try {
        const data = JSON.parse($(node).contents().text());
        const found = [].concat(data, data?.['@graph'] || []).map(entry => entry?.datePublished).find(Boolean);
        publishedAt = parseDate(found);
        if (publishedAt) break;
      } catch { /* ignore broken JSON-LD */ }
    }
  }
  if (!publishedAt) publishedAt = parseDate($('.news-date, .date, .post-date, .entry-date, time').first().text().slice(0, 120).replace(/\s+/g, ' ').trim().replace(/^(\d{4})\s*оны\s*(\d{1,2})\s*сарын\s*(\d{1,2}).*$/u, '$1-$2-$3'));

  $('script, style, noscript, nav, header, footer, aside, form, iframe, svg, .menu, .sidebar, .share, .related').remove();
  const root = ['article', 'main', '[role="main"]', '.post-content', '.news-content', '.entry-content', '.content'].map(sel => $(sel).first()).find(node => node.length && node.text().trim().length > 200);
  const scope = root || $('body');
  const parts = scope.find('p, h2, h3, li').toArray().map(node => oneLine($(node).text(), 1200)).filter(part => part.length > 25);
  const text = cleanText((parts.length ? parts.join('\n') : scope.text()), 12000);
  return { title, text, imageUrl: image, publishedAt };
}

// ---------- slug ----------
const CYR = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'j', з: 'z', и: 'i', й: 'i', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', ө: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ү: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sh', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya' };
export function slugify(title, suffix = '') {
  const base = String(title || '').toLowerCase().split('').map(char => (CYR[char] !== undefined ? CYR[char] : char)).join('')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
  return [base || 'news', suffix].filter(Boolean).join('-');
}
