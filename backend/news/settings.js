// "Солонго News": settings stored in SiteConfig `news_settings` (admin editable).
import { compilePathPattern, httpUrlOrEmpty, oneLine } from './content.js';
import { assertSafeUrl } from './safeFetch.js';

export const NEWS_SETTINGS_KEY = 'news_settings';
export const MAX_SOURCES = 20;
export const MAX_TOPICS = 60;
export const MAX_EDU_TOPICS = 40;
const ID_RE = /^[a-z0-9][a-z0-9_-]{0,39}$/;

export const CATEGORIES = Object.freeze(['Зээл', 'Хөрөнгийн зах зээл', 'Мөнгөний бодлого', 'Зохицуулалт', 'Эдийн засаг', 'Санхүүгийн боловсрол', 'Бусад']);
export const EDUCATION_CATEGORY = 'Санхүүгийн боловсрол';

// Real list pages and selectors were checked with read-only GETs. FRC (Angular) and Tavan Bogd Capital (client-rendered) ship no
// article links in their HTML, so they start disabled until an admin configures a usable list URL/selector.
export const DEFAULT_SOURCES = Object.freeze([
  { id: 'ikon', name: 'Ikon', url: 'https://ikon.mn/l/2', linkSelector: '', articlePattern: '^/n/', enabled: true },
  { id: 'golomt-capital', name: 'Голомт Капитал', url: 'https://golomtcapital.com/news', linkSelector: '', articlePattern: String.raw`^/\d+[a-z]$`, enabled: true },
  { id: 'tavanbogd-capital', name: 'Таван Богд Капитал', url: 'https://tavanbogdcapital.com/news/c/662', linkSelector: '', enabled: false },
  { id: 'tdb-securities', name: 'ТДБ Секьюритис', url: 'https://www.tdbsecurities.mn/page/latest-news', linkSelector: 'a[href*="/article/"]', articlePattern: '^/article/', enabled: true },
  { id: 'mongolbank', name: 'Монголбанк', url: 'https://www.mongolbank.mn/mn/', linkSelector: 'a[href^="/mn/r/"]:not(.dropdown-item)', articlePattern: String.raw`^/mn/r/\d+$`, enabled: true },
  { id: 'mse', name: 'Монголын хөрөнгийн бирж', url: 'https://mse.mn/news', linkSelector: 'a[href^="/news/"]', articlePattern: '^/news/[^/]+$', enabled: true },
  { id: 'frc', name: 'Санхүүгийн зохицуулах хороо', url: 'https://frc.mn/', linkSelector: '', enabled: false },
].map(item => Object.freeze(item)));

export const DEFAULT_TOPICS = Object.freeze([
  'зээл', 'зээлийн хүү', 'бодлогын хүү', 'хадгаламж', 'бонд', 'хөрөнгийн зах зээл', 'хувьцаа', 'үнэт цаас', 'хөрөнгө оруулалт',
  'санхүүгийн боловсрол', 'санхүүгийн мэдлэг', 'ББСБ', 'инфляц', 'итгэлцэл', 'санхүүгийн зохицуулах', 'төгрөгийн ханш', 'банкны салбар',
]);

export const DEFAULT_EDUCATION_TOPICS = Object.freeze([
  'Зээл авахаас өмнө юу анхаарах вэ', 'Зээлийн жилийн бодит өртөг гэж юу вэ', 'Өр орлогын харьцаа гэж юу вэ', 'Хадгаламж ба хөрөнгө оруулалтын ялгаа',
  'Бонд гэж юу вэ, хэрхэн ажилладаг вэ', 'Гэрийн төсвөө хэрхэн төлөвлөх вэ', 'Зээлийн түүх, зээлийн оноо яагаад чухал вэ', 'Санхүүгийн залилангаас хэрхэн сэргийлэх вэ',
]);

export const DEFAULT_SETTINGS = Object.freeze({
  fetchEnabled: true,
  fbAutoPost: false,
  sources: DEFAULT_SOURCES,
  topics: DEFAULT_TOPICS,
  education: Object.freeze({ enabled: false, perWeek: 2, topics: DEFAULT_EDUCATION_TOPICS }),
});

export const defaultSettings = () => ({
  fetchEnabled: true,
  fbAutoPost: false,
  sources: DEFAULT_SOURCES.map(source => ({ ...source })),
  topics: [...DEFAULT_TOPICS],
  education: { enabled: false, perWeek: 2, topics: [...DEFAULT_EDUCATION_TOPICS] },
});

const isObject = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const keysOk = (value, allowed) => Object.keys(value).every(key => allowed.includes(key));

function cleanList(input, { max, minLen, maxLen, label }) {
  if (!Array.isArray(input)) return { error: `${label}: жагсаалт буруу байна.` };
  if (input.length > max) return { error: `${label}: хамгийн ихдээ ${max} зүйл байна.` };
  const seen = new Set();
  const out = [];
  for (const raw of input) {
    if (typeof raw !== 'string') return { error: `${label}: утга буруу байна.` };
    const value = oneLine(raw, maxLen + 1);
    if (!value) continue;
    if (value.length < minLen) return { error: `${label}: "${value.slice(0, 20)}" хэт богино (хамгийн багадаа ${minLen} тэмдэгт).` };
    if (value.length > maxLen) return { error: `${label}: "${value.slice(0, 20)}…" ${maxLen} тэмдэгтээс хэтэрнэ.` };
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(value);
  }
  return { value: out };
}

