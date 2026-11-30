// "Солонго News": OpenAI writer. The OpenAI client is injected (never created here) so tests use a mock.
// Output is validated deterministically: no verbatim copying of the source, no numbers that are absent from the source.
import { CATEGORIES, EDUCATION_CATEGORY } from './settings.js';
import { cleanText, oneLine } from './content.js';

export class NewsAiError extends Error {
  constructor(code, message) { super(message); this.name = 'NewsAiError'; this.code = code; } // code: 'unavailable' | 'invalid' | 'failed'
}

export const EDUCATION_DISCLAIMER = 'Анхааруулга: Энэ нийтлэл нь зөвхөн мэдээлэл, боловсролын зорилготой бөгөөд хөрөнгө оруулалт, зээл эсвэл санхүүгийн хувийн зөвлөгөө биш болно. Шийдвэр гаргахаасаа өмнө өөрийн нөхцөл байдлаа үнэлж, шаардлагатай бол мэргэжлийн зөвлөгөө авна уу.';

const words = text => String(text || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
export const wordCount = text => words(text).length;

// true when `candidate` repeats `run` or more consecutive words of `source` verbatim.
export function copiesSource(candidate, source, run = 9) {
  // A formatted amount such as 198,984,774,217 is ONE token (otherwise data-heavy exchange reports look like long verbatim runs).
  const tokens = text => String(text || '').slice(0, 200000).toLowerCase().match(/\p{L}+|\d+(?:[.,]\d+)*/gu) || [];
  const a = tokens(candidate); const b = tokens(source);
  if (a.length < run || b.length < run) return false;
  const grams = new Set();
  for (let i = 0; i + run <= b.length; i += 1) grams.add(b.slice(i, i + run).join(' '));
  for (let i = 0; i + run <= a.length; i += 1) if (grams.has(a.slice(i, i + run).join(' '))) return true;
  return false;
}

// Each number is its own token: "2023, 2024" is two numbers (comma + space ends a token); "1,048,821" / "12.5" stay one.
const numbersOf = text => new Set((String(text || '').slice(0, 200000).match(/\d+(?:[.,]\d+)*/g) || []).map(token => token.replace(/\D/g, '')).filter(token => token.length >= 2));
// Numbers (2+ digits, e.g. rates, amounts, years) in the summary must all exist in the source.
export const inventedNumbers = (summary, source) => {
  const known = numbersOf(source); const extra = [];
  for (const value of numbersOf(summary)) if (!known.has(value)) extra.push(value);
  return extra;
};

// URLs, e-mail addresses and phone-like numbers in the AI text that the source does not contain (prompt-injection / scam hook guard).
export const foreignContacts = (summary, source) => {
  const text = String(summary || '').slice(0, 5000).toLowerCase();
  const known = String(source || '').slice(0, 200000).toLowerCase();
  const found = [
    ...(text.match(/(?:https?:\/\/|www\.)[^\s)]{3,}/g) || []),
    ...(text.match(/[a-z0-9._%+-]{1,64}@[a-z0-9.-]{1,255}\.[a-z]{2,}/g) || []),
  ];
  const knownDigits = known.replace(/\D/g, '');
  for (const phone of text.match(/\+?\d[\d\s()-]{6,}\d/g) || []) {
    const digits = phone.replace(/\D/g, '');
    const parts = phone.split(/\D+/).filter(Boolean);
    if (digits.length >= 8 && !knownDigits.includes(digits) && !parts.every(part => known.includes(part))) found.push(phone.trim());
  }
  return found.filter(item => !known.includes(item));
};

export function parseJsonObject(text) {
  const raw = String(text || '').slice(0, 30000).trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const start = raw.indexOf('{'); const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) throw new NewsAiError('invalid', 'AI хариу JSON биш байна.');
  try { return JSON.parse(raw.slice(start, end + 1)); } catch { throw new NewsAiError('invalid', 'AI хариуг задлах боломжгүй.'); }
}

