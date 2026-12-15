import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, ClipboardCheck, History, Loader2, LockOpen, Pencil, Printer, Save, Undo2, X } from 'lucide-react';
import { computeTotals, getQuestionnaireForm, isFieldVisible, questionnaireFields, validateStaffEdit } from '@shared/loanQuestionnaireSchema';
import logoColored from '../../../assets/logo-colored.png';
import { errorMessage } from '../api';
import { FieldRow, TableField } from './QuestionnaireForm';
import { AnswerView, ScoringLine } from './QuestionnaireStaff';
import { NUMERIC, packFields, parseNumber, withDefaultRows } from './questionnaireFormUtils';
import { PRINT_WARNING, buildPrintHtml } from './printTemplate';
import ReturnDialog from './QuestionnaireReturn';
import { confirmStaffQuestionnaire, fetchQuestionnaireSubmission, markQuestionnairePrinted, saveStaffQuestionnaireAnswers, unlockStaffQuestionnaire } from './questionnaireApi';

const BTN = 'adm-btn disabled:translate-y-0 disabled:opacity-50';
const BTN_LIGHT = 'adm-chip-action disabled:opacity-50';
const dt = value => { try { return value ? new Date(value).toLocaleString('mn-MN') : ''; } catch { return ''; } };
const editable = field => field.type !== 'computed' && !field.system;

