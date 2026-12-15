import { useEffect, useState } from 'react';
import { AlertTriangle, Check, CheckCircle2, ClipboardList, Copy, Gauge, Loader2, Mail, Send, Sparkles } from 'lucide-react';
import { QUESTIONNAIRE_FORM_LABELS, displayScalar, getQuestionnaireForm, isFieldVisible } from '@shared/loanQuestionnaireSchema';
import { errorMessage } from '../api';
import { maskRegister } from '../taskFormUtils';
import { createQuestionnaireLink, fetchQuestionnairePrefill, fetchQuestionnairePreview } from './questionnaireApi';
import { packFields } from './questionnaireFormUtils';

const BTN = 'adm-btn disabled:translate-y-0 disabled:opacity-50';
const BTN_LIGHT = 'adm-chip-action';
const dt = value => { try { return value ? new Date(value).toLocaleString('mn-MN') : ''; } catch { return ''; } };
export function ScoringLine({ scoring, className = '' }) {
  if (!scoring) return null;
  const parts = [scoring.scoringProvider, scoring.scoringScore !== undefined ? `оноо ${scoring.scoringScore}` : '', scoring.scoringDate ? `огноо ${scoring.scoringDate}` : '', scoring.scoringReportType].filter(Boolean);
  return <p data-testid="questionnaire-scoring" className={`flex items-start gap-2 text-xs text-[#A6E6FF] ${className}`}><Gauge size={14} className="mt-0.5 shrink-0" aria-hidden="true" /><span><strong>Зээлийн мэдээллийн сангийн скоринг:</strong> {parts.join(' · ')}</span></p>;
}
const STATUS = {
  sent: ['Илгээсэн — хүлээгдэж буй', 'bg-[#4CC6FF]/[0.14] text-[#A6E6FF]'],
  returned: ['Буцаагдсан – бөглөж байна', 'bg-[#F3CB55]/[0.18] text-[#F7DC8A]'],
  submitted: ['Анкет ирсэн', 'bg-[#34D399]/[0.14] text-[#B5F5D9]'],
  confirmed: ['Баталгаажсан', 'bg-[#34D399]/[0.14] text-[#B5F5D9]'],
  expired: ['Хугацаа дууссан', 'bg-[#F3CB55]/[0.14] text-[#F7DC8A]'],
  revoked: ['Шинэ холбоосоор солигдсон', 'bg-white/[0.08] text-[#C5CEDC]'],
};