// Relevance below this (0-10) is rejected: the item is about something SCM's audience does not care about.
export const MIN_RELEVANCE = 6;
export const EDU_MIN_WORDS = 250;
export const EDU_MAX_WORDS = 1100;
export const EDU_TARGET_MIN_WORDS = 400; // below this a (valid) draft gets one more request for the full length

const NEWS_RULES = [
  'Та "Солонго Капитал ББСБ"-ийн мэдээний редактор. Эхлээд өгөгдсөн хуудсыг үнэлж, дараа нь хураангуйлна.',
  'ҮНЭЛГЭЭ (заавал бөглө):',
  '- "isArticle": энэ нь мэдээ/нийтлэл хэлбэрийн хуудас эсэх (true/false). Зөвхөн компанийн бүтээгдэхүүн, үйлчилгээний танилцуулга, холбоо барих, тухай хуудас бол false. Мэдээ нь санхүүгийн сэдвээс гадуур байвал isArticle=true гэж үлдээгээд харин relevance-ийг бага өг.',
  '- "promotional": аль нэг компанийн бүтээгдэхүүн, үйлчилгээ, нөхцөлийг сурталчилсан эсвэл түүнд хөрөнгө оруулагч/үйлчлүүлэгч татах агуулга эсэх (true/false). Эх сурвалж өрсөлдөгч санхүүгийн компани (Голомт Капитал, Таван Богд Капитал, ТДБ Секьюритис гэх мэт) бол зөвхөн зах зээл, зохицуулалт, боловсролын агуулгыг хүлээн зөвшөөр; өөрийн бүтээгдэхүүний сурталчилгаа бол true.',
  '- "relevance": 0–10 бүхэл тоо. Манай уншигчдад (зээл, хадгаламж, итгэлцэл, хөрөнгийн зах зээл, мөнгөний бодлого, санхүүгийн зохицуулалт, хувийн санхүү) хэр хамааралтай вэ. Тээвэр, барилга, спорт, улс төр, нийтлэг эдийн засгийн мэдээ санхүүгийн шууд холбоогүй бол 4-өөс бага өг.',
  '- "reason": үнэлгээний нэг богино өгүүлбэр.',
  'ХУРААНГУЙ (зөвхөн isArticle=true, promotional=false, relevance>=6 үед):',
  'Эх сурвалжийн нийтлэлээс 3–5 өгүүлбэр бүхий товч хураангуйг Монгол кириллээр, өөрийн үгээр, төвийг сахисан өнгөөр бич.',
  'Эх сурвалжаас өгүүлбэр, хэллэгийг шууд хуулж болохгүй. Эх сурвалжид байхгүй баримт, нэр, дүгнэлт, таамаглал нэмж болохгүй.',
  'Тоо, дүн, хувь, огноог эх сурвалжид байгаа хэлбэрээр нь цифрээр яг хуулж бич. Дугуйлах, нэгж хөрвүүлэх (жишээ нь тэрбум болгох), тооцоолол хийх, нийлбэр гаргахыг хориглоно. Эргэлзвэл тоог огт бүү дурд.',
  'Хөрөнгө оруулалтын зөвлөгөө, амлалт, урамшуулал бүү өг. Холбоос, имэйл, утасны дугаар бүү бич.',
  'Мөн тохирох гарчиг (хамгийн ихдээ 120 тэмдэгт) болон ангилал сонго.',
  `Ангилал нь зөвхөн дараахын нэг байна: ${CATEGORIES.filter(item => item !== EDUCATION_CATEGORY).join(', ')}.`,
  'Хариуг зөвхөн JSON хэлбэрээр буцаа: {"isArticle": boolean, "promotional": boolean, "relevance": number, "reason": string, "title": string, "summary": string, "category": string}. Хэрэв хураангуйлахгүй бол title, summary, category-г хоосон мөр болго.',
].join('\n');

