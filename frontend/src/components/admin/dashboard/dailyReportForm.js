// Pure helpers for the "Өглөөний тайлан (имэйл)" settings card (mirrors backend/dailyReport.js validation).
export const MAX_RECIPIENTS = 20;
const EMAIL_RE = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export const isEmail = value => typeof value === 'string' && value.length <= 254 && EMAIL_RE.test(value.trim());

// Splits pasted/typed text on whitespace, commas and semicolons. Returns the merged list plus rejected tokens.
export function addRecipients(current, text) {
  const list = Array.isArray(current) ? [...current] : [];
  const rejected = [];
  let overflow = false;
  for (const raw of String(text || '').split(/[\s,;]+/)) {
    const value = raw.trim().toLowerCase();
    if (!value || list.includes(value)) continue;
    if (!isEmail(value)) { rejected.push(raw.trim()); continue; }
    if (list.length >= MAX_RECIPIENTS) { overflow = true; continue; }
    list.push(value);
  }
  return { list, rejected, overflow };
}

export function draftError(draft) {
  if (!draft) return '';
  if (!TIME_RE.test(draft.sendTime || '')) return 'Илгээх цагийг ЦЦ:ММ хэлбэрээр оруулна уу.';
  if (draft.enabled && (!draft.recipients || draft.recipients.length === 0)) return 'Идэвхжүүлэхийн өмнө хамгийн багадаа нэг имэйл нэмнэ үү.';
  return '';
}

export const sameSettings = (a, b) => Boolean(a && b)
  && a.enabled === b.enabled && a.sendTime === b.sendTime && a.days === b.days && a.includeTrust === b.includeTrust
  && a.recipients.length === b.recipients.length && a.recipients.every((item, index) => item === b.recipients[index]);

// Ulaanbaatar wall-clock text, e.g. "2026-12-01 08:30".
export function formatUbTime(value) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return '';
  const text = new Date(date.getTime() + 8 * 3600 * 1000).toISOString();
  return `${text.slice(0, 10)} ${text.slice(11, 16)}`;
}

export function lastResultText(lastResult) {
  if (!lastResult?.at) return 'Одоогоор илгээгээгүй.';
  const when = formatUbTime(lastResult.at);
  const kind = lastResult.test ? 'Туршилт' : 'Сүүлийн илгээлт';
  return `${kind}: ${when} — амжилттай ${lastResult.sent}, амжилтгүй ${lastResult.failed}`;
}

// Hint shown while the report is enabled, today's send time (UB) has already passed and today's report was not sent yet:
// the backend catches up on the first check after saving.
export const CATCH_UP_HINT = 'Өнөөдрийн тайлан хадгалсны дараа удахгүй илгээгдэнэ.';
export function catchUpHint(draft, lastSentDay, now = new Date()) {
  if (!draft?.enabled || !TIME_RE.test(draft.sendTime || '')) return '';
  const ub = new Date(now.getTime() + 8 * 3600 * 1000);
  const today = ub.toISOString().slice(0, 10);
  const weekday = ub.getUTCDay();
  if (draft.days === 'weekdays' && (weekday === 0 || weekday === 6)) return '';
  if (lastSentDay === today) return '';
  const [h, m] = draft.sendTime.split(':').map(Number);
  return ub.getUTCHours() * 60 + ub.getUTCMinutes() >= h * 60 + m ? CATCH_UP_HINT : '';
}
