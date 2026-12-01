// Өглөөний тайлан (имэйл): зээл ба итгэлцлийн хүсэлтийн infographic хэлбэрийн өдөр тутмын тайлан.
// Privacy: report rows are projected without any applicant data (no names, phones, registers, emails). Only counts, amounts,
// product/status labels and staff display names (assignees) reach the HTML/text.
// Idempotent across restarts/instances: one SiteConfig document (`internal_daily_report`, group 'internal' -> never public) holds the
// settings and the `lastSentDay` marker, which is claimed with a single conditional update before anything is sent.
import { PRODUCTS_MAP } from '../shared/loanFormConfig.js';
import { TASK_STATUS_LABELS, TERMINAL_TASK_STATUSES, deriveTaskState } from '../shared/loanTaskStatus.js';
import { OVERDUE_DAYS, ROW_CAP, amountOf, ubDayKey } from './dashboardStats.js';
import { isValidEmailAddress } from './mailer.js';
import { TRUST_CLOSED_STATUSES } from './trustDocs.js';

export const DAILY_REPORT_KEY = 'internal_daily_report';
export const DAILY_REPORT_TIMEZONE = 'Asia/Ulaanbaatar';
export const MAX_RECIPIENTS = 20;
export const TICK_MS = 60 * 1000;
export const TEST_LIMIT = { max: 5, windowMs: 10 * 60 * 1000 };
const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;
const UB_OFFSET = 8 * HOUR; // Asia/Ulaanbaatar is UTC+8 without DST.
const MAX_BUILD_RETRIES = 3;
export const MAX_ATTEMPTS = 3; // delivery attempts per UB day
export const RETRY_GAP_MS = 10 * 60 * 1000;
export const STALE_CLAIM_MS = 15 * 60 * 1000;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DAY_MODES = ['everyday', 'weekdays'];
const OPEN_TASK_STATUSES = ['new', 'assigned', 'additional_docs', 'in_review'];
const TRUST_STATUS_LABELS = { pending: 'Шинэ', in_progress: 'Хянаж буй' };

export const DEFAULT_SETTINGS = Object.freeze({ enabled: false, recipients: [], sendTime: '08:30', days: 'everyday', includeTrust: true });

