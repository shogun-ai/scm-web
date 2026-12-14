import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock, Loader2, Plus, Save, Send, Sparkles, Trash2 } from 'lucide-react';
import {
  QUESTIONNAIRE_CONFIRM_LABEL, computeTotals, getQuestionnaireForm, questionnaireFields, validateQuestionnaire,
} from '@shared/loanQuestionnaireSchema';
import { API_URL, errorMessage } from '../api';
import { AutoHint, FieldRow, TableField } from './QuestionnaireForm';
import { NUMERIC, hasValue, idOf, parseNumber, same, withDefaultRows } from './questionnaireFormUtils';
import { fetchPublicQuestionnaire, saveQuestionnaireDraft, submitQuestionnaire } from './questionnaireApi';

const dt = value => { try { return value ? new Date(value).toLocaleString('mn-MN', { dateStyle: 'medium', timeStyle: 'short' }) : ''; } catch { return ''; } };
const EXPIRED_MESSAGE = 'Холбоосын хугацаа дууссан эсвэл шинэ холбоосоор солигдсон тул илгээх боломжгүй боллоо. Таны бөглөсөн мэдээлэл энэ дэлгэц дээр хэвээр байна — зээлийн ажилтнаас шинэ холбоос авна уу.';
export default function QuestionnairePage({ token, apiUrl = API_URL }) {
  const [state, setState] = useState({ status: 'loading', data: null });
  const [answers, setAnswers] = useState({});
  const [errors, setErrors] = useState({});
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState('');
  const [formError, setFormError] = useState('');
  const [savedAt, setSavedAt] = useState(null);
  const [expired, setExpired] = useState(false);
  const initialRef = useRef({});
  const doneRef = useRef(null);

  useEffect(() => {
    document.title = 'Дэлгэрэнгүй анкет | SCM';
    const metas = [['robots', 'noindex,nofollow'], ['referrer', 'no-referrer']].map(([name, content]) => { const meta = document.createElement('meta'); meta.name = name; meta.content = content; document.head.appendChild(meta); return meta; });
    return () => metas.forEach(meta => meta.remove());
  }, []);

  useEffect(() => {
    let alive = true;
    fetchPublicQuestionnaire(apiUrl, token)
      .then(data => {
        if (!alive) return;
        if (data.status === 'submitted') { setState({ status: 'submitted', data }); return; }
        initialRef.current = data.answers || {};
        setAnswers(withDefaultRows(data.formType, data.answers)); setSavedAt(data.draftSavedAt || null);
        setState({ status: 'ready', data });
      })
      .catch(error => { if (alive) setState({ status: [404, 410, 400].includes(error.response?.status) ? 'invalid' : error.response?.status === 503 ? 'disabled' : 'error', data: null, message: errorMessage(error, '') }); });
    return () => { alive = false; };
  }, [apiUrl, token]);
  useEffect(() => { if (state.status === 'done') doneRef.current?.focus(); }, [state.status]);

  const formType = state.data?.formType;
  const form = getQuestionnaireForm(formType);
  const prefilled = useMemo(() => new Set(state.data?.prefilledKeys || []), [state.data]);
  const numbers = useMemo(() => {
    if (!form) return {};
    const out = {};
    for (const field of questionnaireFields(formType)) if (NUMERIC.includes(field.type)) { const value = parseNumber(answers[field.key]); if (value !== undefined) out[field.key] = value; }
    return computeTotals(formType, out);
  }, [form, formType, answers]);

  const setValue = useCallback((key, value) => {
    setAnswers(previous => ({ ...previous, [key]: value }));
    setErrors(previous => { if (!Object.keys(previous).some(path => path === key || path.startsWith(`${key}.`))) return previous; return Object.fromEntries(Object.entries(previous).filter(([path]) => path !== key && !path.startsWith(`${key}.`))); });
    setNotice('');
  }, []);

  const showErrors = list => {
    setErrors(list);
    const first = Object.keys(list).find(key => key !== '_form' && key !== 'confirmed') || (list.confirmed ? 'confirmed' : '');
    if (list._form) setFormError(list._form);
    if (first) setTimeout(() => { const element = document.getElementById(idOf(first)) || document.getElementById(idOf(first.split('.')[0])); element?.scrollIntoView({ block: 'center', behavior: 'smooth' }); element?.focus?.({ preventScroll: true }); }, 30);
  };

  const buildPayload = () => Object.fromEntries(Object.entries(answers).filter(([key]) => questionnaireFields(formType).some(field => field.key === key && field.type !== 'computed' && !field.system)));

  const saveDraft = async () => {
    if (busy) return;
    setBusy('draft'); setFormError(''); setNotice('');
    try { const result = await saveQuestionnaireDraft(apiUrl, token, buildPayload()); setSavedAt(result.draftSavedAt); setNotice('Анкет түр хадгалагдлаа. Дараа энэ холбоосоор үргэлжлүүлж болно.'); }
    catch (error) {
      if (error.response?.status === 400 && error.response.data?.errors) { showErrors(error.response.data.errors); setFormError('Мэдээллээ шалгана уу.'); }
      else if (error.response?.status === 409) setState({ status: 'submitted', data: state.data });
      else if (error.response?.status === 404) { setExpired(true); setFormError(EXPIRED_MESSAGE); }
      else setFormError(errorMessage(error, 'Хадгалж чадсангүй. Дахин оролдоно уу.'));
    } finally { setBusy(''); }
  };

  const submit = async event => {
    event.preventDefault();
    if (busy) return;
    setFormError(''); setNotice('');
    const result = validateQuestionnaire(formType, buildPayload(), { final: true, confirmed });
    if (!result.ok) { showErrors(result.errors); setFormError('Мэдээллээ шалгана уу: улаанаар тэмдэглэсэн талбарыг засна уу.'); return; }
    setBusy('submit');
    try {
      const response = await submitQuestionnaire(apiUrl, token, buildPayload(), true);
      setState({ status: 'done', data: { ...state.data, submittedAt: response.submittedAt } });
    } catch (error) {
      const code = error.response?.status;
      if (code === 400 && error.response.data?.errors) { showErrors(error.response.data.errors); setFormError('Мэдээллээ шалгана уу.'); }
      else if (code === 409) setState({ status: 'submitted', data: state.data });
      else if (code === 404) { setExpired(true); setFormError(EXPIRED_MESSAGE); }
      else setFormError(errorMessage(error, 'Илгээж чадсангүй. Оруулсан мэдээлэл энэ дэлгэцэд хадгалагдсан тул дахин оролдоно уу.'));
    } finally { setBusy(''); }
  };

  const shell = children => <div className="min-h-screen bg-slate-100 text-slate-900">
    <header className="bg-[#003B5C] text-white"><div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-4"><p className="text-lg font-bold tracking-wide">SCM</p><p className="text-sm text-white/80">Дэлгэрэнгүй анкет</p></div></header>
    <main className="mx-auto max-w-3xl px-4 pb-40 pt-5 sm:pt-8">{children}</main></div>;
  const card = (icon, title, text, extra) => shell(<section role={extra?.role || 'status'} ref={extra?.ref} tabIndex={extra?.ref ? -1 : undefined} className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">{icon}<h1 className="text-2xl font-semibold">{title}</h1><p className="mt-3 text-slate-600">{text}</p>{extra?.children}</section>);

  if (state.status === 'loading') return shell(<p role="status" className="flex items-center gap-3 text-slate-600"><Loader2 className="animate-spin" size={20} aria-hidden="true" />Ачаалж байна…</p>);
  if (state.status === 'invalid') return card(<Clock size={44} className="mx-auto mb-4 text-amber-600" aria-hidden="true" />, 'Холбоос хүчингүй эсвэл хугацаа дууссан', 'Энэ холбоосоор анкет бөглөх боломжгүй байна. Шинэ холбоос авахын тулд бидэнтэй холбогдоно уу.', { role: 'alert' });
  if (state.status === 'disabled') return card(<AlertTriangle size={44} className="mx-auto mb-4 text-amber-600" aria-hidden="true" />, 'Үйлчилгээ түр хаалттай', 'Түр хүлээгээд дахин оролдоно уу.', { role: 'alert' });
  if (state.status === 'error') return card(<AlertTriangle size={44} className="mx-auto mb-4 text-red-600" aria-hidden="true" />, 'Ачаалж чадсангүй', state.message || 'Түр хүлээгээд хуудсыг дахин ачаална уу.', { role: 'alert' });
  if (state.status === 'submitted') return card(<CheckCircle2 size={48} className="mx-auto mb-4 text-emerald-600" aria-hidden="true" />, 'Илгээгдсэн', `Энэ анкет ${state.data?.submittedAt ? `${dt(state.data.submittedAt)}-д ` : ''}аль хэдийн илгээгдсэн тул дахин засах боломжгүй.`, { children: state.data?.requestNo ? <p className="mt-5 rounded-xl bg-slate-50 p-4 text-sm">Хүсэлтийн дугаар <strong className="block text-lg">{state.data.requestNo}</strong></p> : null });
  if (state.status === 'done') return card(<CheckCircle2 size={52} className="mx-auto mb-4 text-emerald-600" aria-hidden="true" />, 'Анкет амжилттай илгээгдлээ', 'Баярлалаа. Манай ажилтан таны анкетыг хянаж, шаардлагатай бол тантай холбогдоно. Энэ холбоос дахин ашиглагдахгүй.', { ref: doneRef, children: state.data?.requestNo ? <p className="mt-5 rounded-xl bg-slate-50 p-4 text-sm">Хүсэлтийн дугаар <strong className="block text-lg">{state.data.requestNo}</strong></p> : null });

  const data = state.data;
  const disabled = Boolean(busy);
  const locked = disabled || expired;
  const prefilledCount = prefilled.size;
  return shell(<form onSubmit={submit} noValidate>
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h1 className="text-xl font-semibold sm:text-2xl">{form.title}</h1>
      <dl className="mt-3 grid gap-x-6 gap-y-1 text-sm text-slate-600 sm:grid-cols-2">
        <div><dt className="inline">Хүсэлтийн дугаар: </dt><dd className="inline font-semibold text-slate-900">{data.requestNo}</dd></div>
        {data.productName && <div><dt className="inline">Бүтээгдэхүүн: </dt><dd className="inline font-semibold text-slate-900">{data.productName}</dd></div>}
        {data.expiresAt && <div className="sm:col-span-2"><dt className="inline">Холбоос хүчинтэй: </dt><dd className="inline font-semibold text-slate-900">{dt(data.expiresAt)} хүртэл</dd></div>}
      </dl>
      {prefilledCount > 0 && <p className="mt-4 flex items-start gap-2 rounded-xl bg-sky-50 p-3 text-sm text-sky-900"><Sparkles size={16} className="mt-0.5 shrink-0" aria-hidden="true" />Таны өмнө өгсөн мэдээлэл, баримтаас {prefilledCount} хэсгийг автоматаар бөглөсөн. Шалгаад, буруу байвал засаж, дутууг нөхнө үү.</p>}
      <p className="mt-3 text-xs text-slate-500">Од (*) тэмдэгтэй талбарыг заавал бөглөнө. Анкетыг зөвхөн нэг удаа илгээнэ.</p>
    </section>

    <fieldset disabled={disabled} className="mt-5 space-y-5 border-0 p-0">
      {form.sections.filter(section => !section.system || section.fields.some(field => prefilled.has(field.key) || hasValue(answers[field.key]))).map((section, sectionIndex) => <section key={section.id} aria-labelledby={`sec-${section.id}`} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <h2 id={`sec-${section.id}`} className="flex items-center gap-2 text-lg font-semibold text-[#003B5C]"><span className="grid h-7 w-7 place-items-center rounded-full bg-[#003B5C] text-sm text-white" aria-hidden="true">{sectionIndex + 1}</span>{section.title}</h2>
        {section.note && <p className="mt-1 text-sm text-slate-600">{section.note}</p>}
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {section.fields.map(field => field.type === 'table'
            ? <div key={field.key} className="sm:col-span-2"><TableField field={field} rows={answers[field.key]} initialRows={initialRef.current[field.key]} auto={prefilled.has(field.key) && same(answers[field.key], initialRef.current[field.key])} onChange={rows => setValue(field.key, rows)} errors={errors} disabled={disabled} /></div>
            : <FieldRow key={field.key} field={field} path={field.key} value={answers[field.key]} computedValue={numbers[field.key]} onChange={value => setValue(field.key, value)} error={errors[field.key]} auto={prefilled.has(field.key) && (field.system || same(answers[field.key], initialRef.current[field.key]))} disabled={disabled} />)}
        </div>
      </section>)}

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <label htmlFor="q-confirmed" className="flex cursor-pointer items-start gap-3 text-base font-medium">
          <input id="q-confirmed" type="checkbox" checked={confirmed} aria-invalid={Boolean(errors.confirmed) || undefined} aria-describedby={errors.confirmed ? 'q-confirmed-err' : undefined} onChange={event => { setConfirmed(event.target.checked); setErrors(previous => { const { confirmed: _removed, ...rest } = previous; return rest; }); }} className="mt-1 h-5 w-5 shrink-0 accent-[#003B5C]" />
          <span>{QUESTIONNAIRE_CONFIRM_LABEL} <span className="text-red-600" aria-hidden="true">*</span></span>
        </label>
        {errors.confirmed && <p id="q-confirmed-err" role="alert" className="mt-2 text-sm text-red-700">{errors.confirmed}</p>}
      </section>
    </fieldset>

    <div className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto max-w-3xl px-4 py-3">
        {(formError || notice) && <p role={formError ? 'alert' : 'status'} className={`mb-2 rounded-lg px-3 py-2 text-sm ${formError ? 'bg-red-50 text-red-800' : 'bg-emerald-50 text-emerald-800'}`}>{formError || notice}</p>}
        <div className="flex gap-3">
          <button type="button" onClick={saveDraft} disabled={locked} className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-[#003B5C] px-4 text-sm font-semibold text-[#003B5C] hover:bg-[#003B5C]/5 disabled:opacity-60 sm:flex-none">{busy === 'draft' ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Save size={16} aria-hidden="true" />}Түр хадгалах</button>
          <button type="submit" disabled={locked} className="inline-flex min-h-12 flex-[2] items-center justify-center gap-2 rounded-xl bg-[#003B5C] px-5 text-sm font-semibold text-white hover:bg-[#00507d] disabled:opacity-60">{busy === 'submit' ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Send size={16} aria-hidden="true" />}Анкет илгээх</button>
        </div>
        {savedAt && <p className="mt-1 text-center text-[11px] text-slate-500">Сүүлд хадгалсан: {dt(savedAt)}</p>}
      </div>
    </div>
  </form>);
}
