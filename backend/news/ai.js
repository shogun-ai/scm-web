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
  const a = words(candidate); const b = words(source);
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

const NEWS_RULES = [
  'Та "Солонго Капитал ББСБ"-ийн мэдээний редактор.',
  'Өгөгдсөн эх сурвалжийн нийтлэлээс 3–5 өгүүлбэр бүхий товч хураангуйг Монгол кириллээр, өөрийн үгээр, төвийг сахисан өнгөөр бич.',
  'Эх сурвалжаас өгүүлбэр, хэллэгийг шууд хуулж болохгүй. Эх сурвалжид байхгүй баримт, тоо, нэр, дүгнэлт, таамаглал нэмж болохгүй.',
  'Хөрөнгө оруулалтын зөвлөгөө, амлалт, урамшуулал бүү өг. Компанийн нэрийн өмнөөс санал бүү болго.',
  'Мөн тохирох гарчиг (хамгийн ихдээ 120 тэмдэгт) болон ангилал сонго.',
  `Ангилал нь зөвхөн дараахын нэг байна: ${CATEGORIES.filter(item => item !== EDUCATION_CATEGORY).join(', ')}.`,
  'Хариуг зөвхөн JSON хэлбэрээр буцаа: {"title": string, "summary": string, "category": string}.',
].join('\n');

const EDU_RULES = [
  'Та "Солонго Капитал ББСБ"-ийн санхүүгийн боловсролын нийтлэл бичигч.',
  'Өгөгдсөн сэдвээр Монгол кириллээр 400–700 үгтэй, ойлгомжтой, боловсролын шинжтэй нийтлэл бич.',
  'Бүтэц: оршил, 3–5 дэд гарчигтай хэсэг (дэд гарчиг бүрийг тусдаа мөрөнд бич), практик зөвлөмж, товч дүгнэлт.',
  'Ерөнхий, аюулгүй, баримтлах зарчмын түвшинд бич. Ямар нэг амлалт, баталгаа, "ашиг гарна" гэсэн үг, тодорхой хүү/хувь/дүн бүү дурд (хэрэглэгч өгөөгүй бол).',
  'Тодорхой бүтээгдэхүүн, компани, хөрөнгө оруулалтыг зөвлөж болохгүй. Хууль, журмын тодорхой заалт, огноо бүү зохио.',
  'Өөрийн анхааруулга мөр бүү нэм (систем нэмнэ).',
  'Хариуг зөвхөн JSON хэлбэрээр буцаа: {"title": string (хамгийн ихдээ 120), "summary": string (2–3 өгүүлбэр, хамгийн ихдээ 400 тэмдэгт), "body": string (нийтлэл, догол мөрүүдийг хоосон мөрөөр тусга)}.',
].join('\n');

export function createNewsAi({ openai, model, now = () => new Date() }) {
  const available = () => Boolean(openai);
  async function ask(instructions, input, { temperature }) {
    if (!openai) throw new NewsAiError('unavailable', 'OPENAI_API_KEY тохируулагдаагүй байна.');
    try {
      const response = await openai.responses.create({ model, temperature, instructions, input, max_output_tokens: 3500 });
      return response?.output_text ?? '';
    } catch (error) {
      throw new NewsAiError('failed', `OpenAI хүсэлт амжилтгүй (${String(error?.status || error?.code || 'алдаа').slice(0, 20)}).`);
    }
  }

  // { sourceName, url, title, text } -> { title, summary, category, model }
  async function summarize({ sourceName, url, title, text }) {
    const input = `Эх сурвалж: ${sourceName}\nХолбоос: ${url}\nЭх гарчиг: ${title}\n\nНийтлэлийн текст:\n${String(text).slice(0, 9000)}`;
    const data = parseJsonObject(await ask(NEWS_RULES, input, { temperature: 0.2 }));
    const out = {
      title: oneLine(data.title, 120), summary: cleanText(data.summary, 1400).replace(/\s*\n+\s*/g, ' '),
      category: CATEGORIES.includes(data.category) && data.category !== EDUCATION_CATEGORY ? data.category : 'Бусад', model,
    };
    const count = (out.summary.match(/[.!?…]+(?:\s|$)/g) || []).length;
    if (!out.title || out.summary.length < 80) throw new NewsAiError('invalid', 'AI хураангуй хэт богино байна.');
    if (count > 7) throw new NewsAiError('invalid', 'AI хураангуй хэт урт байна.');
    if (copiesSource(out.summary, `${title} ${text}`)) throw new NewsAiError('invalid', 'AI хураангуй эх сурвалжаас шууд хуулсан байна.');
    if (inventedNumbers(`${out.title} ${out.summary}`, `${title} ${text}`).length) throw new NewsAiError('invalid', 'AI хураангуйд эх сурвалжид байхгүй тоо орсон байна.');
    if (foreignContacts(`${out.title} ${out.summary}`, `${title} ${text}`).length) throw new NewsAiError('invalid', 'AI хураангуйд эх сурвалжид байхгүй холбоос/имэйл/утас орсон байна.');
    return out;
  }

  // topic -> { title, summary, body, model }
  async function writeEducation({ topic }) {
    const data = parseJsonObject(await ask(EDU_RULES, `Сэдэв: ${oneLine(topic, 120)}\nОгноо: ${now().toISOString().slice(0, 10)}`, { temperature: 0.5 }));
    const out = { title: oneLine(data.title, 120), summary: oneLine(data.summary, 400), body: cleanText(data.body, 12000), model };
    const count = wordCount(out.body);
    if (!out.title || !out.summary) throw new NewsAiError('invalid', 'AI нийтлэлийн гарчиг/хураангуй дутуу байна.');
    if (count < 300 || count > 1100) throw new NewsAiError('invalid', `AI нийтлэлийн урт зохисгүй байна (${count} үг).`);
    if (/\d\s*%|\d\s*хувь(?![\p{L}])/u.test(`${out.title} ${out.summary} ${out.body}`)) throw new NewsAiError('invalid', 'AI нийтлэлд тодорхой хувь/хүү орсон тул хүлээн авсангүй.');
    return out;
  }

  return { available, summarize, writeEducation, model };
}