export function QuestionnaireDialog({ apiUrl, id, info, onClose, onCreated }) {
  const [formType, setFormType] = useState(info?.defaultFormType || 'individual');
  const [preview, setPreview] = useState(null);
  const [previewError, setPreviewError] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [errorCode, setErrorCode] = useState(''); // RETURNED_ACTIVE etc.: an expected business state, shown as guidance (amber), not a failure
  const [result, setResult] = useState(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let alive = true;
    fetchQuestionnairePreview(apiUrl, id, formType)
      .then(data => { if (alive) { setPreview(data); setPreviewError(''); } })
      .catch(err => { if (alive) { setPreview(null); setPreviewError(errorMessage(err, 'Урьдчилан харах боломжгүй.')); } });
    return () => { alive = false; };
  }, [apiUrl, id, formType]);

  const create = async () => {
    setBusy(true); setError(''); setErrorCode('');
    try { const data = await createQuestionnaireLink(apiUrl, id, formType); setResult(data); onCreated?.(); }
    catch (err) { setError(errorMessage(err, 'Холбоос үүсгэж чадсангүй.')); setErrorCode(err.response?.data?.code || ''); }
    finally { setBusy(false); }
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(result.url); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { setError('Холбоосыг гараар хуулна уу.'); }
  };
  const email = info?.email || {};
  const emailLine = email.hasEmail
    ? (email.mailEnabled ? `Холбоос ${email.maskedTo} хаяг руу имэйлээр илгээгдэнэ.` : `Имэйл илгээх тохиргоо унтраалттай — холбоосыг хуулж утсаар/мессежээр илгээнэ үү (${email.maskedTo}).`)
    : 'Харилцагчийн имэйл бүртгэлгүй — холбоосыг хуулж утсаар/мессежээр илгээнэ үү.';
  const sent = result?.email?.result;

  return <div className="fixed inset-0 z-[60] grid place-items-center adm-drawer-overlay p-4" onMouseDown={event => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <div role="dialog" aria-modal="true" data-nested-dialog="" aria-labelledby="questionnaire-dialog-title" className="adm-drawer adm-modal max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-3xl p-5 sm:p-6" onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); if (!busy) onClose(); } }}>
      <h3 id="questionnaire-dialog-title" className="text-lg font-bold text-white">Дэлгэрэнгүй анкет авах</h3>
      {!result ? <>
        <fieldset className="mt-4"><legend className="text-xs font-semibold text-[#AEB9CC]">Анкетын төрөл</legend>
          <div className="mt-2 grid grid-cols-2 gap-2">{(info?.formTypes || Object.entries(QUESTIONNAIRE_FORM_LABELS).map(([value, label]) => ({ value, label }))).map(option => <label key={option.value} className={`flex min-h-11 cursor-pointer items-center justify-center rounded-xl border px-3 text-sm font-semibold ${formType === option.value ? 'border-[#4CC6FF] bg-[#4CC6FF]/15 text-white' : 'border-white/15 text-[#C5CEDC]'}`}>
            <input type="radio" name="questionnaire-type" value={option.value} checked={formType === option.value} onChange={() => setFormType(option.value)} className="sr-only" />{option.label}</label>)}</div>
          {info?.defaultFormType && <p className="mt-1 text-xs text-[#8FA0B8]">Хүсэлтийн төрлөөс «{QUESTIONNAIRE_FORM_LABELS[info.defaultFormType]}» гэж урьдчилан сонгосон.</p>}
        </fieldset>
        <div className="mt-4 rounded-xl bg-white/[0.04] p-3 text-sm text-[#E6EBF3]" aria-live="polite">
          {preview ? <p className="flex items-center gap-2"><Sparkles size={15} className="text-[#A6E6FF]" aria-hidden="true" />Хүсэлт болон баримтаас <strong>{preview.prefilledCount}</strong> талбарыг урьдчилан бөглөнө.</p> : previewError ? <p className="text-[#FFC9D3]">{previewError}</p> : <p className="flex items-center gap-2 text-[#AEB9CC]"><Loader2 size={14} className="animate-spin" aria-hidden="true" />Тооцоолж байна…</p>}
          <ScoringLine scoring={preview?.scoring} className="mt-2" />
          {preview?.prefilledLabels?.length > 0 && <p className="mt-2 text-xs text-[#AEB9CC]">{preview.prefilledLabels.join(' · ')}</p>}
        </div>
        <p role="note" className={`mt-3 flex items-start gap-2 rounded-lg p-2 text-xs ${email.hasEmail && email.mailEnabled ? 'bg-[#4CC6FF]/10 text-[#A6E6FF]' : 'bg-[#F3CB55]/10 text-[#F7DC8A]'}`}><Mail size={14} className="mt-0.5 shrink-0" aria-hidden="true" />{emailLine}</p>
        <p className="mt-2 text-xs text-[#AEB9CC]">Холбоос {info?.linkDays || 3} хоног хүчинтэй. Шинэ холбоос үүсгэхэд өмнөх идэвхтэй холбоос хүчингүй болно.</p>
        {error && <p role="alert" data-testid="questionnaire-create-error" className={`mt-3 flex items-start gap-2 rounded-xl p-3 text-sm ${errorCode === 'RETURNED_ACTIVE' ? 'border border-[#F3CB55]/40 bg-[#F3CB55]/10 text-[#F7DC8A]' : 'bg-[#FF6B86]/10 text-[#FFC9D3]'}`}><AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />{error}</p>}
        <div className="mt-5 flex flex-wrap justify-end gap-2"><button type="button" className={BTN_LIGHT} disabled={busy} onClick={onClose}>Болих</button>
          <button type="button" className={BTN} disabled={busy || errorCode === 'RETURNED_ACTIVE'} onClick={create}>{busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Send size={16} aria-hidden="true" />}Холбоос үүсгэх</button></div>
      </> : <div className="mt-4 space-y-3">
        <p role="status" className="flex items-start gap-2 rounded-xl bg-[#34D399]/10 p-3 text-sm text-[#B5F5D9]"><CheckCircle2 size={16} className="mt-0.5 shrink-0" aria-hidden="true" />{sent === 'queued' ? `Анкетын холбоос ${email.maskedTo} хаяг руу имэйлээр илгээгдэж байна.` : 'Анкетын холбоос үүслээ. Имэйл илгээгдээгүй — холбоосыг хуулж харилцагчид илгээнэ үү.'}</p>
        <div><p className="mb-1 text-xs font-semibold text-[#AEB9CC]">Холбоос · {dt(result.expiresAt)} хүртэл</p>
          <div className="flex items-center gap-2"><input readOnly aria-label="Анкетын холбоос" value={result.url} onFocus={event => event.target.select()} className="adm-field min-h-11 min-w-0 flex-1 py-2 font-mono text-xs" />
            <button type="button" onClick={copy} className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-white/15 px-3 font-semibold text-white">{copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}{copied ? 'Хуулсан' : 'Хуулах'}</button></div></div>
        <p className="text-xs text-[#AEB9CC]">Холбоос зөвхөн одоо харагдана. Хаасны дараа дахин авах боломжгүй — хэрэгтэй бол шинэ холбоос үүсгэнэ.</p>
        {error && <p role="alert" className="rounded-lg bg-[#FF6B86]/10 p-2 text-sm text-[#FFC9D3]">{error}</p>}
        <div className="flex justify-end"><button type="button" className={BTN} onClick={onClose}>Хаах</button></div>
      </div>}
    </div>
  </div>;
}


