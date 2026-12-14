import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, ClipboardCheck, Loader2, LockOpen, Pencil, Printer, Save, X } from 'lucide-react';
import { computeTotals, getQuestionnaireForm, questionnaireFields, validateQuestionnaire } from '@shared/loanQuestionnaireSchema';
import logoColored from '../../../assets/logo-colored.png';
import { errorMessage } from '../api';
import { FieldRow, TableField } from './QuestionnaireForm';
import { AnswerView, ScoringLine } from './QuestionnaireStaff';
import { NUMERIC, parseNumber, withDefaultRows } from './questionnaireFormUtils';
import { PRINT_WARNING, buildPrintHtml } from './printTemplate';
import { confirmStaffQuestionnaire, markQuestionnairePrinted, saveStaffQuestionnaireAnswers, unlockStaffQuestionnaire } from './questionnaireApi';

const BTN = 'adm-btn disabled:translate-y-0 disabled:opacity-50';
const BTN_LIGHT = 'adm-chip-action disabled:opacity-50';
const dt = value => { try { return value ? new Date(value).toLocaleString('mn-MN') : ''; } catch { return ''; } };
const editable = field => field.type !== 'computed' && !field.system;

// Review of a received questionnaire: read-only answers, staff edit (audit-logged), confirm, manager unlock, print after confirmation.
export default function QuestionnaireReview({ apiUrl, id, item: initial, request, onClose, onChanged, onStale }) {
  const [item, setItem] = useState(initial);
  useEffect(() => { setItem(initial); }, [initial]);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({});
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [showRegister, setShowRegister] = useState(false);
  const [confirmAsk, setConfirmAsk] = useState(false);
  const [printAsk, setPrintAsk] = useState(false);
  const formType = item.formType;
  const form = getQuestionnaireForm(formType);
  const confirmed = item.status === 'confirmed';
  const can = item.can || {};

  const numbers = useMemo(() => {
    const out = {};
    for (const field of questionnaireFields(formType)) if (NUMERIC.includes(field.type)) { const value = parseNumber(draft[field.key]); if (value !== undefined) out[field.key] = value; }
    return computeTotals(formType, out);
  }, [formType, draft]);

  const apply = response => { setItem(response.questionnaire); onChanged?.(); };
  const run = async (name, fn) => {
    setBusy(name); setError('');
    try { apply(await fn()); return true; }
    catch (err) {
      if (err.response?.status === 400 && err.response.data?.errors) { setErrors(err.response.data.errors); setError('Мэдээллээ шалгана уу.'); }
      else if (err.response?.status === 409 && err.response.data?.code === 'STALE') { setError(err.response.data.message || 'Анкетыг өөр ажилтан өөрчилсөн байна. Дахин ачаалж шалгана уу.'); setEditing(false); setConfirmAsk(false); onStale?.(); }
      else setError(errorMessage(err, 'Үйлдэл амжилтгүй боллоо.'));
      return false;
    } finally { setBusy(''); }
  };
  // `auto` row hints are kept: the server only trusts them on rows identical to stored auto rows.
  const payload = () => Object.fromEntries(Object.entries(draft).filter(([key]) => questionnaireFields(formType).some(field => field.key === key && editable(field))));

  const startEdit = () => { setDraft(withDefaultRows(formType, item.answers)); setErrors({}); setError(''); setEditing(true); };
  const save = async () => {
    const check = validateQuestionnaire(formType, payload(), { final: true, confirmed: true });
    if (!check.ok) { setErrors(check.errors); setError('Мэдээллээ шалгана уу: улаанаар тэмдэглэсэн талбарыг засна уу.'); return; }
    if (await run('save', () => saveStaffQuestionnaireAnswers(apiUrl, id, item.id, payload(), item.revision || 0))) { setEditing(false); setErrors({}); }
  };
  const setValue = (key, value) => { setDraft(previous => ({ ...previous, [key]: value })); setErrors(previous => Object.fromEntries(Object.entries(previous).filter(([path]) => path !== key && !path.startsWith(`${key}.`)))); };

  const print = async () => {
    const win = window.open('', '_blank');
    if (win) win.opener = null;
    if (!win) { setPrintAsk(false); setError('Хэвлэх цонх хаагдсан байна. Хөтчийн popup-ыг зөвшөөрнө үү.'); return; }
    setBusy('print'); setError('');
    try {
      const response = await markQuestionnairePrinted(apiUrl, id, item.id);
      setItem(response.questionnaire); onChanged?.();
      const saved = response.questionnaire;
      win.document.open();
      win.document.write(buildPrintHtml({ formType, answers: saved.answers || {}, requestNo: request?.reference || '', productName: request?.productName || '', submittedAt: saved.submittedAt, confirmedAt: saved.confirmedAt, confirmedBy: saved.confirmedBy, logoUrl: new URL(logoColored, window.location.href).href }));
      win.document.close();
      await Promise.all([...win.document.images].map(img => (img.complete ? null : new Promise(resolve => { img.onload = resolve; img.onerror = resolve; }))));
      win.focus(); win.print();
      setPrintAsk(false);
    } catch (err) { win.close(); setPrintAsk(false); setError(errorMessage(err, 'Хэвлэх бэлтгэл амжилтгүй боллоо.')); }
    finally { setBusy(''); }
  };

  const edits = Array.isArray(item.editLog) ? item.editLog : [];
  const labelOf = key => questionnaireFields(formType).find(field => field.key === key)?.label || key;

  return <div className="fixed inset-0 z-[60] grid place-items-center adm-drawer-overlay p-3 sm:p-4" onMouseDown={event => { if (event.target === event.currentTarget && !busy && !editing) onClose(); }}>
    <div role="dialog" aria-modal="true" data-nested-dialog="" aria-labelledby="review-dialog-title" className="adm-drawer adm-modal relative flex max-h-[95vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl" onKeyDown={event => { if (event.key === 'Escape' && !printAsk) { event.stopPropagation(); if (!busy && !editing) onClose(); } }}>
      <div className="border-b border-white/10 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h3 id="review-dialog-title" className="text-lg font-bold text-white">{form.title}</h3>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#AEB9CC]">
              <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold ${confirmed ? 'bg-[#34D399]/15 text-[#B5F5D9]' : 'bg-[#F3CB55]/15 text-[#F7DC8A]'}`}>{confirmed ? <CheckCircle2 size={12} aria-hidden="true" /> : <ClipboardCheck size={12} aria-hidden="true" />}{confirmed ? 'Баталгаажсан' : 'Харилцагч бөглөж илгээсэн · баталгаажаагүй'}</span>
              <span>Ирсэн: {dt(item.submittedAt)}</span>{confirmed && <span>Баталгаажуулсан: {dt(item.confirmedAt)} · {item.confirmedBy}</span>}{item.printCount > 0 && <span>Хэвлэсэн: {item.printCount} удаа</span>}</p></div>
          <button type="button" className={BTN_LIGHT} onClick={onClose} disabled={Boolean(busy)} aria-label="Хаах"><X size={16} aria-hidden="true" />Хаах</button>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {can.edit && !editing && <button type="button" className={BTN_LIGHT} onClick={startEdit} disabled={Boolean(busy)}><Pencil size={15} aria-hidden="true" />Засах</button>}
          {can.confirm && !editing && !confirmAsk && <button type="button" className={BTN} onClick={() => setConfirmAsk(true)} disabled={Boolean(busy)}><CheckCircle2 size={15} aria-hidden="true" />Баталгаажуулах</button>}
          {can.unlock && <button type="button" className={BTN_LIGHT} disabled={Boolean(busy)} onClick={() => run('unlock', () => unlockStaffQuestionnaire(apiUrl, id, item.id, item.revision || 0))}>{busy === 'unlock' ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <LockOpen size={15} aria-hidden="true" />}Засварлахаар нээх</button>}
          <span title={confirmed ? 'Хэвлэх' : 'Анкетыг баталгаажуулсны дараа хэвлэнэ.'}><button type="button" className={BTN_LIGHT} disabled={!confirmed || Boolean(busy)} aria-disabled={!confirmed} onClick={() => setPrintAsk(true)}><Printer size={15} aria-hidden="true" />Хэвлэх</button></span>
          {!confirmed && <span className="text-xs text-[#8FA0B8]">Хэвлэх нь баталгаажуулсны дараа боломжтой.</span>}
          {!editing && <button type="button" aria-pressed={showRegister} onClick={() => setShowRegister(value => !value)} className="min-h-8 rounded-lg px-2 text-xs text-[#AEB9CC] hover:bg-white/[0.08]">{showRegister ? 'Регистр нуух' : 'Регистр харах'}</button>}
        </div>
        {confirmAsk && <div role="alertdialog" aria-label="Баталгаажуулах" className="mt-3 rounded-xl border border-[#F3CB55]/40 bg-[#F3CB55]/10 p-3 text-sm text-[#F7DC8A]"><p>Баталгаажуулсны дараа анкетыг засах боломжгүй болно (менежер «Засварлахаар нээх» хүртэл). Үргэлжлүүлэх үү?</p>
          <div className="mt-2 flex gap-2"><button type="button" className={BTN} disabled={Boolean(busy)} onClick={async () => { if (await run('confirm', () => confirmStaffQuestionnaire(apiUrl, id, item.id, item.revision || 0))) setConfirmAsk(false); }}>{busy === 'confirm' && <Loader2 size={15} className="animate-spin" aria-hidden="true" />}Тийм, баталгаажуулах</button><button type="button" className={BTN_LIGHT} onClick={() => setConfirmAsk(false)}>Болих</button></div></div>}
        {error && <p role="alert" className="mt-3 rounded-lg bg-[#FF6B86]/10 p-2 text-sm text-[#FFC9D3]">{error}</p>}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
        <ScoringLine scoring={item.scoring} className="mb-4" />
        {editing ? <div data-testid="review-edit-form" className="rounded-2xl bg-slate-100 p-3 text-slate-900 sm:p-4">
          <p className="mb-3 rounded-lg bg-sky-50 p-2 text-xs text-sky-900">Ажилтны засвар: өөрчилсөн талбарын нэр, хэн/хэзээ засснаа бүртгэнэ. Харилцагчийн анхны хариулт хадгалагдсан хэвээр үлдэнэ. Скорингийн талбарыг засахгүй.</p>
          <div className="space-y-5">{form.sections.filter(section => !section.system).map(section => <section key={section.id} className="rounded-xl border border-slate-200 bg-white p-3 sm:p-4">
            <h4 className="text-sm font-bold text-[#003B5C]">{section.title}</h4>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">{section.fields.map(field => field.type === 'table'
              ? <div key={field.key} className="sm:col-span-2"><TableField field={field} rows={draft[field.key]} initialRows={undefined} auto={false} onChange={rows => setValue(field.key, rows)} errors={errors} disabled={Boolean(busy)} /></div>
              : <FieldRow key={field.key} field={field} path={field.key} value={draft[field.key]} computedValue={numbers[field.key]} onChange={value => setValue(field.key, value)} error={errors[field.key]} auto={false} disabled={Boolean(busy)} />)}</div>
          </section>)}</div>
          <div className="mt-4 flex flex-wrap justify-end gap-2"><button type="button" className="inline-flex min-h-11 items-center rounded-xl border border-slate-300 px-4 text-sm font-semibold" disabled={Boolean(busy)} onClick={() => { setEditing(false); setErrors({}); setError(''); }}>Болих</button>
            <button type="button" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#003B5C] px-5 text-sm font-semibold text-white disabled:opacity-60" disabled={Boolean(busy)} onClick={save}>{busy === 'save' ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <Save size={15} aria-hidden="true" />}Засварыг хадгалах</button></div>
        </div> : <div data-testid="review-view"><AnswerView item={item} showRegister={showRegister} showEmpty /></div>}
        {edits.length > 0 && !editing && <div className="mt-5 rounded-xl bg-white/[0.04] p-3"><h4 className="text-xs font-bold text-[#C5CEDC]">Ажилтны засварын бүртгэл</h4>
          <ul className="mt-2 space-y-1 text-xs text-[#AEB9CC]">{edits.map((entry, index) => <li key={index}><strong className="text-[#E6EBF3]">{entry.by}</strong> · {dt(entry.at)} · {entry.keys.map(labelOf).join(', ')}</li>)}</ul></div>}
      </div>

      {printAsk && <div className="absolute inset-0 z-10 grid place-items-center bg-black/60 p-4" onMouseDown={event => { if (event.target === event.currentTarget && !busy) setPrintAsk(false); }}>
        <div role="alertdialog" aria-modal="true" aria-labelledby="print-warning-title" className="w-full max-w-md rounded-2xl border border-white/15 bg-[#0D1524] p-5 shadow-2xl">
          <h4 id="print-warning-title" className="flex items-center gap-2 text-base font-bold text-white"><Printer size={18} aria-hidden="true" />Хэвлэхийн өмнө</h4>
          <p className="mt-3 text-sm leading-relaxed text-[#F7DC8A]">{PRINT_WARNING}</p>
          <div className="mt-5 flex justify-end gap-2"><button type="button" className={BTN_LIGHT} disabled={Boolean(busy)} onClick={() => setPrintAsk(false)}>Болих</button>
            <button type="button" className={BTN} disabled={Boolean(busy)} onClick={print}>{busy === 'print' ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <Printer size={15} aria-hidden="true" />}Ойлголоо, хэвлэх</button></div>
        </div>
      </div>}
    </div>
  </div>;
}