// Review of a received questionnaire: read-only answers, staff edit (audit-logged), confirm, manager unlock, print after confirmation.
export default function QuestionnaireReview({ apiUrl, id, item: initial, request, onClose, onChanged, onStale }) {
  const [item, setItem] = useState(initial);
  const [editing, setEditing] = useState(false);
  // A parent refresh must not swap the item (and its revision) under an open edit. Saving returns the fresh item; a stale revision is rejected by the server (STALE).
  const editingRef = useRef(false);
  useEffect(() => { editingRef.current = editing; }, [editing]);
  useEffect(() => { if (!editingRef.current) setItem(initial); }, [initial]);
  const [draft, setDraft] = useState({});
  const [errors, setErrors] = useState({});
  const [warnings, setWarnings] = useState({}); // invalid values already stored before this edit: shown, not blocking
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [showRegister, setShowRegister] = useState(false);
  const [confirmAsk, setConfirmAsk] = useState(false);
  const [printAsk, setPrintAsk] = useState(false);
  const [returnOpen, setReturnOpen] = useState(false);
  const [previous, setPrevious] = useState(null); // { round, submittedAt, answers } of an earlier submission shown read-only
  const [historyOpen, setHistoryOpen] = useState(false);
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

  const startEdit = () => { setDraft(withDefaultRows(formType, item.answers)); setErrors({}); setWarnings({}); setError(''); setEditing(true); };
  const save = async () => {
    // Only values the staff member changed can block the save; pre-existing problems stay as non-blocking warnings.
    const check = validateStaffEdit(formType, payload(), item.answers);
    setWarnings(check.warnings || {});
    if (!check.ok) { setErrors(check.errors); setError('Мэдээллээ шалгана уу: улаанаар тэмдэглэсэн талбарыг засна уу.'); return; }
    if (await run('save', () => saveStaffQuestionnaireAnswers(apiUrl, id, item.id, payload(), item.revision || 0))) { setEditing(false); setErrors({}); setWarnings({}); }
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
  const labelOfPath = path => {
    const [key, row, column] = String(path).split('.');
    const field = questionnaireFields(formType).find(entry => entry.key === key);
    const columnLabel = column ? field?.columns?.find(entry => entry.key === column)?.label : '';
    return [field?.label || key, row !== undefined && column ? `${Number(row) + 1}-р мөр` : '', columnLabel].filter(Boolean).join(' · ');
  };

  return <div className="fixed inset-0 z-[60] grid place-items-center adm-drawer-overlay p-3 sm:p-4" onMouseDown={event => { if (event.target === event.currentTarget && !busy && !editing) onClose(); }}>
    <div role="dialog" aria-modal="true" data-nested-dialog="" aria-labelledby="review-dialog-title" className="adm-drawer adm-modal relative flex max-h-[95vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl" onKeyDown={event => { if (event.key === 'Escape' && !printAsk) { event.stopPropagation(); if (!busy && !editing) onClose(); } }}>
      <div className="border-b border-white/10 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h3 id="review-dialog-title" className="text-lg font-bold text-white">{form.title}</h3>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#AEB9CC]">
              <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold ${confirmed ? 'bg-[#34D399]/15 text-[#B5F5D9]' : 'bg-[#F3CB55]/15 text-[#F7DC8A]'}`}>{confirmed ? <CheckCircle2 size={12} aria-hidden="true" /> : <ClipboardCheck size={12} aria-hidden="true" />}{confirmed ? 'Баталгаажсан' : 'Харилцагч бөглөж илгээсэн · баталгаажаагүй'}</span>
              <span>Ирсэн: {dt(item.submittedAt)}</span>{(item.round || 1) > 1 && <span className="rounded-full bg-[#F3CB55]/15 px-2 py-0.5 font-semibold text-[#F7DC8A]" data-testid="review-round">{item.round}-р илгээлт</span>}{item.missing?.length > 0 && <span className="text-[#F7DC8A]" data-testid="review-missing">Дутуу талбар: {item.missing.length}</span>}{confirmed && <span>Баталгаажуулсан: {dt(item.confirmedAt)} · {item.confirmedBy}</span>}{item.printCount > 0 && <span>Хэвлэсэн: {item.printCount} удаа</span>}</p></div>
          <button type="button" className={BTN_LIGHT} onClick={onClose} disabled={Boolean(busy)} aria-label="Хаах"><X size={16} aria-hidden="true" />Хаах</button>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {can.edit && !editing && <button type="button" className={BTN_LIGHT} onClick={startEdit} disabled={Boolean(busy)}><Pencil size={15} aria-hidden="true" />Засах</button>}
          {can.confirm && !editing && !confirmAsk && <button type="button" className={BTN} onClick={() => setConfirmAsk(true)} disabled={Boolean(busy)}><CheckCircle2 size={15} aria-hidden="true" />Баталгаажуулах</button>}
          {can.return && !editing && <button type="button" data-testid="return-open" className={BTN_LIGHT} onClick={() => setReturnOpen(true)} disabled={Boolean(busy)}><Undo2 size={15} aria-hidden="true" />Буцааж бөглүүлэх</button>}
          {(item.submissions?.length > 1 || item.returnLog?.length > 0) && !editing && <button type="button" aria-pressed={historyOpen} className={BTN_LIGHT} onClick={() => setHistoryOpen(value => !value)}><History size={15} aria-hidden="true" />Илгээлтийн түүх</button>}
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
        {editing ? <div data-testid="review-edit-form" className="rounded-2xl border border-white/10 bg-[color:var(--paper-hi)] p-3 text-[color:var(--ink)] sm:p-5" style={{ fontFamily: 'var(--font-ui)' }}>
          <p className="mb-4 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs leading-relaxed text-sky-900">Ажилтны засвар: өөрчилсөн талбарын нэр, хэн/хэзээ засснаа бүртгэнэ. Харилцагчийн анхны хариулт хадгалагдсан хэвээр үлдэнэ. Скорингийн талбарыг засахгүй.</p>
          {Object.keys(warnings).length > 0 && <div role="status" data-testid="review-edit-warnings" className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs text-amber-950">
            <p className="flex items-center gap-1.5 font-semibold"><AlertTriangle size={14} aria-hidden="true" />Өмнө хадгалагдсан, шаардлага хангахгүй утга ({Object.keys(warnings).length}) — хадгалахыг хориглохгүй</p>
            <ul className="mt-1.5 space-y-0.5">{Object.entries(warnings).map(([path, message]) => <li key={path}><strong className="font-medium">{labelOfPath(path)}:</strong> {message}</li>)}</ul></div>}
          <div className="space-y-4">{form.sections.filter(section => !section.system && isFieldVisible(section, draft)).map(section => {
            const spans = packFields(section.fields, draft);
            return <section key={section.id} aria-labelledby={`edit-${section.id}`} className="rounded-2xl border border-[color:var(--hairline)] bg-white p-4 sm:p-5">
              <h4 id={`edit-${section.id}`} className="mb-4 border-b border-[color:var(--hairline)] pb-3 text-[15px] font-semibold tracking-tight">{section.title}</h4>
              <div className="grid grid-cols-12 gap-x-4 gap-y-5">{section.fields.filter(field => isFieldVisible(field, draft)).map(field => field.type === 'table'
                ? <div key={field.key} className="col-span-12"><TableField field={field} rows={draft[field.key]} initialRows={undefined} auto={false} onChange={rows => setValue(field.key, rows)} errors={errors} disabled={Boolean(busy)} showTitle={section.fields.length > 1} /></div>
                : <FieldRow key={field.key} className={spans[field.key]} values={draft} field={field} path={field.key} value={draft[field.key]} computedValue={numbers[field.key]} onChange={value => setValue(field.key, value)} error={errors[field.key]} auto={false} disabled={Boolean(busy)} />)}</div>
            </section>;
          })}</div>
          <div className="sticky bottom-0 -mx-3 -mb-3 mt-4 flex flex-wrap justify-end gap-2 rounded-b-2xl border-t border-[color:var(--hairline)] bg-[color:var(--paper-hi)] px-3 py-3 sm:-mx-5 sm:-mb-5 sm:px-5">
            <button type="button" className="inline-flex min-h-11 items-center rounded-full border border-[color:var(--hairline-strong)] bg-white px-5 text-sm font-semibold text-[color:var(--ink)] hover:bg-[color:var(--paper)]" disabled={Boolean(busy)} onClick={() => { setEditing(false); setErrors({}); setWarnings({}); setError(''); }}>Болих</button>
            <button type="button" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[color:var(--cta)] px-5 text-sm font-semibold text-white hover:bg-[color:var(--accent-ink)] disabled:opacity-60" disabled={Boolean(busy)} onClick={save}>{busy === 'save' ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <Save size={15} aria-hidden="true" />}Засварыг хадгалах</button></div>
        </div> : <div data-testid="review-view"><AnswerView item={item} showRegister={showRegister} showEmpty /></div>}
        {historyOpen && !editing && <div data-testid="review-history" className="mt-5 rounded-xl bg-white/[0.04] p-3"><h4 className="text-xs font-bold text-[#C5CEDC]">Илгээлт ба буцаалтын түүх</h4>
          <ul className="mt-2 space-y-2 text-xs text-[#AEB9CC]">{(item.submissions || []).map(entry => <li key={`s${entry.round}`} className="flex flex-wrap items-center gap-2"><strong className="text-[#E6EBF3]">{entry.round}-р илгээлт</strong><span>{dt(entry.submittedAt)}</span>
            {entry.round !== (item.round || 1) && <button type="button" className="text-[#A6E6FF] underline" onClick={async () => { setError(''); try { setPrevious(await fetchQuestionnaireSubmission(apiUrl, id, item.id, entry.round)); } catch (err) { setError(errorMessage(err, 'Өмнөх илгээлтийг ачаалж чадсангүй.')); } }}>Харах</button>}</li>)}
            {(item.returnLog || []).map((entry, index) => <li key={`r${index}`}><strong className="text-[#F7DC8A]">{entry.round}-р илгээлтийг буцаасан</strong> · {entry.by} · {dt(entry.at)}<br />{entry.note}{entry.keys?.length > 0 && <span className="block text-[#8FA0B8]">Онцолсон: {entry.keys.map(labelOf).join(', ')}</span>}{entry.hadStaffEdits && <span className="block text-[#8FA0B8]">Ажилтны засвар тусад нь хадгалагдсан.</span>}</li>)}</ul></div>}
        {previous && !editing && <div data-testid="review-previous" className="mt-5 rounded-xl border border-[#F3CB55]/30 p-3"><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h4 className="text-xs font-bold text-[#F7DC8A]">{previous.round}-р илгээлт (өмнөх, зөвхөн харах) · {dt(previous.submittedAt)}</h4><button type="button" className="min-h-8 rounded-lg px-2 text-xs text-[#AEB9CC] hover:bg-white/[0.08]" onClick={() => setPrevious(null)}>Хаах</button></div>
          <AnswerView item={{ formType, answers: previous.answers }} showRegister={showRegister} /></div>}
        {edits.length > 0 && !editing && <div className="mt-5 rounded-xl bg-white/[0.04] p-3"><h4 className="text-xs font-bold text-[#C5CEDC]">Ажилтны засварын бүртгэл</h4>
          <ul className="mt-2 space-y-1 text-xs text-[#AEB9CC]">{edits.map((entry, index) => <li key={index}><strong className="text-[#E6EBF3]">{entry.by}</strong> · {dt(entry.at)} · {entry.keys.map(labelOf).join(', ')}</li>)}</ul></div>}
      </div>

      {returnOpen && <ReturnDialog apiUrl={apiUrl} id={id} item={item} onStale={onStale} onDone={data => { setItem(data.questionnaire); onChanged?.(); }} onClose={() => { setReturnOpen(false); if (item.status !== 'submitted') onClose(); }} />}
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