export function AnswerView({ item, showRegister, showEmpty = false }) {
  const form = getQuestionnaireForm(item.formType);
  const answers = item.answers || {};
  if (!form) return null;
  const present = field => (field.type === 'table' ? Array.isArray(answers[field.key]) && answers[field.key].length > 0 : answers[field.key] !== undefined && answers[field.key] !== '');
  const cell = (field, value) => (field.type === 'register' && !showRegister ? maskRegister(value) : displayScalar(field, value));
  return <div className="space-y-3">{form.sections.filter(section => isFieldVisible(section, answers)).map(section => {
    const visible = section.fields.filter(field => isFieldVisible(field, answers));
    const fields = showEmpty && !section.system ? visible : visible.filter(present);
    if (!fields.length) return null;
    const scalars = fields.filter(field => field.type !== 'table');
    const spans = packFields(scalars, answers);
    const filled = fields.filter(present).length;
    return <section key={section.id} aria-label={section.title} className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-4">
      <h4 className="mb-3 flex flex-wrap items-center gap-2 text-[13px] font-semibold text-[#E6EBF3]">{section.title}
        {section.system ? <span className="rounded-full bg-[#4CC6FF]/10 px-2 py-0.5 text-[11px] font-medium text-[#A6E6FF]">Системээс</span> : <span className="text-[11px] font-normal tabular-nums text-[#8FA0B8]">{filled}/{fields.length}</span>}</h4>
      {scalars.length > 0 && <dl className="grid grid-cols-12 gap-x-5 gap-y-3 text-sm">{scalars.map(field => <div key={field.key} className={`min-w-0 ${spans[field.key] || 'col-span-12'}`}>
        <dt className="text-xs text-[#8FA0B8]">{field.label}</dt>
        <dd className={`mt-0.5 whitespace-pre-wrap break-words ${present(field) ? 'text-[#E6EBF3]' : 'text-[#5F6E85]'}`}>{present(field) ? cell(field, answers[field.key]) : '\u2014'}</dd></div>)}</dl>}
      {fields.filter(field => field.type === 'table').map(field => <div key={field.key} className={scalars.length ? 'mt-4' : ''}>
        {(scalars.length > 0 || section.fields.length > 1) && <h5 className="mb-1.5 text-xs font-semibold text-[#C5CEDC]">{field.label}</h5>}
        {!present(field) ? <p className="text-xs text-[#8FA0B8]">Мэдээлэл алга.</p>
          : <div className="overflow-x-auto rounded-xl border border-white/[0.08]"><table className="w-full min-w-[560px] border-collapse text-left text-xs text-[#E6EBF3]">
            <thead className="bg-white/[0.04]"><tr><th scope="col" className="w-8 px-2.5 py-2 font-medium text-[#8FA0B8]">#</th>{field.columns.map(column => <th key={column.key} scope="col" className="px-2.5 py-2 font-medium text-[#AEB9CC]">{column.label}</th>)}</tr></thead>
            <tbody className="divide-y divide-white/[0.06]">{answers[field.key].map((row, index) => <tr key={index}><td className="px-2.5 py-2 align-top tabular-nums text-[#8FA0B8]">{index + 1}</td>{field.columns.map(column => <td key={column.key} className="px-2.5 py-2 align-top">{!isFieldVisible(column, row) || row[column.key] === undefined ? <span className="text-[#5F6E85]">{'\u2014'}</span> : cell(column, row[column.key])}</td>)}</tr>)}</tbody></table></div>}
      </div>)}
    </section>;
  })}</div>;
}

