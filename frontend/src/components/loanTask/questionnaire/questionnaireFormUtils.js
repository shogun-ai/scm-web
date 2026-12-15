// Relative import (same module as '@shared/...') so these helpers also run under `node --test`.
import { defaultTableRows, isFieldVisible, questionnaireFields } from '../../../../../shared/loanQuestionnaireSchema.js';

// ---- Visual tokens: the public scm.mn theme variables (--ink*, --cta, --accent*, --hairline*, --paper*) ----
export const INPUT = 'block w-full min-h-11 rounded-xl border bg-white px-3.5 py-2 text-[15px] leading-6 text-[color:var(--ink)] shadow-[0_1px_2px_rgb(var(--ink-rgb)/0.04)] outline-none transition-[border-color,box-shadow] duration-150 placeholder:text-[color:rgb(var(--ink-3-rgb)/0.5)] hover:border-[color:rgb(var(--ink-rgb)/0.3)] focus:border-[color:rgb(var(--accent-rgb)/0.8)] focus:ring-4 focus:ring-[rgb(var(--accent-rgb)/0.16)] disabled:cursor-not-allowed disabled:bg-[color:var(--paper)] disabled:text-[color:var(--ink-3)]';
export const INPUT_OK = 'border-[color:var(--hairline-strong)]';
export const INPUT_BAD = 'border-red-500 hover:border-red-600 focus:border-red-600 focus:ring-red-500/15';
export const LABEL = 'mb-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[13px] font-medium leading-5 text-[color:var(--ink-2)]';
export const CARD = 'rounded-[24px] border border-[color:var(--hairline)] bg-white/90 shadow-[0_1px_0_rgb(255_255_255/0.9)_inset,0_24px_60px_-40px_rgb(var(--shadow-rgb)/0.35),0_2px_6px_-2px_rgb(var(--shadow-rgb)/0.06)]';

// 12-column layout from the schema `width` hints: 1 column on phones, 2 on tablets, the hint from lg up.
export const WIDTH_SPAN = { full: 'sm:col-span-12', half: 'sm:col-span-6', third: 'sm:col-span-6 lg:col-span-4', quarter: 'sm:col-span-6 lg:col-span-3' };
export const spanOf = field => `col-span-12 ${WIDTH_SPAN[field?.width] || WIDTH_SPAN.half}`;