const EDU_RULES = [
  'Та "Солонго Капитал ББСБ"-ийн санхүүгийн боловсролын нийтлэл бичигч.',
  'Өгөгдсөн сэдвээр Монгол кириллээр ЯГ 500–650 үгтэй (хэзээ ч 450-аас бага, 750-аас их биш), ойлгомжтой, боловсролын шинжтэй нийтлэл бич.',
  'Бүтэц (заавал): 1 оршил догол мөр (80–100 үг); яг 5 дэд гарчигтай хэсэг, хэсэг бүр 80–110 үгтэй (дэд гарчиг бүрийг тусдаа мөрөнд, цэг тавилгүй бич); практик зөвлөмжийн хэсэг; 1 товч дүгнэлт (50–70 үг).',
  'Ерөнхий, аюулгүй, баримтлах зарчмын түвшинд бич. Ямар нэг амлалт, баталгаа, "ашиг гарна" гэсэн үг, тодорхой хүү/хувь/дүн бүү дурд (хэрэглэгч өгөөгүй бол). Хувь, "%" тэмдэг бүү ашигла.',
  'Тодорхой бүтээгдэхүүн, компани, хөрөнгө оруулалтыг зөвлөж болохгүй. Хууль, журмын тодорхой заалт, огноо бүү зохио.',
  'Өөрийн анхааруулга мөр бүү нэм (систем нэмнэ).',
  'Хариуг зөвхөн JSON хэлбэрээр буцаа: {"title": string (хамгийн ихдээ 120), "summary": string (2–3 өгүүлбэр, хамгийн ихдээ 400 тэмдэгт), "body": string (нийтлэл, догол мөрүүдийг хоосон мөрөөр тусга)}.',
].join('\n');