export function PrefillDialog({ apiUrl, id, info, onClose, onSend }) {
  const [formType, setFormType] = useState(info?.defaultFormType || 'individual');
  const [state, setState] = useState({ loading: true, data: null, error: '' });
  const [showRegister, setShowRegister] = useState(false);
  useEffect(() => {
    let alive = true;
    fetchQuestionnairePrefill(apiUrl, id, formType)
      .then(data => { if (alive) setState({ loading: false, data, error: '' }); })
      .catch(err => { if (alive) setState({ loading: false, data: null, error: errorMessage(err, 'Урьдчилан бөглөсөн анкетыг харуулж чадсангүй.') }); });
    return () => { alive = false; };
  }, [apiUrl, id, formType]);
  const choose = value => { setState({ loading: true, data: null, error: '' }); setFormType(value); };
  const types = info?.formTypes || Object.entries(QUESTIONNAIRE_FORM_LABELS).map(([value, label]) => ({ value, label }));
  const data = state.data;
  return <div className="fixed inset-0 z-[60] grid place-items-center adm-drawer-overlay p-3 sm:p-4" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div role="dialog" aria-modal="true" data-nested-dialog="" aria-labelledby="prefill-dialog-title" className="adm-drawer adm-modal flex max-h-[94vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl" onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); onClose(); } }}>
      <div className="border-b border-white/10 p-4 sm:p-5">
        <h3 id="prefill-dialog-title" className="text-lg font-bold text-white">Урьдчилан бөглөсөн анкет</h3>
        <p className="mt-1 text-xs text-[#AEB9CC]">Хүсэлт болон баримтаас автоматаар бөглөсөн мэдээлэл. Зөвхөн харах — ямар нэг холбоос үүсэхгүй, өгөгдөл өөрчлөгдөхгүй.</p>
        <div className="mt-3 flex flex-wrap items-center gap-2"><div role="radiogroup" aria-label="Анкетын төрөл" className="inline-flex gap-2">{types.map(option => <label key={option.value} className={`flex min-h-10 cursor-pointer items-center rounded-xl border px-4 text-sm font-semibold ${formType === option.value ? 'border-[#4CC6FF] bg-[#4CC6FF]/15 text-white' : 'border-white/15 text-[#C5CEDC]'}`}>
          <input type="radio" name="prefill-type" value={option.value} checked={formType === option.value} onChange={() => choose(option.value)} className="sr-only" />{option.label}</label>)}</div>
          <button type="button" aria-pressed={showRegister} onClick={() => setShowRegister(value => !value)} className="min-h-8 rounded-lg px-2 text-xs text-[#AEB9CC] hover:bg-white/[0.08]">{showRegister ? 'Регистр нуух' : 'Регистр харах'}</button></div>
        {data && <p className="mt-2 text-xs text-[#A6E6FF]"><Sparkles size={12} className="mr-1 inline" aria-hidden="true" />{data.prefilledKeys.length} талбар автоматаар бөглөгдсөн.</p>}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5" aria-live="polite">
        {state.loading && <p className="flex items-center gap-2 text-sm text-[#AEB9CC]"><Loader2 size={14} className="animate-spin" aria-hidden="true" />Ачаалж байна…</p>}
        {state.error && <p role="alert" className="rounded-lg bg-[#FF6B86]/10 p-2 text-sm text-[#FFC9D3]">{state.error}</p>}
        {data && <div data-testid="prefill-view"><ScoringLine scoring={data.scoring} className="mb-4" /><AnswerView item={{ formType: data.formType, answers: data.answers }} showRegister={showRegister} showEmpty /></div>}
      </div>
      <div className="flex flex-wrap justify-end gap-2 border-t border-white/10 p-4">
        <button type="button" className={BTN_LIGHT} onClick={onClose}>Хаах</button>
        {info?.allowed?.create && <button type="button" className={BTN} onClick={onSend}><Send size={16} aria-hidden="true" />Харилцагчаас анкет авах</button>}
      </div>
    </div>
  </div>;
}