export const idOf = path => `q-${String(path).replace(/[^a-zA-Z0-9]+/g, '-')}`;
export const sectionDomId = id => `sec-${id}`;
export const NUMERIC = ['money', 'int', 'decimal'];
// Every table starts with at least its default number of (empty) visible rows; empty rows are dropped on save.
export const withDefaultRows = (formType, answers) => {
  const out = { ...(answers || {}) };
  for (const field of questionnaireFields(formType)) {
    if (field.type !== 'table') continue;
    const list = Array.isArray(out[field.key]) ? out[field.key] : [];
    const wanted = defaultTableRows(field);
    if (list.length < wanted) out[field.key] = [...list, ...Array.from({ length: wanted - list.length }, () => ({}))];
  }
  return out;
};
export const rowFilled = row => Object.entries(row || {}).some(([key, value]) => key !== 'auto' && value !== undefined && value !== null && String(value).trim() !== '');
export const hasValue = value => (Array.isArray(value) ? value.some(rowFilled) || (value.length > 0 && typeof value[0] !== 'object') : value !== undefined && value !== null && String(value).trim() !== '');
export const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export const parseNumber = value => { const number = Number(String(value ?? '').replace(/[\s,'₮]/g, '')); return String(value ?? '').trim() !== '' && Number.isFinite(number) ? number : undefined; };
// Display-only digit grouping ("12 500 000"); the schema parser strips the spaces again.
export const groupDigits = value => {
  const number = parseNumber(value);
  if (number === undefined) return String(value ?? '');
  const [whole, fraction] = String(Math.abs(number)).split('.');
  return `${number < 0 ? '-' : ''}${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}${fraction ? `.${fraction}` : ''}`;
};

// ---- Progress (presentation only; validation stays in the shared schema) ----
export const isFieldFilled = (field, value) => {
  if (field.type === 'table') return Array.isArray(value) && value.some(rowFilled);
  if (field.type === 'multiselect') return Array.isArray(value) && value.length > 0;
  if (field.type === 'option_text') return Boolean(value && typeof value === 'object' && (value.type || String(value.note || '').trim()));
  return hasValue(value);
};
// Fields the applicant fills in a section (system, computed and the read-only address list excluded).
export const fillableFields = (section, answers) => (section?.fields || []).filter(field => !field.system && field.type !== 'computed' && field.type !== 'addresses' && isFieldVisible(field, answers));
export function sectionProgress(section, answers, errors = {}) {
  const fields = fillableFields(section, answers);
  const filled = fields.filter(field => isFieldFilled(field, answers?.[field.key])).length;
  const missingRequired = fields.filter(field => field.required && !isFieldFilled(field, answers?.[field.key])).length;
  const keys = new Set((section?.fields || []).map(field => field.key));
  const errorCount = Object.keys(errors || {}).filter(path => keys.has(path.split('.')[0])).length;
  const total = fields.length;
  const state = errorCount ? 'error' : total && filled === total ? 'done' : filled > 0 ? 'partial' : 'empty';
  return { total, filled, missingRequired, errorCount, state };
}
export function overallProgress(sections, answers) {
  let total = 0;
  let filled = 0;
  for (const section of sections || []) {
    if (section.system) continue;
    const progress = sectionProgress(section, answers);
    total += progress.total;
    filled += progress.filled;
  }
  return { total, filled, percent: total ? Math.round((filled / total) * 100) : 0 };
}

// ---- Repeating tables: one compact line per row on wide screens when the columns fit, otherwise cards ----
const MIN_COLUMN = { text: 140, textarea: 180, select: 140, month: 150, date: 150, phone: 120, register: 130, money: 130, int: 90, decimal: 90, yesno: 130, email: 160, iban: 200 };
const FR_COLUMN = { text: 1.5, textarea: 2, select: 1.2, month: 1.4, date: 1.4, phone: 1, register: 1, money: 1.1, int: 0.8, decimal: 0.8, yesno: 1, email: 1.4, iban: 1.6 };
const wideText = column => column.type === 'text' && (column.max || 0) >= 200;
const shortText = column => column.type === 'text' && (column.max || 160) <= 60;
const minOf = column => (wideText(column) ? 180 : shortText(column) ? 110 : MIN_COLUMN[column.type] || 140);
const frOf = column => (wideText(column) ? 2 : shortText(column) ? 1 : FR_COLUMN[column.type] || 1.4);
export const mainColumns = field => (field?.columns || []).filter(column => !column.showWhen);
export const companionColumns = field => (field?.columns || []).filter(column => column.showWhen);
export const ROW_LAYOUT_MAX = 800;
export function tableLayout(field) {
  if (field?.layout === 'cards') return 'cards';
  const columns = mainColumns(field);
  const width = columns.reduce((sum, column) => sum + minOf(column), 0) + Math.max(0, columns.length - 1) * 12;
  return columns.length && width <= ROW_LAYOUT_MAX ? 'rows' : 'cards';
}
export const tableTemplate = field => mainColumns(field).map(column => `minmax(0,${frOf(column)}fr)`).join(' ');

// ---- Link lifetime ----
export function timeLeft(expiresAt, now = Date.now()) {
  const end = new Date(expiresAt).getTime();
  if (!expiresAt || !Number.isFinite(end)) return null;
  const ms = end - now;
  if (ms <= 0) return { ms: 0, label: 'Хугацаа дууссан', urgent: true };
  const minutes = Math.floor(ms / 60000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const mins = minutes % 60;
  const label = days > 0 ? `${days} хоног ${hours} цаг` : hours > 0 ? `${hours} цаг ${mins} мин` : `${Math.max(1, mins)} мин`;
  return { ms, label: `${label} үлдсэн`, urgent: ms < 6 * 3600 * 1000 };
}

// ---- Row packing: schema widths are hints; on wide screens each row is stretched to the full 12 columns ----
const LG_UNITS = { full: 12, half: 6, third: 4, quarter: 3 };
export const LG_SPAN = { 1: 'lg:col-span-1', 2: 'lg:col-span-2', 3: 'lg:col-span-3', 4: 'lg:col-span-4', 5: 'lg:col-span-5', 6: 'lg:col-span-6', 7: 'lg:col-span-7', 8: 'lg:col-span-8', 9: 'lg:col-span-9', 10: 'lg:col-span-10', 11: 'lg:col-span-11', 12: 'lg:col-span-12' };
const SM_SPAN = units => (units >= 12 ? 'sm:col-span-12' : 'sm:col-span-6');
// fields -> { [key]: className } for the visible, rendered fields; a row that does not fill 12 columns shares the leftover evenly.
export function packFields(fields, values) {
  const out = {};
  let row = [];
  let used = 0;
  const flush = () => {
    const left = 12 - used;
    if (row.length && left > 0) {
      const each = Math.floor(left / row.length);
      row.forEach((item, index) => { item.units += each + (index === row.length - 1 ? left - each * row.length : 0); });
    }
    row.forEach(item => { out[item.key] = `col-span-12 ${SM_SPAN(LG_UNITS[item.width] || 6)} ${LG_SPAN[item.units]}`; });
    row = []; used = 0;
  };
  for (const field of fields || []) {
    if (field.type === 'addresses' || !isFieldVisible(field, values)) continue;
    const units = field.type === 'table' ? 12 : LG_UNITS[field.width] || 6;
    if (used + units > 12) flush();
    row.push({ key: field.key, width: field.type === 'table' ? 'full' : field.width, units });
    used += units;
    if (used === 12) flush();
  }
  flush();
  return out;
}

// ---- Locale-independent date for the applicant (some browsers lack mn-MN formatting) ----
export function formatDateTime(value) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return '';
  const pad = number => String(number).padStart(2, '0');
  return `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
export function formatTime(value) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return '';
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

// ---- Money input hygiene (client side; the schema parser itself strips spaces and commas) ----
const CLEAN_NUMBER = /^\s*-?\d[\d\s]*(\.\d+)?\s*₮?\s*$/;
export const isCleanNumber = value => typeof value === 'number' ? Number.isFinite(value) : CLEAN_NUMBER.test(String(value ?? ''));
// "12 500 000 ₮" -> "12500000"; anything else (commas, exponents, letters) is returned untouched.
export const cleanMoney = value => (typeof value === 'string' && value.trim() && CLEAN_NUMBER.test(value) ? value.replace(/[\s₮]/g, '') : value);
export const MONEY_COMMA_ERROR = 'Тоог таслалгүй оруулна уу (жишээ: 1500000 эсвэл 1500000.50).';
const moneyBad = value => typeof value === 'string' && value.trim() !== '' && !CLEAN_NUMBER.test(value) && /[,eE]/.test(value);
// { path: message } for money values a comma/exponent would silently change (e.g. "1,5" -> 15).
export function moneyIssues(fields, answers) {
  const out = {};
  for (const field of fields || []) {
    if (field.type === 'money' && moneyBad(answers?.[field.key])) out[field.key] = MONEY_COMMA_ERROR;
    if (field.type === 'table' && Array.isArray(answers?.[field.key])) {
      answers[field.key].forEach((row, index) => { for (const column of field.columns) if (column.type === 'money' && moneyBad(row?.[column.key])) out[`${field.key}.${index}.${column.key}`] = MONEY_COMMA_ERROR; });
    }
  }
  return out;
}
// Payload copy with money sent as plain digit strings (no grouping spaces / ₮).
export function cleanPayloadMoney(fields, payload) {
  const out = { ...payload };
  for (const field of fields || []) {
    if (field.type === 'money' && out[field.key] !== undefined) out[field.key] = cleanMoney(out[field.key]);
    if (field.type === 'table' && Array.isArray(out[field.key]) && field.columns.some(column => column.type === 'money')) {
      out[field.key] = out[field.key].map(row => {
        if (!row || typeof row !== 'object') return row;
        const next = { ...row };
        for (const column of field.columns) if (column.type === 'money' && next[column.key] !== undefined) next[column.key] = cleanMoney(next[column.key]);
        return next;
      });
    }
  }
  return out;
}

// Comparable value for "did the applicant change this?": empty rows/strings ignored, clean numbers compared as numbers.
export function meaningfulValue(value) {
  if (Array.isArray(value)) {
    const rows = value.filter(row => !row || typeof row !== 'object' || rowFilled(row)).map(row => (row && typeof row === 'object' ? Object.fromEntries(Object.entries(row).filter(([key]) => key !== 'auto').map(([key, cell]) => [key, meaningfulValue(cell)])) : meaningfulValue(row)));
    return rows.length ? rows : undefined;
  }
  if (value === '' || value === null) return undefined;
  if (typeof value === 'string' && CLEAN_NUMBER.test(value)) return Number(value.replace(/[\s₮]/g, ''));
  return value;
}

// ---- Draft sanitization: one invalid field must not block saving everything else ----
// `validate(payload)` -> { ok, errors } (non-final schema validation). Invalid values fall back to the last saved value
// (or are left out); extra `issues` (e.g. moneyIssues) are treated the same way. Returns { ok, payload, replaced }.
export function sanitizeDraft(payload, lastSaved, validate, issues = {}) {
  const saved = lastSaved && typeof lastSaved === 'object' ? lastSaved : {};
  const out = { ...payload };
  const first = validate(out);
  const paths = [...new Set([...Object.keys(first.ok ? {} : first.errors || {}), ...Object.keys(issues || {})])];
  if (paths.includes('_form')) return { ok: false, payload: out, replaced: [] };
  const replaced = [];
  for (const path of paths) {
    const [key, row, column] = path.split('.');
    if (row !== undefined && column !== undefined && Array.isArray(out[key])) {
      out[key] = out[key].map((entry, index) => {
        if (index !== Number(row) || !entry || typeof entry !== 'object') return entry;
        const next = { ...entry };
        const previous = saved[key]?.[index]?.[column];
        if (previous !== undefined) next[column] = previous; else delete next[column];
        return next;
      });
    } else if (saved[key] !== undefined) out[key] = saved[key];
    else delete out[key];
    replaced.push(path);
  }
  const second = replaced.length ? validate(out) : first;
  return { ok: Boolean(second.ok), payload: out, replaced };
}
export const retryDelay = (retryAfterHeader, fallback = 45000) => {
  const seconds = Number(retryAfterHeader);
  return Number.isFinite(seconds) && seconds > 0 ? Math.min(15 * 60, seconds) * 1000 : fallback;
};