export function validateSource(input, index) {
  const label = `Эх сурвалж #${index + 1}`;
  if (!isObject(input) || !keysOk(input, ['id', 'name', 'url', 'linkSelector', 'articlePattern', 'enabled'])) return { error: `${label}: зөвшөөрөгдөөгүй талбар байна.` };
  const id = typeof input.id === 'string' ? input.id.trim().toLowerCase() : '';
  const name = oneLine(input.name, 61);
  const url = httpUrlOrEmpty(typeof input.url === 'string' ? input.url.trim() : '', 300);
  const selector = oneLine(input.linkSelector ?? '', 101);
  const pattern = oneLine(input.articlePattern ?? '', 81);
  if (!ID_RE.test(id)) return { error: `${label}: ID буруу байна.` };
  if (!name || name.length > 60) return { error: `${label}: нэр 1–60 тэмдэгт байна.` };
  if (!url) return { error: `${label}: хаяг http(s):// эхэлсэн, 300 тэмдэгтээс хэтрэхгүй байна.` };
  try { assertSafeUrl(url); } catch (error) { return { error: `${label}: ${error.message}` }; } // no localhost / private IP / odd ports at save time
  if (selector.length > 100) return { error: `${label}: CSS сонгогч 100 тэмдэгтээс хэтрэхгүй.` };
  if (pattern.length > 80 || (pattern && !compilePathPattern(pattern))) return { error: `${label}: нийтлэлийн замын загвар буруу (хамгийн ихдээ 80 тэмдэгт, зөв regex байх ёстой).` };
  if (typeof input.enabled !== 'boolean') return { error: `${label}: идэвхтэй эсэх талбар буруу байна.` };
  return { value: { id, name, url, linkSelector: selector, articlePattern: pattern, enabled: input.enabled } };
}

// Strict validation for PUT -> { value } | { error }.
export function validateSettings(input) {
  if (!isObject(input) || !keysOk(input, ['fetchEnabled', 'fbAutoPost', 'sources', 'topics', 'education'])) return { error: 'Хүсэлт буруу байна.' };
  if (typeof input.fetchEnabled !== 'boolean' || typeof input.fbAutoPost !== 'boolean') return { error: 'Асаах/унтраах утга буруу байна.' };
  if (!Array.isArray(input.sources) || input.sources.length > MAX_SOURCES) return { error: `Эх сурвалж хамгийн ихдээ ${MAX_SOURCES} байна.` };
  const ids = new Set(); const urls = new Set();
  const sources = [];
  for (let index = 0; index < input.sources.length; index += 1) {
    const checked = validateSource(input.sources[index], index);
    if (checked.error) return checked;
    if (ids.has(checked.value.id)) return { error: `Эх сурвалж #${index + 1}: ID давхардсан байна.` };
    if (urls.has(checked.value.url)) return { error: `Эх сурвалж #${index + 1}: хаяг давхардсан байна.` };
    ids.add(checked.value.id); urls.add(checked.value.url);
    sources.push(checked.value);
  }
  const topics = cleanList(input.topics, { max: MAX_TOPICS, minLen: 3, maxLen: 40, label: 'Түлхүүр үг' });
  if (topics.error) return topics;
  if (!isObject(input.education) || !keysOk(input.education, ['enabled', 'perWeek', 'topics']) || typeof input.education.enabled !== 'boolean') return { error: 'Боловсролын тохиргоо буруу байна.' };
  const perWeek = input.education.perWeek;
  if (!Number.isInteger(perWeek) || perWeek < 0 || perWeek > 7) return { error: 'Долоо хоногт 0–7 нийтлэл байна.' };
  const eduTopics = cleanList(input.education.topics, { max: MAX_EDU_TOPICS, minLen: 5, maxLen: 120, label: 'Боловсролын сэдэв' });
  if (eduTopics.error) return eduTopics;
  return { value: { fetchEnabled: input.fetchEnabled, fbAutoPost: input.fbAutoPost, sources, topics: topics.value, education: { enabled: input.education.enabled, perWeek, topics: eduTopics.value } } };
}

// Stored value -> valid settings; absent/corrupt parts fall back to defaults so the scheduler never crashes on bad data.
export function normalizeStoredSettings(stored) {
  const defaults = defaultSettings();
  if (!isObject(stored)) return defaults;
  const sources = [];
  const seen = new Set();
  for (const [index, source] of (Array.isArray(stored.sources) ? stored.sources : []).slice(0, MAX_SOURCES).entries()) {
    const checked = validateSource(source, index);
    if (checked.value && !seen.has(checked.value.id)) { seen.add(checked.value.id); sources.push(checked.value); }
  }
  const topics = cleanList(Array.isArray(stored.topics) ? stored.topics : [], { max: MAX_TOPICS, minLen: 0, maxLen: 40, label: '' }).value;
  const edu = isObject(stored.education) ? stored.education : {};
  const eduTopics = cleanList(Array.isArray(edu.topics) ? edu.topics : [], { max: MAX_EDU_TOPICS, minLen: 0, maxLen: 120, label: '' }).value;
  return {
    fetchEnabled: stored.fetchEnabled !== false,
    fbAutoPost: stored.fbAutoPost === true,
    sources: Array.isArray(stored.sources) ? sources : defaults.sources,
    topics: Array.isArray(stored.topics) ? topics : defaults.topics,
    education: {
      enabled: edu.enabled === true,
      perWeek: Number.isInteger(edu.perWeek) && edu.perWeek >= 0 && edu.perWeek <= 7 ? edu.perWeek : 2,
      topics: Array.isArray(edu.topics) ? eduTopics : defaults.education.topics,
    },
  };
}
