// A4 print view of a confirmed detailed questionnaire ("Зээлдэгчийн анкет", loan policy appendix 1.3). Pure: returns an HTML document string.
// Staff edits are intentionally not marked here (they live in the audit log); nothing is masked: this is the document the applicant signs.
import { displayScalar, getQuestionnaireForm, isFieldVisible, shareholderPercentTotal } from '../../../../../shared/loanQuestionnaireSchema.js';

export const PRINT_COMPANY = 'Солонго Капитал ББСБ ХХК';
export const PRINT_APPENDIX = 'Зээлийн бодлого журмын хавсралт 1.3';
export const PRINT_TITLES = { individual: 'ЗЭЭЛДЭГЧИЙН АНКЕТ', organization: 'ЗЭЭЛДЭГЧИЙН АНКЕТ – Хуулийн этгээд' };
export const PRINT_CONFIRM_TEXT = 'ДЭЭРХ МЭДЭЭЛЛИЙГ ҮНЭН ЗӨВ БОЛОХЫГ БАТЛАЖ БАЙНА.';
export const PRINT_WARNING = 'Анкетыг хэвлээд харилцагчаар гарын үсэг зуруулж, зээлийн хувийн хэрэгт хавсаргана уу.';

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ESC[char]);
export const ubDate = value => {
  const time = value ? new Date(value).getTime() : Number.NaN;
  return Number.isFinite(time) ? new Date(time + 8 * 3600 * 1000).toISOString().slice(0, 10) : '';
};
const isEmpty = value => value === undefined || value === null || value === '' || (Array.isArray(value) && !value.length);
const blankRows = field => Math.max(2, Math.min(field.suggestedRows || 3, field.maxRows || 3));

const CSS = `
@page { size: A4; margin: 13mm 12mm 17mm; @bottom-left { content: "__REF__"; font: 9px Arial; color: #333; } @bottom-right { content: counter(page) " / " counter(pages); font: 9px Arial; color: #333; } }
* { box-sizing: border-box; }
body { margin: 0; font: 11px/1.4 Arial, Helvetica, sans-serif; color: #000; background: #fff; }
.head { display: flex; align-items: center; justify-content: space-between; gap: 12px; border-bottom: 1.5px solid #000; padding-bottom: 8px; }
.head img { height: 38px; width: auto; display: block; }
.head .co { text-align: right; font-size: 10px; } .head .co b { display: block; font-size: 12px; }
h1 { margin: 12px 0 4px; text-align: center; font-size: 16px; letter-spacing: .5px; }
.meta { display: grid; grid-template-columns: 1fr 1fr; gap: 3px 16px; margin: 8px 0 10px; font-size: 10.5px; }
.meta span { color: #333; } .meta b { font-weight: 700; }
section { margin: 0 0 10px; break-inside: avoid; page-break-inside: avoid; }
section.long { break-inside: auto; page-break-inside: auto; }
h2 { margin: 0 0 4px; padding: 2px 6px; font-size: 11.5px; background: #e6e6e6; border: 1px solid #000; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.note { margin: 0 0 4px; font-size: 10px; color: #333; }
.grid { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 18px; }
.f { break-inside: avoid; min-width: 0; } .f.wide { grid-column: 1 / -1; }
.f .l { display: block; font-size: 9.5px; color: #222; }
.f .v { display: block; min-height: 15px; border-bottom: 1px solid #000; padding: 1px 2px; word-break: break-word; white-space: pre-wrap; }
h3 { margin: 8px 0 3px; font-size: 10.5px; }
table { width: 100%; border-collapse: collapse; margin: 0 0 6px; table-layout: auto; }
th, td { border: 1px solid #000; padding: 3px 4px; text-align: left; vertical-align: top; font-size: 9.5px; word-break: break-word; }
th { background: #efefef; font-weight: 700; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
td.b { height: 17px; }
tr { break-inside: avoid; }
.sum { font-size: 10px; margin: -2px 0 6px; text-align: right; }
.sign { margin-top: 14px; break-inside: avoid; page-break-inside: avoid; }
.sign .c { font-weight: 700; margin: 0 0 14px; }
.sign p { margin: 0 0 16px; } .sign .dots { letter-spacing: 1px; }
.foot { display: none; font-size: 9px; color: #333; border-top: 1px solid #999; padding-top: 3px; justify-content: space-between; }
@media screen { body { max-width: 794px; margin: 12px auto; padding: 0 12px; } .foot { display: flex; margin-top: 12px; } }
`;