export function createNewsAi({ openai, model, now = () => new Date() }) {
  const available = () => Boolean(openai);
  async function ask(instructions, input, { temperature }) {
    if (!openai) throw new NewsAiError('unavailable', 'OPENAI_API_KEY тохируулагдаагүй байна.');
    try {
      const response = await openai.responses.create({ model, temperature, instructions, input, max_output_tokens: 4000 });
      return response?.output_text ?? '';
    } catch (error) {
      throw new NewsAiError('failed', `OpenAI хүсэлт амжилтгүй (${String(error?.status || error?.code || 'алдаа').slice(0, 20)}).`);
    }
  }
  // One automatic retry when the output fails validation: the model is told exactly what was wrong (and sees its own attempt).
  async function withRetry(first, feedbackFor) {
    try { return await first(null); } catch (error) {
      if (!(error instanceof NewsAiError) || error.code !== 'invalid') throw error;
      return first(feedbackFor(error));
    }
  }

  // { sourceName, url, title, text } -> { title, summary, category, relevance, model }
  // Throws NewsAiError('irrelevant') for non-articles, promotional pages and low relevance (permanent), 'invalid' for bad output (retryable).
  async function summarize({ sourceName, url, title, text }) {
    const source = `${title} ${text}`;
    const base = `Эх сурвалж: ${sourceName}\nХолбоос: ${url}\nЭх гарчиг: ${title}\n\nНийтлэлийн текст:\n${String(text).slice(0, 9000)}`;
    return withRetry(async feedback => {
      const input = feedback ? `${base}\n\nӨМНӨХ ХАРИУ ШАЛГАЛТАД УНАСАН: ${feedback}\nДахин бич: энэ алдааг засаж, дүрмийг чанд мөрд.` : base;
      const data = parseJsonObject(await ask(NEWS_RULES, input, { temperature: 0.2 }));
      const reason = oneLine(data.reason, 200);
      const relevance = Number.isFinite(Number(data.relevance)) ? Math.max(0, Math.min(10, Math.round(Number(data.relevance)))) : 0;
      if (data.isArticle === false) throw new NewsAiError('irrelevant', `Хамааралгүй эсвэл нийтлэл биш (бүтээгдэхүүн/үйлчилгээ/лавлах хуудас/сэдвээс гадуур): ${reason}`.slice(0, 300));
      if (data.promotional === true) throw new NewsAiError('irrelevant', `Сурталчилгаа/бүтээгдэхүүний хуудас: ${reason}`.slice(0, 300));
      if (relevance < MIN_RELEVANCE) throw new NewsAiError('irrelevant', `Хамаарал бага (${relevance}/10): ${reason}`.slice(0, 300));
      const out = {
        title: oneLine(data.title, 120), summary: cleanText(data.summary, 1400).replace(/\s*\n+\s*/g, ' '),
        category: CATEGORIES.includes(data.category) && data.category !== EDUCATION_CATEGORY ? data.category : 'Бусад', relevance, model,
      };
      const count = (out.summary.match(/[.!?…]+(?:\s|$)/g) || []).length;
      if (!out.title || out.summary.length < 80) throw new NewsAiError('invalid', 'AI хураангуй хэт богино байна.');
      if (count > 7) throw new NewsAiError('invalid', 'AI хураангуй хэт урт байна (3–5 өгүүлбэр).');
      // Very short sources (a 3-sentence notice) cannot be summarised without reusing phrases, so the allowed verbatim run is longer there.
      if (copiesSource(out.summary, source, wordCount(source) < 200 ? 14 : 9)) throw new NewsAiError('invalid', 'AI хураангуй эх сурвалжаас шууд хуулсан байна. Өөрийн үгээр бич.');
      const invented = inventedNumbers(`${out.title} ${out.summary}`, source);
      if (invented.length) throw new NewsAiError('invalid', `AI хураангуйд эх сурвалжид байхгүй тоо орсон байна (${invented.slice(0, 3).join(', ')}). Тоог яг эх сурвалжийн хэлбэрээр бич эсвэл орхи.`);
      if (foreignContacts(`${out.title} ${out.summary}`, source).length) throw new NewsAiError('invalid', 'AI хураангуйд эх сурвалжид байхгүй холбоос/имэйл/утас орсон байна.');
      return out;
    }, error => error.message);
  }

  // topic -> { title, summary, body, model }
  async function writeEducation({ topic }) {
    const base = `Сэдэв: ${oneLine(topic, 120)}\nОгноо: ${now().toISOString().slice(0, 10)}`;
    let previous = '';
    const attempt = async feedback => {
      const input = feedback ? `${base}\n\nӨМНӨХ ХАРИУ ШАЛГАЛТАД УНАСАН: ${feedback}\nӨмнөх бичвэр:\n${previous.slice(0, 7000)}\n\nДээрх бичвэрийг засч, ЯГ 500–650 үгтэй, 5 дэд гарчигтай болгон бүтнээр нь дахин бич.` : base;
      const data = parseJsonObject(await ask(EDU_RULES, input, { temperature: 0.5 }));
      const out = { title: oneLine(data.title, 120), summary: oneLine(data.summary, 400), body: cleanText(data.body, 12000), model };
      previous = out.body;
      const count = wordCount(out.body);
      if (!out.title || !out.summary) throw new NewsAiError('invalid', 'AI нийтлэлийн гарчиг/хураангуй дутуу байна.');
      if (count < EDU_MIN_WORDS || count > EDU_MAX_WORDS) throw new NewsAiError('invalid', `AI нийтлэлийн урт зохисгүй байна (${count} үг, шаардлага 500–650).`);
      if (/\d\s*%|\d\s*хувь(?![\p{L}])/u.test(`${out.title} ${out.summary} ${out.body}`)) throw new NewsAiError('invalid', 'AI нийтлэлд тодорхой хувь/хүү орсон тул хүлээн авсангүй. Хувь, % бүү ашигла.');
      return out;
    };
    const first = await withRetry(attempt, error => error.message);
    const count = wordCount(first.body);
    if (count >= EDU_TARGET_MIN_WORDS) return first;
    // Valid but thin (250-399 words): ask once more for the full length; keep the first draft if that fails or is not longer.
    try {
      const second = await attempt(`Нийтлэл ${count} үгтэй байна, хэт товч. Хэсэг бүрийг дэлгэрүүлж, ЯГ 500–650 үгтэй болго.`);
      return wordCount(second.body) > count ? second : first;
    } catch { return first; }
  }

  return { available, summarize, writeEducation, model };
}
