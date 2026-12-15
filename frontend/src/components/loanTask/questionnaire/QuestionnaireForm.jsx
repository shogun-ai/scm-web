import { AlertCircle, AlertTriangle, Calculator, Check, Lock, Plus, Sparkles, Trash2 } from 'lucide-react';
import { ADDRESS_SOURCE_LABELS, SHAREHOLDER_TOTAL_WARNING, formatIban, formatMoneyMn, isFieldVisible, shareholderPercentTotal } from '@shared/loanQuestionnaireSchema';
import {
  INPUT, INPUT_BAD, INPUT_OK, LABEL, NUMERIC, companionColumns, groupDigits, idOf, isCleanNumber, mainColumns, rowFilled, same, spanOf, tableLayout, tableTemplate,
} from './questionnaireFormUtils';

// Small inline markers next to a label.
export function AutoHint({ label = 'Баримтаас', compact = false }) {
  if (compact) return <span className="inline-grid h-5 w-5 place-items-center rounded-full bg-[color:var(--accent-wash)] text-[color:var(--accent-ink)] ring-1 ring-inset ring-[rgb(var(--accent-rgb)/0.18)]" title="Баримтаас автоматаар бөглөсөн. Шалгаад, буруу бол засна уу."><Sparkles size={11} aria-hidden="true" /><span className="sr-only">Баримтаас автоматаар бөглөсөн</span></span>;
  return <span className="inline-flex items-center gap-1 rounded-full bg-[color:var(--accent-wash)] px-2 py-0.5 text-[11px] font-medium leading-4 text-[color:var(--accent-ink)] ring-1 ring-inset ring-[rgb(var(--accent-rgb)/0.18)]" title="Таны өмнө өгсөн мэдээлэл, баримтаас автоматаар бөглөсөн. Шалгаад, буруу бол засна уу.">
    <Sparkles size={11} aria-hidden="true" />{label}<span className="sr-only"> автоматаар бөглөсөн</span></span>;
}
export function SystemBadge() {
  return <span className="inline-flex items-center gap-1 rounded-full bg-[rgb(var(--ink-rgb)/0.06)] px-2 py-0.5 text-[11px] font-medium leading-4 text-[color:var(--ink-2)]"><Lock size={10} aria-hidden="true" />Системээс</span>;
}
const Required = () => <span className="text-red-600" aria-hidden="true">*</span>;
const ErrorText = ({ id, children }) => <p id={id} role="alert" className="mt-1.5 flex items-start gap-1.5 text-[13px] leading-5 text-red-700"><AlertCircle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />{children}</p>;

const SELECT_BG = "appearance-none bg-[length:16px_16px] bg-[right_0.75rem_center] bg-no-repeat pr-10 bg-[url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23858b94' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")]";
const CHOICE_ON = 'border-[color:rgb(var(--accent-rgb)/0.7)] bg-[color:var(--accent-wash)] text-[color:var(--ink)] shadow-[0_0_0_3px_rgb(var(--accent-rgb)/0.12)]';
const CHOICE_OFF = 'border-[color:var(--hairline-strong)] bg-white text-[color:var(--ink-2)] hover:border-[color:rgb(var(--ink-rgb)/0.3)]';
// Keyboard focus ring for visually hidden radios/checkboxes inside a styled label.
const PEER_FOCUS = 'has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[color:var(--ring,var(--accent-ink))]';