const ms = value => {
  const result = value instanceof Date ? value.getTime() : value ? new Date(value).getTime() : NaN;
  return Number.isFinite(result) ? result : NaN;
};
const ubShift = value => new Date(ms(value) + UB_OFFSET);
export const todayKey = now => ubDayKey(now);
export const ubMinutes = now => { const d = ubShift(now); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
export const ubWeekday = now => ubShift(now).getUTCDay(); // 0 = Sunday

// ---------- settings ----------
export function normalizeRecipients(list) {
  const seen = new Set();
  const out = [];
  for (const item of Array.isArray(list) ? list : []) {
    const value = typeof item === 'string' ? item.trim().toLowerCase() : '';
    if (!value || seen.has(value) || !isValidEmailAddress(value)) continue;
    seen.add(value); out.push(value);
  }
  return out;
}

// Strict validation of an admin PUT body -> { ok, value, errors }.
export function validateSettings(input) {
  const errors = {};
  const body = input && typeof input === 'object' && !Array.isArray(input) ? input : null;
  if (!body) return { ok: false, value: null, errors: { body: 'Буруу өгөгдөл.' } };
  if (typeof body.enabled !== 'boolean') errors.enabled = 'Идэвхжүүлэх утга буруу байна.';
  if (typeof body.includeTrust !== 'boolean') errors.includeTrust = 'Итгэлцлийн сонголт буруу байна.';
  if (typeof body.sendTime !== 'string' || !TIME_RE.test(body.sendTime)) errors.sendTime = 'Цагийг ЦЦ:ММ (жишээ 08:30) хэлбэрээр оруулна уу.';
  if (!DAY_MODES.includes(body.days)) errors.days = 'Өдрийн сонголт буруу байна.';
  let recipients = [];
  if (!Array.isArray(body.recipients)) errors.recipients = 'Хүлээн авагчийн жагсаалт буруу байна.';
  else {
    const bad = body.recipients.filter(item => typeof item !== 'string' || !isValidEmailAddress(item.trim()));
    recipients = normalizeRecipients(body.recipients);
    if (bad.length) errors.recipients = 'Имэйл хаяг буруу байна.';
    else if (recipients.length > MAX_RECIPIENTS) errors.recipients = `Хамгийн ихдээ ${MAX_RECIPIENTS} хүлээн авагч нэмэх боломжтой.`;
    else if (body.enabled === true && recipients.length === 0) errors.recipients = 'Идэвхжүүлэхийн өмнө хамгийн багадаа нэг имэйл нэмнэ үү.';
  }
  if (Object.keys(errors).length) return { ok: false, value: null, errors };
  return { ok: true, value: { enabled: body.enabled, recipients, sendTime: body.sendTime, days: body.days, includeTrust: body.includeTrust }, errors: {} };
}

// Stored (possibly partial / hand-edited) document value -> safe settings + status fields.
export function normalizeStored(raw) {
  const value = raw && typeof raw === 'object' ? raw : {};
  const lastResult = value.lastResult && typeof value.lastResult === 'object' ? {
    at: value.lastResult.at ? new Date(value.lastResult.at).toISOString() : null,
    ok: Boolean(value.lastResult.ok),
    sent: Number(value.lastResult.sent) || 0,
    failed: Number(value.lastResult.failed) || 0,
    ...(value.lastResult.test ? { test: true } : {}),
  } : null;
  return {
    settings: {
      enabled: value.enabled === true,
      recipients: normalizeRecipients(value.recipients).slice(0, MAX_RECIPIENTS),
      sendTime: typeof value.sendTime === 'string' && TIME_RE.test(value.sendTime) ? value.sendTime : DEFAULT_SETTINGS.sendTime,
      days: DAY_MODES.includes(value.days) ? value.days : DEFAULT_SETTINGS.days,
      includeTrust: value.includeTrust !== false,
    },
    lastSentDay: typeof value.lastSentDay === 'string' ? value.lastSentDay : '',
    completedDay: typeof value.completedDay === 'string' ? value.completedDay : '',
    claimedMs: Number.isFinite(value.claimedMs) ? value.claimedMs : NaN,
    retryAtMs: Number.isFinite(value.retryAtMs) ? value.retryAtMs : 0,
    attemptDay: typeof value.attemptDay === 'string' ? value.attemptDay : '',
    attempts: Number.isInteger(value.attempts) && value.attempts > 0 ? value.attempts : 0,
    lastResult,
  };
}

// ---------- schedule ----------
// state: { settings, lastSentDay }. due = enabled, allowed weekday (UB), time reached, not yet sent today (UB).
export function scheduleDecision({ settings, lastSentDay = '', completedDay = '', claimedMs = NaN }, now) {
  const today = todayKey(now);
  if (!today) return { due: false, reason: 'bad_clock', today };
  if (!settings?.enabled) return { due: false, reason: 'disabled', today };
  const day = ubWeekday(now);
  if (settings.days === 'weekdays' && (day === 0 || day === 6)) return { due: false, reason: 'weekend', today };
  const [h, m] = String(settings.sendTime).split(':').map(Number);
  if (ubMinutes(now) < h * 60 + m) return { due: false, reason: 'too_early', today };
  if (lastSentDay === today) {
    // A claim whose delivery never completed (process died) becomes retryable once it is stale.
    const stale = completedDay !== today && Number.isFinite(claimedMs) && ms(now) - claimedMs > STALE_CLAIM_MS;
    return stale ? { due: true, reason: 'stale_claim', today } : { due: false, reason: 'already_sent', today };
  }
  return { due: true, reason: 'due', today };
}

// ---------- report data ----------
// Only own string entries of the product map are labels; anything else (applicant free text, 'constructor', '__proto__') is "Бусад".
const knownProduct = (names, key) => typeof key === 'string' && key !== '' && Boolean(names) && Object.hasOwn(names, key) && typeof names[key] === 'string' && names[key] !== '';
const monthStartKey = key => `${key.slice(0, 7)}-01`;
const dayKeyAt = (now, offsetDays) => ubDayKey(ms(now) + offsetDays * DAY);
const cleanName = value => String(value ?? '').replace(/[\r\n\t<>]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);

function windowStats(rows, keys, monthStart, yesterday, previous) {
  const dayCount = new Map(keys.map(key => [key, 0]));
  let yCount = 0; let yAmount = 0; let pCount = 0; let mCount = 0; let mAmount = 0;
  for (const row of rows) {
    const key = ubDayKey(row.createdAt);
    if (!key) continue;
    const amount = amountOf(row);
    if (dayCount.has(key)) dayCount.set(key, dayCount.get(key) + 1);
    if (key === yesterday) { yCount += 1; yAmount += amount; }
    if (key === previous) pCount += 1;
    if (key >= monthStart && key <= yesterday) { mCount += 1; mAmount += amount; }
  }
  return {
    yesterday: { count: yCount, amount: yAmount, previousCount: pCount, delta: yCount - pCount },
    month: { count: mCount, amount: mAmount },
    trend: keys.map(date => ({ date, count: dayCount.get(date) })),
  };
}

function addWorkload(map, row) {
  const name = cleanName(row?.assignee?.name);
  const id = row?.assignee?.userId;
  if (!name || id === undefined || id === null || id === '') return;
  map.set(name, (map.get(name) || 0) + 1);
}

// Pure. rows must already be PII-free projections; extra fields are ignored and never copied to the output.
export function buildReport({ loanRows = [], trustRows = [], now = new Date(), includeTrust = true, productNames = PRODUCTS_MAP } = {}) {
  const nowMs = ms(now);
  const today = ubDayKey(nowMs);
  const yesterday = dayKeyAt(nowMs, -1);
  const previous = dayKeyAt(nowMs, -2);
  const monthStart = monthStartKey(yesterday);
  const keys = Array.from({ length: 7 }, (_, i) => dayKeyAt(nowMs, i - 7)); // 6 days before yesterday .. yesterday
  const workload = new Map();

  const loans = (Array.isArray(loanRows) ? loanRows : []).filter(Boolean);
  const loanBase = windowStats(loans, keys, monthStart, yesterday, previous);
  const pipelineMap = Object.fromEntries(OPEN_TASK_STATUSES.map(status => [status, 0]));
  const productMap = new Map();
  let overdue = 0; let unassigned = 0; let open = 0;
  for (const row of loans) {
    const { taskStatus } = deriveTaskState(row);
    const terminal = TERMINAL_TASK_STATUSES.includes(taskStatus);
    if (!terminal) {
      open += 1; pipelineMap[taskStatus] += 1;
      const assigned = row?.assignee?.userId !== undefined && row?.assignee?.userId !== null && row?.assignee?.userId !== '';
      if (!assigned) unassigned += 1;
      else {
        addWorkload(workload, row);
        const touched = ms(row.taskUpdatedAt);
        const since = Number.isFinite(touched) ? touched : ms(row.createdAt);
        if (Number.isFinite(since) && nowMs - since > OVERDUE_DAYS * DAY) overdue += 1;
      }
    }
    const key = ubDayKey(row.createdAt);
    if (key >= monthStart && key <= yesterday) {
      const productKey = knownProduct(productNames, row.selectedProduct) ? row.selectedProduct : 'other';
      const entry = productMap.get(productKey) || { count: 0, amount: 0 };
      entry.count += 1; entry.amount += amountOf(row);
      productMap.set(productKey, entry);
    }
  }
  const byProduct = [...productMap.entries()]
    .map(([productKey, v]) => ({ name: productKey === 'other' ? 'Бусад' : productNames[productKey], count: v.count, amount: v.amount }))
    .sort((a, b) => b.count - a.count || b.amount - a.amount || String(a.name).localeCompare(String(b.name)));
  const report = {
    reportDay: today, dataDay: yesterday, monthStart, includeTrust: Boolean(includeTrust),
    loans: {
      ...loanBase, open, overdue, unassigned, overdueDays: OVERDUE_DAYS,
      pipeline: OPEN_TASK_STATUSES.map(status => ({ key: status, label: TASK_STATUS_LABELS[status], count: pipelineMap[status] })),
      byProduct: byProduct.slice(0, 6),
    },
    trusts: null,
    workload: [],
    truncated: loans.length >= ROW_CAP,
  };
  if (includeTrust) {
    const trusts = (Array.isArray(trustRows) ? trustRows : []).filter(Boolean);
    const base = windowStats(trusts, keys, monthStart, yesterday, previous);
    const closed = row => TRUST_CLOSED_STATUSES.includes(String(row.status || '').toLowerCase());
    const stages = { pending: 0, in_progress: 0 };
    let tOpen = 0; let tUnassigned = 0;
    for (const row of trusts) {
      if (closed(row)) continue;
      tOpen += 1;
      const status = String(row.status || '').toLowerCase() === 'in_progress' ? 'in_progress' : 'pending';
      stages[status] += 1;
      const assigned = row?.assignee?.userId !== undefined && row?.assignee?.userId !== null && row?.assignee?.userId !== '';
      if (!assigned) tUnassigned += 1; else addWorkload(workload, row);
    }
    report.trusts = {
      ...base, open: tOpen, unassigned: tUnassigned,
      pipeline: Object.entries(stages).map(([key, count]) => ({ key, label: TRUST_STATUS_LABELS[key], count })),
    };
    report.truncated = report.truncated || trusts.length >= ROW_CAP;
  }
  report.workload = [...workload.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || String(a.name).localeCompare(String(b.name))).slice(0, 5);
  return report;
}

// ---------- rendering ----------
export const formatNumber = value => String(Math.round(Number(value) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
export const formatMnt = value => `₮${formatNumber(value)}`;
export const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const dateWords = key => { const [y, m, d] = String(key).split('-').map(Number); return y ? `${y} оны ${m}-р сарын ${d}` : String(key); };
const shortDate = key => String(key).slice(5).replace('-', '/');
const deltaText = delta => (delta > 0 ? `▲ ${delta}` : delta < 0 ? `▼ ${Math.abs(delta)}` : '– 0');
const deltaColor = delta => (delta > 0 ? '#15803D' : delta < 0 ? '#B91C1C' : '#64748B');
export const reportSubject = report => `Солонго Капитал ББСБ — Өглөөний тайлан ${report.reportDay}`;

const FONT = "font-family:Arial,Helvetica,sans-serif;";
const INK = '#0F172A'; const MUTED = '#64748B'; const LINE = '#E2E8F0'; const TRACK = '#EEF2F8';

const kpiTile = ({ label, value, sub, subColor = MUTED, accent }) => `<td width="50%" valign="top" style="padding:5px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#FFFFFF;border:1px solid ${LINE};border-top:3px solid ${accent};border-radius:10px;"><tr><td style="padding:12px 14px;${FONT}">
<div style="font-size:12px;line-height:16px;color:${MUTED};">${esc(label)}</div>
<div style="font-size:24px;line-height:30px;font-weight:700;color:${INK};padding-top:4px;">${esc(value)}</div>
<div style="font-size:12px;line-height:16px;color:${subColor};padding-top:2px;">${esc(sub || ' ')}</div>
</td></tr></table></td>`;

const kpiGrid = tiles => {
  const rows = [];
  for (let i = 0; i < tiles.length; i += 2) rows.push(`<tr>${kpiTile(tiles[i])}${tiles[i + 1] ? kpiTile(tiles[i + 1]) : '<td width="50%"></td>'}</tr>`);
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${rows.join('')}</table>`;
};

const hBars = (rows, { color, format = formatNumber, empty = 'Мэдээлэл алга.' } = {}) => {
  if (!rows.length) return `<div style="${FONT}font-size:13px;color:${MUTED};padding:6px 0;">${esc(empty)}</div>`;
  const max = Math.max(1, ...rows.map(row => row.value));
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${rows.map(row => {
    const pct = row.value > 0 ? Math.max(3, Math.min(100, Math.round((row.value / max) * 100))) : 0;
    const fill = pct ? `<td width="${pct}%" height="8" bgcolor="${color}" style="width:${pct}%;height:8px;background:${color};font-size:0;line-height:0;border-radius:4px;">&nbsp;</td>` : '';
    return `<tr><td style="${FONT}font-size:13px;line-height:18px;color:${INK};padding-top:8px;">${esc(row.label)}</td><td align="right" style="${FONT}font-size:13px;line-height:18px;font-weight:700;color:${INK};padding-top:8px;white-space:nowrap;">${esc(row.text ?? format(row.value))}</td></tr>
<tr><td colspan="2" style="padding-top:3px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${TRACK}" style="background:${TRACK};border-radius:4px;"><tr>${fill}<td height="8" style="height:8px;font-size:0;line-height:0;">&nbsp;</td></tr></table></td></tr>`;
  }).join('')}</table>`;
};

const trendChart = (points, color) => {
  const max = Math.max(1, ...points.map(point => point.count));
  const cells = points.map((point, index) => {
    const last = index === points.length - 1;
    const h = point.count ? Math.max(6, Math.round((point.count / max) * 64)) : 2;
    const fill = point.count ? (last ? color : `${color}99`) : '#CBD5E1';
    return `<td width="14%" align="center" valign="bottom" style="${FONT}font-size:11px;line-height:14px;color:${INK};font-weight:${last ? 700 : 400};"><div style="padding-bottom:3px;">${point.count}</div><table role="presentation" width="60%" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td height="${h}" bgcolor="${fill}" style="height:${h}px;background:${fill};font-size:0;line-height:0;border-radius:3px 3px 0 0;">&nbsp;</td></tr></table></td>`;
  }).join('');
  const labels = points.map(point => `<td align="center" style="${FONT}font-size:10px;line-height:14px;color:${MUTED};padding-top:4px;border-top:1px solid ${LINE};">${esc(shortDate(point.date))}</td>`).join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>${cells}</tr><tr>${labels}</tr></table>`;
};

const subTitle = text => `<div style="${FONT}font-size:11px;line-height:14px;letter-spacing:1px;text-transform:uppercase;color:${MUTED};font-weight:700;padding:16px 0 2px;">${esc(text)}</div>`;

const section = (title, accent, body) => `<tr><td style="padding:18px 16px 0;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td width="6" bgcolor="${accent}" style="width:6px;background:${accent};border-radius:3px;font-size:0;">&nbsp;</td><td style="padding-left:10px;${FONT}font-size:18px;line-height:24px;font-weight:700;color:${INK};">${esc(title)}</td></tr></table>
<div style="padding-top:8px;">${body}</div></td></tr>`;

function loanBody(report) {
  const { loans } = report;
  const tiles = [
    { label: 'Өчигдөр ирсэн', value: formatNumber(loans.yesterday.count), sub: `${deltaText(loans.yesterday.delta)} өмнөх өдрөөс`, subColor: deltaColor(loans.yesterday.delta), accent: '#0EA5E9' },
    { label: 'Өчигдрийн хүссэн дүн', value: formatMnt(loans.yesterday.amount), sub: 'нийт хүссэн', accent: '#22C55E' },
    { label: 'Сарын эхнээс', value: formatNumber(loans.month.count), sub: 'хүсэлт', accent: '#6366F1' },
    { label: 'Сарын хүссэн дүн', value: formatMnt(loans.month.amount), sub: `${report.monthStart} - ${report.dataDay}`, accent: '#F59E0B' },
  ];
  const attention = kpiGrid([
    { label: 'Нээлттэй хүсэлт', value: formatNumber(loans.open), sub: `хариуцагчгүй: ${formatNumber(loans.unassigned)}`, accent: '#0EA5E9' },
    { label: `${loans.overdueDays}+ хоног хөдөлгөөнгүй`, value: formatNumber(loans.overdue), sub: loans.overdue ? 'хугацаа хэтэрсэн' : 'хэвийн', subColor: loans.overdue ? '#B45309' : '#15803D', accent: loans.overdue ? '#F59E0B' : '#22C55E' },
  ]);
  return `${kpiGrid(tiles)}${subTitle('Анхаарах')}${attention}
${subTitle('Ажлын урсгал (нээлттэй)')}${hBars(loans.pipeline.map(row => ({ label: row.label, value: row.count })), { color: '#6366F1' })}
${subTitle('Бүтээгдэхүүнээр (сарын эхнээс)')}${hBars(loans.byProduct.map(row => ({ label: row.name, value: row.count, text: `${formatNumber(row.count)} · ${formatMnt(row.amount)}` })), { color: '#0EA5E9', empty: 'Энэ сард хүсэлт алга.' })}
${subTitle('Сүүлийн 7 хоног (шинэ хүсэлт)')}${trendChart(loans.trend, '#0EA5E9')}`;
}

function trustBody(report) {
  const { trusts } = report;
  const tiles = [
    { label: 'Өчигдөр ирсэн', value: formatNumber(trusts.yesterday.count), sub: `${deltaText(trusts.yesterday.delta)} өмнөх өдрөөс`, subColor: deltaColor(trusts.yesterday.delta), accent: '#F59E0B' },
    { label: 'Өчигдрийн дүн', value: formatMnt(trusts.yesterday.amount), sub: 'нийт', accent: '#22C55E' },
    { label: 'Сарын эхнээс', value: formatNumber(trusts.month.count), sub: formatMnt(trusts.month.amount), accent: '#6366F1' },
    { label: 'Нээлттэй', value: formatNumber(trusts.open), sub: `хариуцагчгүй: ${formatNumber(trusts.unassigned)}`, accent: '#0EA5E9' },
  ];
  return `${kpiGrid(tiles)}${subTitle('Ажлын урсгал (нээлттэй)')}${hBars(trusts.pipeline.map(row => ({ label: row.label, value: row.count })), { color: '#F59E0B' })}
${subTitle('Сүүлийн 7 хоног (шинэ хүсэлт)')}${trendChart(trusts.trend, '#F59E0B')}`;
}

export function renderReportHtml(report, { adminUrl = 'https://www.scm.mn/admin' } = {}) {
  const link = esc(adminUrl);
  const workload = report.workload.length
    ? section('Ажилтнуудын ачаалал', '#6366F1', hBars(report.workload.map(row => ({ label: row.name, value: row.count, text: `${formatNumber(row.count)} нээлттэй` })), { color: '#6366F1' }))
    : '';
  const truncated = report.truncated ? `<tr><td style="padding:12px 16px 0;${FONT}font-size:12px;color:#B45309;">Анхаар: хүсэлтийн тоо хязгаараас хэтэрсэн тул тайлан бүрэн биш байж магадгүй.</td></tr>` : '';
  return `<!DOCTYPE html>
<html lang="mn"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="x-apple-disable-message-reformatting"><title>${esc(reportSubject(report))}</title></head>
<body style="margin:0;padding:0;background:#F1F5F9;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#F1F5F9" style="background:#F1F5F9;"><tr><td align="center" style="padding:16px 8px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:620px;background:#F8FAFC;border-radius:16px;overflow:hidden;">
<tr><td bgcolor="#0B1B3F" style="background:#0B1B3F;background-image:linear-gradient(135deg,#0B1B3F,#1E3A8A);padding:26px 22px;${FONT}">
<div style="font-size:12px;line-height:16px;letter-spacing:2px;text-transform:uppercase;color:#7DD3FC;font-weight:700;">Солонго Капитал ББСБ</div>
<div style="font-size:26px;line-height:32px;font-weight:700;color:#FFFFFF;padding-top:6px;">Өглөөний тайлан</div>
<div style="font-size:14px;line-height:20px;color:#CBD5E1;padding-top:4px;">${esc(dateWords(report.reportDay))} · өчигдрийн (${esc(report.dataDay)}) дүн</div>
</td></tr>
${section('Зээлийн хүсэлт', '#0EA5E9', loanBody(report))}
${report.trusts ? section('Итгэлцлийн хүсэлт', '#F59E0B', trustBody(report)) : ''}
${workload}
${truncated}
<tr><td align="center" style="padding:24px 16px 8px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="#0EA5E9" style="background:#0EA5E9;border-radius:10px;"><a href="${link}" style="display:inline-block;padding:13px 26px;${FONT}font-size:15px;font-weight:700;color:#FFFFFF;text-decoration:none;">Админ самбар нээх</a></td></tr></table></td></tr>
<tr><td style="padding:14px 20px 24px;${FONT}font-size:11px;line-height:16px;color:${MUTED};text-align:center;">Энэ имэйлийг автоматаар илгээв. Тохиргоог админ → Хяналтын самбараас өөрчилнө.<br>Тайланд хувь хүний мэдээлэл ороогүй болно.</td></tr>
</table></td></tr></table></body></html>`;
}

export function renderReportText(report, { adminUrl = 'https://www.scm.mn/admin' } = {}) {
  const lines = [`Солонго Капитал ББСБ — Өглөөний тайлан ${report.reportDay}`, `Өчигдрийн (${report.dataDay}) дүн`, ''];
  const block = (title, part, extra) => {
    lines.push(`== ${title} ==`);
    lines.push(`Өчигдөр ирсэн: ${part.yesterday.count} (${deltaText(part.yesterday.delta)} өмнөх өдрөөс), хүссэн дүн ${formatMnt(part.yesterday.amount)}`);
    lines.push(`Сарын эхнээс: ${part.month.count} хүсэлт, ${formatMnt(part.month.amount)}`);
    lines.push(`Нээлттэй: ${part.open}, хариуцагчгүй: ${part.unassigned}${extra || ''}`);
    lines.push(`Ажлын урсгал: ${part.pipeline.map(row => `${row.label} ${row.count}`).join(', ')}`);
    lines.push(`7 хоног: ${part.trend.map(point => `${shortDate(point.date)}=${point.count}`).join(' ')}`);
    lines.push('');
  };
  block('Зээлийн хүсэлт', report.loans, `, ${report.loans.overdueDays}+ хоног хөдөлгөөнгүй: ${report.loans.overdue}`);
  if (report.loans.byProduct.length) lines.splice(lines.length - 1, 0, `Бүтээгдэхүүн (сарын эхнээс): ${report.loans.byProduct.map(row => `${row.name} ${row.count} (${formatMnt(row.amount)})`).join('; ')}`);
  if (report.trusts) block('Итгэлцлийн хүсэлт', report.trusts);
  if (report.workload.length) lines.push(`Ажилтны ачаалал: ${report.workload.map(row => `${row.name} ${row.count}`).join(', ')}`, '');
  lines.push(`Админ самбар: ${adminUrl}`, '', 'Энэ имэйлийг автоматаар илгээв. Тохиргоог админ → Хяналтын самбараас өөрчилнө.');
  return lines.join('\n');
}

// ---------- service ----------
const LOAN_PROJECT = { _id: 0, createdAt: 1, status: 1, taskStatus: 1, taskOutcome: { code: '$taskOutcome.code' }, selectedProduct: 1, taskUpdatedAt: 1, amount: 1, assignee: { userId: '$assignee.userId', name: '$assignee.name' } };
const TRUST_PROJECT = { _id: 0, createdAt: 1, status: 1, amount: 1, assignee: { userId: '$assignee.userId', name: '$assignee.name' } };
const SYSTEM_ACTOR = { name: 'Систем', role: 'system' };
const cleanAdminUrl = value => { const url = String(value || '').replace(/[?#].*$/, '').trim(); return /^https?:\/\/[^\s"<>]+$/i.test(url) ? url : 'https://www.scm.mn/admin'; };

export function createDailyReport({
  SiteConfig, LoanRequest, TrustRequest, mailer, createLog = async () => {}, env = process.env, now = () => new Date(), logger = console,
  productNames = PRODUCTS_MAP, setIntervalFn = setInterval, clearIntervalFn = clearInterval,
}) {
  const adminUrl = () => cleanAdminUrl(env.ADMIN_APP_URL);
  const mailOn = () => Boolean(mailer?.send) && mailer.enabled !== false;
  const failures = new Map(); // day -> build failures in this process
  const testHits = new Map(); // userId -> timestamps
  let timer = null;
  let ticking = false;

  const readDoc = async () => normalizeStored((await SiteConfig.findOne({ key: DAILY_REPORT_KEY }).lean())?.value);
  const status = async () => {
    const { settings, lastSentDay, lastResult } = await readDoc();
    return { settings, lastSentDay, lastResult, mailerEnabled: mailOn(), timezone: DAILY_REPORT_TIMEZONE };
  };

  async function upsert(set) {
    const at = now();
    const update = () => SiteConfig.updateOne({ key: DAILY_REPORT_KEY }, {
      $set: { ...Object.fromEntries(Object.entries(set).map(([k, v]) => [`value.${k}`, v])), updatedAt: at },
      $setOnInsert: { label: 'Өглөөний тайлан (имэйл)', group: 'internal' },
    }, { upsert: true });
    try { await update(); } catch (error) { if (error?.code === 11000) await update(); else throw error; }
  }

  async function saveSettings(input) {
    const checked = validateSettings(input);
    if (!checked.ok) return { ok: false, errors: checked.errors };
    await upsert(checked.value);
    return { ok: true, ...(await status()) };
  }

  async function loadRows(includeTrust) {
    const run = (Model, project) => Model.aggregate([{ $match: {} }, { $sort: { createdAt: -1 } }, { $limit: ROW_CAP }, { $project: project }]);
    const [loanRows, trustRows] = await Promise.all([run(LoanRequest, LOAN_PROJECT), includeTrust ? run(TrustRequest, TRUST_PROJECT) : []]);
    return { loanRows, trustRows };
  }

  async function build({ includeTrust, at = now() }) {
    const rows = await loadRows(includeTrust);
    const report = buildReport({ ...rows, now: at, includeTrust, productNames });
    const options = { adminUrl: adminUrl() };
    return { report, subject: reportSubject(report), html: renderReportHtml(report, options), text: renderReportText(report, options) };
  }

  // Atomic: only one caller (across instances) gets true per claim. A day can be claimed when it was never claimed, or when an
  // earlier claim never completed and is stale (process died); a released failed attempt is gated by retryAtMs.
  async function claim(day, attempts = 0) {
    const at = now().getTime();
    const result = await SiteConfig.updateOne(
      {
        key: DAILY_REPORT_KEY,
        $and: [
          { $or: [{ 'value.lastSentDay': { $ne: day } }, { 'value.completedDay': { $ne: day }, 'value.claimedMs': { $lt: at - STALE_CLAIM_MS } }] },
          { $or: [{ 'value.retryAtMs': { $exists: false } }, { 'value.retryAtMs': { $lte: at } }] },
        ],
      },
      { $set: { 'value.lastSentDay': day, 'value.claimedMs': at, 'value.attemptDay': day, 'value.attempts': attempts + 1, updatedAt: now() } },
    );
    return (result?.modifiedCount ?? result?.nModified ?? 0) === 1;
  }
  const release = async (day, previous, retryAtMs = 0) => {
    await SiteConfig.updateOne({ key: DAILY_REPORT_KEY, 'value.lastSentDay': day }, { $set: { 'value.lastSentDay': previous, 'value.retryAtMs': retryAtMs } }).catch(() => {});
  };

  // One message per recipient so a bad address never blocks the others.
  async function deliver(built, recipients, { prefix = '' } = {}) {
    let sent = 0; let failed = 0;
    for (const to of recipients) {
      let outcome;
      try { outcome = await mailer.send({ to, subject: `${prefix}${built.subject}`, text: built.text, html: built.html, template: 'daily_report', reference: built.report.reportDay }); } catch { outcome = { result: 'failed' }; }
      if (outcome?.result === 'sent') sent += 1; else failed += 1;
    }
    return { sent, failed };
  }

  async function tick() {
    if (ticking) return { status: 'busy' };
    ticking = true;
    try {
      const state = await readDoc();
      const at = now();
      const decision = scheduleDecision(state, at);
      if (!decision.due) return { status: 'skipped', reason: decision.reason };
      if (state.retryAtMs > at.getTime()) return { status: 'skipped', reason: 'retry_wait' };
      const attempts = state.attemptDay === decision.today ? state.attempts : 0;
      if (attempts >= MAX_ATTEMPTS) return { status: 'skipped', reason: 'max_attempts' };
      const restore = state.lastSentDay === decision.today ? '' : state.lastSentDay;
      if (!mailOn()) return { status: 'skipped', reason: 'mail_disabled' };
      if (!state.settings.recipients.length) return { status: 'skipped', reason: 'no_recipients' };
      if ((failures.get(decision.today) || 0) >= MAX_BUILD_RETRIES) return { status: 'skipped', reason: 'build_failed' };
      if (!(await claim(decision.today, attempts))) return { status: 'skipped', reason: 'already_sent' };
      let built;
      try { built = await build({ includeTrust: state.settings.includeTrust, at }); } catch (error) {
        failures.set(decision.today, (failures.get(decision.today) || 0) + 1);
        logger.error?.(`[daily-report] build failed: ${String(error?.message || error).slice(0, 120)}`);
        if ((failures.get(decision.today) || 0) < MAX_BUILD_RETRIES) await release(decision.today, restore);
        else await upsert({ lastResult: { at: now(), ok: false, sent: 0, failed: state.settings.recipients.length } });
        return { status: 'failed', reason: 'build_failed' };
      }
      const { sent, failed } = await deliver(built, state.settings.recipients);
      const lastResult = { at: now(), ok: sent > 0 && failed === 0, sent, failed };
      if (sent > 0) await upsert({ lastResult, completedDay: decision.today, retryAtMs: 0 }).catch(() => {});
      else {
        await upsert({ lastResult }).catch(() => {});
        // Nobody received it: give the day back so a later tick retries (bounded by MAX_ATTEMPTS, spaced RETRY_GAP_MS).
        if (attempts + 1 < MAX_ATTEMPTS) await release(decision.today, restore, now().getTime() + RETRY_GAP_MS);
      }
      try { await createLog(SYSTEM_ACTOR, 'daily_report_sent', `day=${decision.today} sent=${sent} failed=${failed}`); } catch { /* log failures are non-fatal */ }
      logger.info?.(`[daily-report] day=${decision.today} sent=${sent} failed=${failed}`);
      return { status: 'sent', day: decision.today, sent, failed };
    } finally { ticking = false; }
  }

  // Never throws into the process; the interval is unref'd so it cannot keep the process alive.
  function start() {
    if (timer) return false;
    timer = setIntervalFn(() => { tick().catch(error => logger.error?.(`[daily-report] tick failed: ${String(error?.message || error).slice(0, 120)}`)); }, TICK_MS);
    timer?.unref?.();
    return true;
  }
  function stop() { if (timer) { clearIntervalFn(timer); timer = null; } }

  async function preview({ includeTrust } = {}) {
    const state = await readDoc();
    return build({ includeTrust: typeof includeTrust === 'boolean' ? includeTrust : state.settings.includeTrust });
  }

  const limited = userId => {
    const at = now().getTime();
    const hits = (testHits.get(userId) || []).filter(time => at - time < TEST_LIMIT.windowMs);
    if (hits.length >= TEST_LIMIT.max) { testHits.set(userId, hits); return true; }
    hits.push(at); testHits.set(userId, hits);
    if (testHits.size > 500) testHits.clear();
    return false;
  };

  // Test send never touches lastSentDay. `to`: a saved recipient, or (default) the requesting admin's own email.
  async function sendTest({ user, to }) {
    if (!mailOn()) return { status: 503, body: { message: 'Имэйл тохируулагдаагүй байна (SMTP).' } };
    const state = await readDoc();
    let target = typeof to === 'string' ? to.trim().toLowerCase() : '';
    if (target) { if (!state.settings.recipients.includes(target)) return { status: 400, body: { message: 'Хүлээн авагч хадгалсан жагсаалтад байхгүй байна.' } }; }
    else {
      target = typeof user?.email === 'string' ? user.email.trim().toLowerCase() : '';
      if (!isValidEmailAddress(target)) return { status: 400, body: { message: 'Таны бүртгэлд имэйл хаяг алга. Жагсаалтаас хүлээн авагч сонгоно уу.' } };
    }
    if (limited(String(user?._id || user?.email || 'admin'))) return { status: 429, body: { message: 'Туршилтын хүсэлт хэт олширлоо. Түр хүлээгээд дахин оролдоно уу.' } };
    const built = await build({ includeTrust: state.settings.includeTrust });
    const { sent, failed } = await deliver(built, [target], { prefix: '[Туршилт] ' });
    await upsert({ lastResult: { at: now(), ok: sent > 0 && failed === 0, sent, failed, test: true } }).catch(() => {});
    return sent > 0 ? { status: 200, body: { sent, failed } } : { status: 502, body: { message: 'Туршилтын имэйл илгээж чадсангүй.', sent, failed } };
  }

  return { status, saveSettings, preview, sendTest, tick, start, stop, claim, build };
}

// ---------- routes ----------
export function registerDailyReportRoutes({ app, service, authenticateUser, requireAdmin, createLog = async () => {}, logger = console }) {
  const guard = [authenticateUser, requireAdmin];
  const fail = (res, error, message) => { logger.error?.(`[daily-report] ${String(error?.message || error).slice(0, 120)}`); return res.status(500).json({ message }); };

  app.get('/api/admin/daily-report', ...guard, async (_req, res) => {
    try { res.set('Cache-Control', 'no-store'); return res.json(await service.status()); } catch (error) { return fail(res, error, 'Тохиргоо ачаалж чадсангүй.'); }
  });
  app.put('/api/admin/daily-report', ...guard, async (req, res) => {
    try {
      const result = await service.saveSettings(req.body);
      if (!result.ok) return res.status(400).json({ message: Object.values(result.errors)[0] || 'Буруу өгөгдөл.', errors: result.errors });
      await createLog(req.user, 'daily_report_settings', `enabled=${result.settings.enabled} recipients=${result.settings.recipients.length} time=${result.settings.sendTime} days=${result.settings.days}`);
      const { ok, ...body } = result;
      return res.json(body);
    } catch (error) { return fail(res, error, 'Тохиргоо хадгалж чадсангүй.'); }
  });
  app.get('/api/admin/daily-report/preview', ...guard, async (req, res) => {
    try {
      const includeTrust = req.query?.includeTrust === '1' ? true : req.query?.includeTrust === '0' ? false : undefined;
      const built = await service.preview({ includeTrust });
      res.set({ 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox", 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' });
      return res.status(200).send(built.html);
    } catch (error) { return fail(res, error, 'Урьдчилан харах тайлан үүсгэж чадсангүй.'); }
  });
  app.post('/api/admin/daily-report/test', ...guard, async (req, res) => {
    try {
      const result = await service.sendTest({ user: req.user, to: req.body?.to });
      if (result.status === 200) await createLog(req.user, 'daily_report_test', `sent=${result.body.sent} failed=${result.body.failed}`);
      return res.status(result.status).json(result.body);
    } catch (error) { return fail(res, error, 'Туршилтын имэйл илгээж чадсангүй.'); }
  });
}
