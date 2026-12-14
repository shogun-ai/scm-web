import { defaultTableRows, questionnaireFields } from '@shared/loanQuestionnaireSchema';

export const INPUT = 'block w-full min-h-11 rounded-xl border bg-white px-3 py-2 text-base text-slate-900 placeholder:text-slate-400 focus:border-[#003B5C] focus:outline-none focus:ring-2 focus:ring-[#003B5C]/25 disabled:bg-slate-100 disabled:text-slate-500';
export const idOf = path => `q-${String(path).replace(/[^a-zA-Z0-9]+/g, '-')}`;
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