// One input control (no label); labels/legends are rendered by the caller so tables and plain fields share it.
export function Control({ field, id, value, onChange, error, disabled, sources, describedBy, ariaLabel, inTable = false }) {
  const invalid = Boolean(error);
  const described = [invalid ? `${id}-err` : '', describedBy || ''].filter(Boolean).join(' ') || undefined;
  const common = { id, disabled, 'aria-invalid': invalid || undefined, 'aria-describedby': described, 'aria-label': ariaLabel, 'aria-required': field.required || undefined };
  const border = invalid ? INPUT_BAD : INPUT_OK;
  const type = field.type;
  if (type === 'textarea') return <textarea {...common} rows={field.max > 500 ? 4 : 3} maxLength={field.max} value={value ?? ''} onChange={event => onChange(event.target.value)} className={`${INPUT} ${border} min-h-[88px] resize-y`} />;
  if (type === 'select') {
    return <select {...common} value={value ?? ''} onChange={event => onChange(event.target.value)} className={`${INPUT} ${border} ${SELECT_BG} ${inTable ? 'lg:bg-[right_0.5rem_center] lg:pl-2.5 lg:pr-7 lg:text-sm' : ''} ${value ? '' : 'text-[color:var(--ink-3)]'}`}>
      <option value="">Сонгох</option>{field.options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>;
  }
  if (type === 'yesno') {
    return <div {...common} role="radiogroup" className={`grid min-h-11 grid-cols-2 gap-1 rounded-xl border p-1 ${invalid ? 'border-red-500' : 'border-[color:var(--hairline-strong)]'} bg-[color:rgb(var(--ink-rgb)/0.035)]`}>
      {[['yes', 'Тийм'], ['no', 'Үгүй']].map(([key, label]) => <label key={key} className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-[9px] px-3 text-sm font-medium transition ${PEER_FOCUS} ${value === key ? 'bg-white text-[color:var(--ink)] shadow-[0_1px_2px_rgb(var(--ink-rgb)/0.12),0_0_0_1px_rgb(var(--ink-rgb)/0.06)]' : 'text-[color:var(--ink-3)] hover:text-[color:var(--ink)]'} ${disabled ? 'cursor-not-allowed opacity-60' : ''}`}>
        <input type="radio" name={id} value={key} checked={value === key} disabled={disabled} onChange={() => onChange(key)} className="sr-only" />{value === key && <Check size={14} className="text-[color:var(--accent-ink)]" aria-hidden="true" />}{label}</label>)}</div>;
  }
  if (type === 'multiselect') {
    const list = Array.isArray(value) ? value : [];
    return <div {...common} role="group" className="flex flex-wrap gap-2">{field.options.map(option => {
      const on = list.includes(option.value);
      return <label key={option.value} className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3.5 text-sm font-medium transition ${PEER_FOCUS} ${on ? CHOICE_ON : CHOICE_OFF} ${invalid && !on ? 'border-red-500' : ''}`}>
        <input type="checkbox" checked={on} disabled={disabled} onChange={event => onChange(event.target.checked ? [...list, option.value] : list.filter(item => item !== option.value))} className="sr-only" />
        <span className={`grid h-[18px] w-[18px] place-items-center rounded-[5px] border transition ${on ? 'border-[color:var(--cta)] bg-[color:var(--cta)] text-white' : 'border-[color:var(--hairline-strong)] bg-white'}`} aria-hidden="true">{on && <Check size={12} strokeWidth={3} />}</span>{option.label}</label>;
    })}</div>;
  }
  if (type === 'option_text') {
    const current = value && typeof value === 'object' ? value : {};
    return <div className="grid gap-3 sm:grid-cols-2">
      <select {...common} aria-label={field.label} value={current.type ?? ''} onChange={event => onChange({ ...current, type: event.target.value })} className={`${INPUT} ${border} ${SELECT_BG}`}>
        <option value="">Сонгох</option>{field.options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
      <input id={`${id}-note`} disabled={disabled} maxLength={200} aria-label={`${field.label} — тайлбар`} placeholder="Тайлбар (заавал биш)" value={current.note ?? ''} onChange={event => onChange({ ...current, note: event.target.value })} className={`${INPUT} ${border}`} />
    </div>;
  }
  if (type === 'residence') {
    const available = Object.keys(ADDRESS_SOURCE_LABELS).filter(key => sources?.[key]);
    return <div {...common} role="radiogroup" className="grid gap-3 md:grid-cols-2">{[...available, 'other'].map(key => {
      const on = value === key;
      return <label key={key} className={`relative flex cursor-pointer items-start gap-3 rounded-2xl border p-4 text-sm transition ${PEER_FOCUS} ${on ? CHOICE_ON : CHOICE_OFF} ${invalid && !on ? 'border-red-500' : ''}`}>
        <input type="radio" name={id} value={key} checked={on} disabled={disabled} onChange={() => onChange(key)} className="sr-only" />
        <span className={`mt-0.5 grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full border-2 transition ${on ? 'border-[color:var(--cta)]' : 'border-[color:var(--hairline-strong)]'}`} aria-hidden="true">{on && <span className="h-2 w-2 rounded-full bg-[color:var(--cta)]" />}</span>
        <span className="min-w-0"><span className="flex flex-wrap items-center gap-2 font-medium text-[color:var(--ink)]">{key === 'other' ? 'Өөр хаяг' : ADDRESS_SOURCE_LABELS[key]}{key !== 'other' && <AutoHint />}</span>
          <span className="mt-1 block leading-relaxed text-[color:var(--ink-3)]">{key === 'other' ? 'Дээрхээс өөр хаягт амьдарч байвал өөрөө бичнэ.' : sources[key]}</span></span></label>;
    })}</div>;
  }
  const html = { phone: ['tel', 'tel'], email: ['email', 'email'], date: ['date', undefined], month: ['month', undefined], register: ['text', 'off'], iban: ['text', 'off'] }[type] || ['text', undefined];
  const numeric = NUMERIC.includes(type);
  const money = type === 'money';
  const suffix = money && field.key !== 'amount' ? '₮' : type === 'decimal' && /%|хүү/.test(field.label) ? '%' : '';
  const shown = type === 'iban' && value ? formatIban(value) : money && typeof value === 'number' ? groupDigits(value) : (value ?? '');
  // Money: group digits when leaving the field, only for clean numeric input (commas/exponents are left for the error message).
  const onBlur = money ? () => { if (typeof value === 'string' && value.trim() && isCleanNumber(value)) { const grouped = groupDigits(value); if (grouped !== value) onChange(grouped); } } : undefined;
  const input = <input {...common} type={numeric ? 'text' : html[0]} autoComplete={html[1]} inputMode={numeric ? (type === 'int' ? 'numeric' : 'decimal') : (type === 'phone' ? 'tel' : undefined)}
    maxLength={numeric || type === 'date' || type === 'month' ? undefined : (type === 'iban' ? 28 : field.max || (type === 'register' ? 12 : 120))}
    placeholder={inTable && type !== 'iban' ? undefined : type === 'register' ? 'УБ90050112' : type === 'iban' ? (field.placeholder || 'MN12 3456 7890 1234 5678') : type === 'phone' ? '9911 2233' : type === 'email' ? 'name@example.com' : undefined}
    value={shown} onChange={event => onChange(event.target.value)} onBlur={onBlur} spellCheck={type === 'register' || type === 'iban' || type === 'email' ? false : undefined}
    className={`${INPUT} ${border} ${inTable && (type === 'month' || type === 'date') ? 'lg:px-2 lg:text-sm' : ''} ${type === 'register' || type === 'iban' ? 'uppercase tracking-wide' : ''} ${numeric ? 'tabular-nums' : ''} ${suffix ? 'pr-9' : ''}`} />;
  return suffix ? <div className="relative">{input}<span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-sm text-[color:var(--ink-3)]" aria-hidden="true">{suffix}</span></div> : input;
}