function fieldHtml(field, answers) {
  const raw = answers[field.key];
  let value = isEmpty(raw) ? '' : displayScalar(field, raw);
  // The chosen residence is printed with its address text (the typed address field is only shown for «Өөр хаяг»).
  if (field.type === 'residence' && value && raw !== 'other' && answers.residenceAddress) value = `${value}: ${answers.residenceAddress}`;
  const wide = ['textarea', 'multiselect', 'option_text', 'addresses', 'residence'].includes(field.type) || String(field.label).length > 48;
  return `<div class="f${wide ? ' wide' : ''}"><span class="l">${esc(field.label)}</span><span class="v">${esc(value)}</span></div>`;
}

function tableHtml(field, answers) {
  const rows = Array.isArray(answers[field.key]) ? answers[field.key].filter(row => row && typeof row === 'object') : [];
  const data = rows.length ? rows : Array.from({ length: blankRows(field) }, () => ({}));
  const head = `<tr><th style="width:22px">№</th>${field.columns.map(column => `<th>${esc(column.label)}</th>`).join('')}</tr>`;
  const body = data.map((row, index) => `<tr><td>${index + 1}</td>${field.columns.map(column => { const value = isEmpty(row[column.key]) || !isFieldVisible(column, row) ? '' : displayScalar(column, row[column.key]); return `<td${value ? '' : ' class="b"'}>${esc(value)}</td>`; }).join('')}</tr>`).join('');
  const sum = field.percentTotal && rows.length && shareholderPercentTotal(rows).hasValues ? `<p class="sum">Нийт эзлэх хувь: <b>${shareholderPercentTotal(rows).total}%</b></p>` : '';
  return `<h3>${esc(field.label)}</h3><table><thead>${head}</thead><tbody>${body}</tbody></table>${sum}`;
}

export function buildPrintHtml({ formType, answers = {}, requestNo = '', productName = '', submittedAt = null, confirmedAt = null, confirmedBy = '', logoUrl = '' } = {}) {
  const form = getQuestionnaireForm(formType);
  if (!form) throw new Error('Unknown questionnaire form');
  const sections = form.sections.filter(section => !section.system && isFieldVisible(section, answers)).map((section, index) => {
    const visible = section.fields.filter(field => isFieldVisible(field, answers));
    const scalars = visible.filter(field => field.type !== 'table');
    const tables = visible.filter(field => field.type === 'table');
    const long = tables.some(field => (answers[field.key]?.length || 0) > 4);
    return `<section${long ? ' class="long"' : ''}><h2>${index + 1}. ${esc(section.title)}</h2>${section.note ? `<p class="note">${esc(section.note)}</p>` : ''}`
      + (scalars.length ? `<div class="grid">${scalars.map(field => fieldHtml(field, answers)).join('')}</div>` : '')
      + tables.map(field => tableHtml(field, answers)).join('') + '</section>';
  }).join('');
  const title = PRINT_TITLES[formType] || PRINT_TITLES.individual;
  const logo = logoUrl ? `<img src="${esc(logoUrl)}" alt="Солонго Капитал">` : `<b>${esc(PRINT_COMPANY)}</b>`;
  return `<!doctype html><html lang="mn"><head><meta charset="utf-8"><title>${esc(title)} — ${esc(requestNo)}</title><style>${CSS.replace('__REF__', `${title} · № ${String(requestNo).replace(/[^A-Za-z0-9-]/g, '')}`)}</style></head><body>
<div class="head">${logo}<div class="co"><b>${esc(PRINT_COMPANY)}</b>${esc(PRINT_APPENDIX)}</div></div>
<h1>${esc(title)}</h1>
<div class="meta"><div><span>Хүсэлтийн дугаар: </span><b>${esc(requestNo)}</b></div><div><span>Бүтээгдэхүүн: </span><b>${esc(productName)}</b></div>
<div><span>Ирүүлсэн огноо: </span><b>${esc(ubDate(submittedAt))}</b></div><div><span>Баталгаажуулсан огноо: </span><b>${esc(ubDate(confirmedAt))}</b></div></div>
${sections}
<div class="sign"><p class="c">${esc(PRINT_CONFIRM_TEXT)}</p>
<p>Өргөдөл гаргагчийн гарын үсэг: <span class="dots">........................</span> /<span class="dots">..........................</span>/ Огноо: <span class="dots">....</span>/<span class="dots">....</span>/<span class="dots">....</span></p>
<p>Хүсэлт хүлээн авсан ажилтан: <span class="dots">........................</span> /<span class="dots">..........................</span>/</p>
<p>Баталгаажуулсан ажилтан: <b>${esc(confirmedBy)}</b> ${esc(ubDate(confirmedAt))}</p></div>
<div class="foot"><span>${esc(PRINT_COMPANY)} · ${esc(title)}</span><span>Хүсэлт № ${esc(requestNo)}</span></div>
</body></html>`;
}