export function QuestionnaireSection({ info, error, onCreate, onView, onReview }) {
  const items = Array.isArray(info?.items) ? info.items : [];
  const latest = items[0];
  const latestSubmitted = items.find(item => item.status === 'confirmed') || items.find(item => item.status === 'submitted');
  if (!info && !error) return null;
  return <section aria-labelledby="questionnaire-section" className="adm-drawer-card">
    <h3 id="questionnaire-section" className="adm-drawer-card__title">Дэлгэрэнгүй анкет</h3>
    {error && <p role="alert" className="rounded-lg bg-[#FF6B86]/10 p-2 text-sm text-[#FFC9D3]">{error}</p>}
    {info && !latest && <p className="text-sm text-[#AEB9CC]">Анкет илгээгээгүй байна.{info.allowed?.create ? '' : ` ${info.allowed?.reason || ''}`}</p>}
    {latest && <ul className="space-y-2" aria-label="Анкетын түүх">{items.map(item => {
      const [label, tone] = STATUS[item.status] || STATUS.revoked;
      return <li key={item.id} className="adm-glass-row flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 text-sm text-[#E6EBF3]">
        <ClipboardList size={14} className="shrink-0 text-[#AEB9CC]" aria-hidden="true" /><span className="font-semibold">{item.formLabel}</span>
        <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${tone}`}>{label}</span>
        <span className="text-xs text-[#AEB9CC]">Илгээсэн: {dt(item.createdAt)}{item.createdBy?.name ? ` · ${item.createdBy.name}` : ''}</span>
        {item.status === 'sent' && <span className="text-xs text-[#AEB9CC]">Хүчинтэй: {dt(item.expiresAt)} хүртэл</span>}
        {(item.status === 'submitted' || item.status === 'confirmed') && <span className="text-xs text-[#B5F5D9]">Бөглөсөн: {dt(item.submittedAt)}</span>}
        {item.status === 'returned' && <span className="text-xs text-[#F7DC8A]">Хүчинтэй: {dt(item.expiresAt)} хүртэл</span>}
        {item.status === 'expired' && <span className="text-xs text-[#F7DC8A]">Дууссан: {dt(item.expiresAt)}</span>}
        <ScoringLine scoring={item.scoring} className="basis-full" />
      </li>;
    })}</ul>}
    {info && onView && <button type="button" className={`${BTN_LIGHT} mt-3 mr-2`} onClick={onView}><ClipboardList size={16} aria-hidden="true" />Урьдчилан бөглөсөн анкет харах</button>}
    {info?.allowed?.create && <button type="button" className={`${BTN_LIGHT} mt-3`} onClick={onCreate}><Send size={16} aria-hidden="true" />{latest ? (latest.status === 'submitted' || latest.status === 'confirmed' ? 'Дахин анкет илгээх' : 'Шинэ холбоос үүсгэх / дахин илгээх') : 'Дэлгэрэнгүй анкет авах'}</button>}
    {latestSubmitted && onReview && <button type="button" className={`${BTN_LIGHT} mt-3 ml-2`} onClick={onReview}><CheckCircle2 size={16} aria-hidden="true" />Ирсэн анкетыг нээх</button>}
  </section>;
}