const GROUP_TYPES = ['yesno', 'multiselect', 'option_text', 'residence'];
const FLAG_RING = 'rounded-2xl bg-amber-50/80 p-3 ring-2 ring-amber-400/80';
const FlagNote = ({ table }) => <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-amber-900"><AlertTriangle size={13} aria-hidden="true" />{table ? 'Ажилтан энэ хэсгийг нөхөхийг хүссэн' : 'Ажилтан энэ талбарыг нөхөхийг хүссэн'}</p>;

export function FieldRow({ field, path, value, onChange, error, auto, disabled, computedValue, values, flagged, className, inTable = false }) {
  const id = idOf(path);
  if (!isFieldVisible(field, values)) return null;
  const span = className ?? spanOf(field);
  // The three source addresses are shown inside the residence choice cards.
  if (field.type === 'addresses') return null;
  if (field.type === 'computed') {
    return <div className={`${span} flex min-h-[76px] flex-col justify-center rounded-2xl border border-[color:var(--hairline)] bg-[color:rgb(var(--ink-rgb)/0.03)] px-4 py-3`}>
      <p className="flex items-center gap-1.5 text-[13px] font-medium text-[color:var(--ink-2)]"><Calculator size={13} className="text-[color:var(--ink-3)]" aria-hidden="true" />{field.label}</p>
      <p className="mt-0.5 text-lg font-semibold tabular-nums tracking-tight text-[color:var(--ink)]" aria-live="polite">{formatMoneyMn(computedValue ?? 0)} ₮</p>
      <p className="text-[11px] text-[color:var(--ink-3)]">Автоматаар бодогдоно</p></div>;
  }
  if (field.system) {
    return <div className={`${span} rounded-2xl border border-dashed border-[color:var(--hairline-strong)] bg-[color:rgb(var(--ink-rgb)/0.03)] px-4 py-3`}>
      <p className="flex flex-wrap items-center gap-2 text-[13px] font-medium text-[color:var(--ink-2)]">{field.label}<SystemBadge /></p>
      <p className={`mt-1 whitespace-pre-line text-[color:var(--ink)] ${field.type === 'textarea' ? 'text-sm leading-relaxed' : 'text-base font-semibold'}`}>{value === undefined || value === '' ? '—' : String(value)}</p></div>;
  }
  const sources = values?.addressSources;
  const label = <>{field.label}{field.required && <Required />}{auto && (field.width === 'quarter' ? <><span className="lg:hidden"><AutoHint /></span><span className="hidden lg:inline-flex"><AutoHint compact /></span></> : <AutoHint />)}</>;
  const control = <Control inTable={inTable} field={field} id={id} value={value} onChange={onChange} error={error} disabled={disabled} sources={sources} />;
  return <div className={`${span} flex min-w-0 flex-col ${flagged ? FLAG_RING : ''}`} data-flagged={flagged || undefined}>
    {flagged && <FlagNote />}
    {GROUP_TYPES.includes(field.type)
      ? <fieldset className="min-w-0"><legend className={LABEL}>{label}</legend>{control}</fieldset>
      : <><label htmlFor={id} className={`${LABEL} flex-1 content-end`}>{label}</label>{control}</>}
    {error && <ErrorText id={`${id}-err`}>{error}</ErrorText>}
  </div>;
}

