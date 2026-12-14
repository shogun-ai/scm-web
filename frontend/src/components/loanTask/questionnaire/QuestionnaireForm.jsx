import { AlertTriangle, Plus, Sparkles, Trash2 } from 'lucide-react';
import { SHAREHOLDER_TOTAL_WARNING, formatMoneyMn, shareholderPercentTotal } from '@shared/loanQuestionnaireSchema';
import { INPUT, NUMERIC, idOf, rowFilled, same } from './questionnaireFormUtils';

export function AutoHint() {
  return <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 align-middle text-[11px] font-medium text-sky-800"><Sparkles size={11} aria-hidden="true" />Автоматаар бөглөсөн</span>;
}

// One input control (no label); labels/legends are rendered by the caller so tables and plain fields share it.
function Control({ field, id, value, onChange, error, disabled }) {
  const invalid = Boolean(error);
  const common = { id, disabled, 'aria-invalid': invalid || undefined, 'aria-describedby': invalid ? `${id}-err` : undefined };
  const border = invalid ? 'border-red-500' : 'border-slate-300';
  const type = field.type;
  if (type === 'textarea') return <textarea {...common} rows={3} maxLength={field.max} value={value ?? ''} onChange={event => onChange(event.target.value)} className={`${INPUT} ${border}`} />;
  if (type === 'select') {
    return <select {...common} value={value ?? ''} onChange={event => onChange(event.target.value)} className={`${INPUT} ${border}`}>
      <option value="">Сонгох</option>{field.options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>;
  }
  if (type === 'yesno') {
    return <div {...common} role="radiogroup" className="flex gap-3">{[['yes', 'Тийм'], ['no', 'Үгүй']].map(([key, label]) => <label key={key} className={`flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border px-4 text-sm font-medium ${value === key ? 'border-[#003B5C] bg-[#003B5C] text-white' : `${border} bg-white text-slate-800`}`}>
      <input type="radio" name={id} value={key} checked={value === key} disabled={disabled} onChange={() => onChange(key)} className="sr-only" />{label}</label>)}</div>;
  }
  if (type === 'multiselect') {
    const list = Array.isArray(value) ? value : [];
    return <div {...common} role="group" className="flex flex-wrap gap-2">{field.options.map(option => <label key={option.value} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 text-sm ${list.includes(option.value) ? 'border-[#003B5C] bg-[#003B5C]/10 font-medium text-[#003B5C]' : `${border} bg-white text-slate-800`}`}>
      <input type="checkbox" checked={list.includes(option.value)} disabled={disabled} onChange={event => onChange(event.target.checked ? [...list, option.value] : list.filter(item => item !== option.value))} className="h-4 w-4 accent-[#003B5C]" />{option.label}</label>)}</div>;
  }
  if (type === 'option_text') {
    const current = value && typeof value === 'object' ? value : {};
    return <div className="grid gap-2 sm:grid-cols-2">
      <select {...common} aria-label={field.label} value={current.type ?? ''} onChange={event => onChange({ ...current, type: event.target.value })} className={`${INPUT} ${border}`}>
        <option value="">Сонгох</option>{field.options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
      <input id={`${id}-note`} disabled={disabled} maxLength={200} aria-label={`${field.label} — тайлбар`} placeholder="Тайлбар (заавал биш)" value={current.note ?? ''} onChange={event => onChange({ ...current, note: event.target.value })} className={`${INPUT} ${border}`} />
    </div>;
  }
  const html = { phone: ['tel', 'tel'], email: ['email', 'email'], date: ['date', undefined], register: ['text', undefined] }[type] || ['text', undefined];
  const numeric = NUMERIC.includes(type);
  return <input {...common} type={numeric ? 'text' : html[0]} autoComplete={html[1]} inputMode={numeric ? (type === 'decimal' ? 'decimal' : 'numeric') : (type === 'phone' ? 'tel' : undefined)}
    maxLength={numeric || type === 'date' ? undefined : (field.max || (type === 'register' ? 12 : 120))} placeholder={type === 'register' ? 'УБ90050112' : undefined} value={value ?? ''}
    onChange={event => onChange(event.target.value)} className={`${INPUT} ${border} ${type === 'register' ? 'uppercase' : ''}`} />;
}

const GROUP_TYPES = ['yesno', 'multiselect', 'option_text'];

export function FieldRow({ field, path, value, onChange, error, auto, disabled, computedValue }) {
  const id = idOf(path);
  const label = <>{field.label}{field.required && <span className="text-red-600" aria-hidden="true"> *</span>}{auto && <AutoHint />}</>;
  if (field.type === 'computed') {
    return <div className="rounded-xl bg-slate-100 px-3 py-2"><p className="text-xs font-medium text-slate-600">{field.label} <span className="font-normal">(автоматаар бодогдоно)</span></p><p className="text-lg font-semibold text-slate-900" aria-live="polite">{formatMoneyMn(computedValue ?? 0)} ₮</p></div>;
  }
  if (field.system) {
    return <div className="rounded-xl bg-slate-100 px-3 py-2"><p className="text-xs font-medium text-slate-600">{field.label}{auto && <AutoHint />}</p><p className="text-base font-semibold text-slate-900">{value === undefined || value === '' ? '—' : String(value)}</p></div>;
  }
  const control = <Control field={field} id={id} value={value} onChange={onChange} error={error} disabled={disabled} />;
  return <div className={['textarea'].includes(field.type) ? 'sm:col-span-2' : ''}>
    {GROUP_TYPES.includes(field.type)
      ? <fieldset className="min-w-0"><legend className="mb-1 text-sm font-medium text-slate-800">{label}</legend>{control}</fieldset>
      : <><label htmlFor={id} className="mb-1 block text-sm font-medium text-slate-800">{label}</label>{control}</>}
    {error && <p id={`${id}-err`} role="alert" className="mt-1 text-sm text-red-700">{error}</p>}
  </div>;
}

export function TableField({ field, rows, initialRows, auto, onChange, errors, disabled }) {
  const list = Array.isArray(rows) ? rows : [];
  const update = (index, key, value) => onChange(list.map((row, position) => (position === index ? { ...row, [key]: value } : row)));
  const remove = index => onChange(list.filter((_, position) => position !== index));
  const tableError = errors[field.key];
  const filledRows = list.filter(rowFilled).length;
  const percent = field.percentTotal ? shareholderPercentTotal(list) : null;
  return <div>
    <h4 className="mb-2 text-sm font-semibold text-slate-800">{field.label}{auto && <AutoHint />}</h4>
    {field.suggestedRows > 1 && <p className="mb-2 text-xs text-slate-600">{field.suggestedRows} мөр бөглөнө үү.{filledRows < field.suggestedRows && <span className="ml-1 font-medium text-amber-800" role="status">Одоогоор {filledRows} мөр бөглөгдсөн байна.</span>}</p>}
    {field.percentTotal && <p role="status" aria-live="polite" className={`mb-2 rounded-lg px-3 py-2 text-sm ${percent.warn ? 'bg-amber-50 font-medium text-amber-900' : 'bg-slate-100 text-slate-700'}`}>Эзлэх хувийн нийлбэр: <strong>{percent.total}%</strong>{percent.warn && <> — {SHAREHOLDER_TOTAL_WARNING}</>}</p>}
    {list.length === 0 && <p className="mb-2 rounded-xl border border-dashed border-slate-300 px-3 py-3 text-sm text-slate-500">Мөр нэмээгүй байна.</p>}
    <ol className="space-y-3">{list.map((row, index) => {
      const rowAuto = row.auto === true && same(row, initialRows?.[index]);
      return <li key={index} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
        <div className="mb-2 flex items-center justify-between gap-2"><p className="text-xs font-semibold text-slate-600">{index + 1}-р мөр{rowAuto && <AutoHint />}</p>
          <button type="button" disabled={disabled} onClick={() => remove(index)} className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-xs font-medium text-red-700 hover:bg-red-50" aria-label={`${field.label}: ${index + 1}-р мөрийг хасах`}><Trash2 size={14} aria-hidden="true" />Хасах</button></div>
        <div className="grid gap-3 sm:grid-cols-2">{field.columns.map(column => {
          const path = `${field.key}.${index}.${column.key}`;
          return <FieldRow key={column.key} field={column} path={path} value={row[column.key]} onChange={value => update(index, column.key, value)} error={errors[path]} disabled={disabled} />;
        })}</div>
      </li>;
    })}</ol>
    {tableError && <p role="alert" className="mt-2 text-sm text-red-700">{tableError}</p>}
    {list.length < field.maxRows
      ? <button type="button" disabled={disabled} onClick={() => onChange([...list, {}])} className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#003B5C]/30 px-4 text-sm font-semibold text-[#003B5C] hover:bg-[#003B5C]/5"><Plus size={16} aria-hidden="true" />Мөр нэмэх</button>
      : <p className="mt-2 text-xs text-slate-500">Дээд хязгаарт ({field.maxRows} мөр) хүрлээ.</p>}
  </div>;
}