const RemoveButton = ({ field, index, disabled, onClick, compact }) => <button type="button" disabled={disabled} onClick={onClick} title="Мөр хасах"
  className={`inline-flex shrink-0 items-center justify-center gap-1 rounded-xl text-[color:var(--ink-3)] transition hover:bg-red-50 hover:text-red-700 disabled:opacity-40 ${compact ? 'h-11 w-11' : 'min-h-10 px-2.5 text-xs font-medium'}`}
  aria-label={`${field.label}: ${index + 1}-р мөрийг хасах`}><Trash2 size={compact ? 16 : 14} aria-hidden="true" />{!compact && 'Хасах'}</button>;

export function TableField({ field, rows, initialRows, auto, onChange, errors, disabled, flagged, showTitle = true }) {
  const list = Array.isArray(rows) ? rows : [];
  const update = (index, key, value) => onChange(list.map((row, position) => {
    if (position !== index) return row;
    const next = { ...row, [key]: value };
    for (const column of field.columns) if (!isFieldVisible(column, next)) delete next[column.key]; // hidden columns (other-text, type-specific fields) are cleared
    return next;
  }));
  const remove = index => onChange(list.filter((_, position) => position !== index));
  const tableError = errors[field.key];
  const filledRows = list.filter(rowFilled).length;
  const percent = field.percentTotal ? shareholderPercentTotal(list) : null;
  const layout = tableLayout(field);
  const main = mainColumns(field);
  const companions = companionColumns(field);
  const template = tableTemplate(field);
  // Row badges only when the table as a whole is no longer untouched prefill (otherwise the table badge says it once).
  const rowAutoOf = (row, index) => !auto && row.auto === true && same(row, initialRows?.[index]);
  const anyRowAuto = list.some(rowAutoOf);
  const actionCol = anyRowAuto ? '76px' : '44px';

  return <div id={idOf(field.key)} tabIndex={-1} className={`min-w-0 outline-none ${flagged ? FLAG_RING : ''}`} data-flagged={flagged || undefined}>
    {flagged && <FlagNote table />}
    {(showTitle || auto || field.suggestedRows > 1 || field.percentTotal) && <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
      {showTitle && <h3 className="mr-1 text-[15px] font-semibold tracking-tight text-[color:var(--ink)]">{field.label}</h3>}{auto && <AutoHint />}
      {field.suggestedRows > 1 && <p role="status" className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-medium ${filledRows >= field.suggestedRows ? 'bg-[color:var(--accent-wash)] text-[color:var(--accent-ink)]' : 'bg-[rgb(var(--ink-rgb)/0.05)] text-[color:var(--ink-2)]'}`}>{filledRows >= field.suggestedRows && <Check size={12} aria-hidden="true" />}{filledRows} / {field.suggestedRows} мөр бөглөсөн</p>}
      {field.percentTotal && <p role="status" aria-live="polite" className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-medium ${percent.warn ? 'bg-amber-100 text-amber-900' : 'bg-[rgb(var(--ink-rgb)/0.05)] text-[color:var(--ink-2)]'}`}>Нийт эзлэх хувь: <strong className="tabular-nums">{percent.total}%</strong>{percent.warn && <span className="font-normal">— {SHAREHOLDER_TOTAL_WARNING}</span>}</p>}
    </div>}
    {list.length === 0 && <p className="mb-3 rounded-2xl border border-dashed border-[color:var(--hairline-strong)] px-4 py-5 text-center text-sm text-[color:var(--ink-3)]">Одоогоор мөр алга. Доорх товчоор нэмнэ үү.</p>}

    {layout === 'rows' ? <div className="lg:overflow-hidden lg:rounded-2xl lg:border lg:border-[color:var(--hairline)]">
      {list.length > 0 && <div aria-hidden="true" className="hidden items-end gap-3 border-b border-[color:var(--hairline)] bg-[rgb(var(--ink-rgb)/0.03)] px-3 py-2.5 lg:grid" style={{ gridTemplateColumns: `${template} ${actionCol}` }}>
        {main.map(column => <span key={column.key} className="text-xs font-medium leading-4 text-[color:var(--ink-3)]">{column.label}{column.required && ' *'}</span>)}<span />
      </div>}
      <ol className="space-y-3 lg:space-y-0 lg:divide-y lg:divide-[color:var(--hairline)]">{list.map((row, index) => {
        const visibleCompanions = companions.filter(column => isFieldVisible(column, row));
        return <li key={index} className="rounded-2xl border border-[color:var(--hairline)] bg-[color:rgb(var(--ink-rgb)/0.015)] p-4 lg:rounded-none lg:border-0 lg:bg-transparent lg:px-3 lg:py-2.5">
          <div className="mb-3 flex items-center justify-between gap-2 lg:hidden"><p className="flex items-center gap-2 text-xs font-semibold text-[color:var(--ink-3)]">{index + 1}-р мөр{rowAutoOf(row, index) && <AutoHint />}</p>
            <RemoveButton field={field} index={index} disabled={disabled} onClick={() => remove(index)} /></div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-4 lg:grid-cols-[var(--q-cols)] lg:gap-y-0" style={{ '--q-cols': `${template} ${actionCol}` }}>
            {main.map(column => {
              const path = `${field.key}.${index}.${column.key}`;
              const id = idOf(path);
              const narrow = ['month', 'date', 'int', 'decimal'].includes(column.type);
              return <div key={column.key} className={`min-w-0 lg:col-span-1 ${narrow ? 'col-span-1' : 'col-span-2 sm:col-span-1'}`}>
                <label htmlFor={id} className={`${LABEL} lg:sr-only`}>{column.label}{column.required && <Required />}<span className="sr-only">, {index + 1}-р мөр</span></label>
                <Control inTable field={column} id={id} value={row[column.key]} onChange={value => update(index, column.key, value)} error={errors[path]} disabled={disabled} />
                {errors[path] && <ErrorText id={`${id}-err`}>{errors[path]}</ErrorText>}
              </div>;
            })}
            <div className="hidden items-center justify-end gap-1 self-start lg:col-span-1 lg:flex">{rowAutoOf(row, index) && <AutoHint compact />}<RemoveButton field={field} index={index} disabled={disabled} onClick={() => remove(index)} compact /></div>
          </div>
          {visibleCompanions.length > 0 && <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">{visibleCompanions.map(column => {
            const path = `${field.key}.${index}.${column.key}`;
            return <FieldRow inTable key={column.key} className="min-w-0" field={column} path={path} value={row[column.key]} values={row} onChange={value => update(index, column.key, value)} error={errors[path]} disabled={disabled} />;
          })}</div>}
        </li>;
      })}</ol>
    </div> : <ol className="space-y-3">{list.map((row, index) => <li key={index} className="rounded-2xl border border-[color:var(--hairline)] bg-[color:rgb(var(--ink-rgb)/0.015)] p-4 sm:p-5">
      <div className="mb-4 flex items-center justify-between gap-2"><p className="flex items-center gap-2 text-[13px] font-semibold text-[color:var(--ink-2)]"><span className="grid h-6 w-6 place-items-center rounded-full bg-white text-xs tabular-nums shadow-[0_0_0_1px_var(--hairline-strong)]">{index + 1}</span>{showTitle ? `${index + 1}-р мөр` : field.label}{rowAutoOf(row, index) && <AutoHint />}</p>
        <RemoveButton field={field} index={index} disabled={disabled} onClick={() => remove(index)} /></div>
      <div className="grid grid-cols-1 gap-x-4 gap-y-5 sm:grid-cols-[repeat(auto-fill,minmax(176px,1fr))]">{field.columns.map(column => {
        const path = `${field.key}.${index}.${column.key}`;
        const wide = column.type === 'text' && (column.max || 0) >= 200;
        return <FieldRow inTable key={column.key} className={`min-w-0 ${wide ? 'sm:col-span-2' : ''}`} field={column} path={path} value={row[column.key]} values={row} onChange={value => update(index, column.key, value)} error={errors[path]} disabled={disabled} />;
      })}</div>
    </li>)}</ol>}

    {tableError && <ErrorText id={`${idOf(field.key)}-err`}>{tableError}</ErrorText>}
    {list.length < field.maxRows
      ? <button type="button" disabled={disabled} onClick={() => onChange([...list, {}])} className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[color:var(--hairline-strong)] px-4 text-sm font-medium text-[color:var(--ink-2)] transition hover:border-[color:rgb(var(--accent-rgb)/0.6)] hover:bg-[color:var(--accent-wash)] hover:text-[color:var(--accent-ink)] disabled:opacity-50 sm:w-auto">
        <Plus size={16} aria-hidden="true" />Мөр нэмэх<span className="text-xs font-normal text-[color:var(--ink-3)]">{list.length} / {field.maxRows}</span><span className="sr-only">: {field.label}</span></button>
      : <p className="mt-3 text-xs text-[color:var(--ink-3)]">Дээд хязгаарт ({field.maxRows} мөр) хүрлээ.</p>}
  </div>;
}
