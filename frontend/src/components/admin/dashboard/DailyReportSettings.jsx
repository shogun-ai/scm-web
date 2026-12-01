import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import axios from 'axios';
import { AlertTriangle, Eye, Mail, Send, X } from 'lucide-react';
import GlassCard from '../theme/GlassCard';
import { SPECTRUM } from '../theme/spectrum';
import { Toggle } from '../ui/Form';
import { API_URL, errorMessage, getAuthHeaders } from '../../loanTask/api';
import { MAX_RECIPIENTS, addRecipients, catchUpHint, draftError, lastResultText, sameSettings } from './dailyReportForm';

const endpoint = (apiUrl, path = '') => `${apiUrl || API_URL}/api/admin/daily-report${path}`;
const DAY_OPTIONS = [['everyday', 'Өдөр бүр'], ['weekdays', 'Даваа–Баасан']];
const isAdminUser = user => user?.role === 'admin' || (Array.isArray(user?.roles) && user.roles.includes('admin'));

function PreviewModal({ html, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    const previous = document.activeElement;
    ref.current?.focus();
    const onKey = event => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); previous?.focus?.(); };
  }, [onClose]);
  return createPortal(
    <div className="adm-drawer-overlay fixed inset-0 z-[70] grid place-items-center overflow-y-auto p-3 sm:p-4" style={{ '--hue': SPECTRUM.cyan }} onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Өглөөний тайлан — урьдчилан харах" className="adm-drawer adm-modal flex max-h-[92vh] w-full max-w-[720px] flex-col rounded-3xl p-4 outline-none sm:p-5">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h3 className="flex items-center gap-2 text-lg font-bold text-white"><Eye size={18} aria-hidden="true" />Урьдчилан харах</h3>
          <button type="button" onClick={onClose} aria-label="Хаах (Esc)" className="grid h-10 w-10 place-items-center rounded-xl text-[#C5CEDC] hover:bg-white/[0.08] hover:text-white"><X size={18} aria-hidden="true" /></button>
        </div>
        <iframe title="Өглөөний тайлан" sandbox="" srcDoc={html} className="min-h-0 w-full flex-1 rounded-2xl bg-white" style={{ height: '72vh' }} />
      </div>
    </div>,
    document.body,
  );
}

export default function DailyReportSettings({ apiUrl, user, index = 10 }) {
  const admin = isAdminUser(user);
  const [saved, setSaved] = useState(null);
  const [draft, setDraft] = useState(null);
  const [meta, setMeta] = useState({ lastResult: null, lastSentDay: '', mailerEnabled: true });
  const [input, setInput] = useState('');
  const [inputError, setInputError] = useState('');
  const [busy, setBusy] = useState('');
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState(null);
  const [previewHtml, setPreviewHtml] = useState('');
  const closePreview = useCallback(() => setPreviewHtml(''), []);

  const apply = useCallback(data => {
    setSaved(data.settings);
    setDraft(data.settings);
    setMeta({ lastResult: data.lastResult || null, lastSentDay: data.lastSentDay || '', mailerEnabled: Boolean(data.mailerEnabled) });
  }, []);

  useEffect(() => {
    if (!admin) return undefined;
    let cancelled = false;
    axios.get(endpoint(apiUrl), { headers: getAuthHeaders(), timeout: 20000 })
      .then(response => { if (!cancelled) apply(response.data); })
      .catch(error => { if (!cancelled) setLoadError(errorMessage(error, 'Тохиргоо ачаалж чадсангүй.')); });
    return () => { cancelled = true; };
  }, [admin, apiUrl, apply]);

  if (!admin) return null;

  const request = () => ({ headers: getAuthHeaders(), timeout: 20000 });
  const patch = values => { setDraft(current => ({ ...current, ...values })); setNotice(null); };
  const commitInput = text => {
    const { list, rejected, overflow } = addRecipients(draft.recipients, text);
    patch({ recipients: list });
    setInput(rejected.join(' '));
    setInputError(overflow ? `Хамгийн ихдээ ${MAX_RECIPIENTS} хүлээн авагч.` : rejected.length ? `Буруу имэйл: ${rejected.join(', ')}` : '');
  };
  const onInputKey = event => {
    if (['Enter', ',', ';', ' '].includes(event.key) && input.trim()) { event.preventDefault(); commitInput(input); }
    else if (event.key === 'Backspace' && !input && draft.recipients.length) patch({ recipients: draft.recipients.slice(0, -1) });
  };

  const validation = draft ? draftError(draft) : '';
  const catchUp = draft ? catchUpHint(draft, meta.lastSentDay) : '';
  const dirty = Boolean(draft && saved && !sameSettings(draft, saved));
  const run = async (name, job) => {
    setBusy(name); setNotice(null);
    try { await job(); } catch (error) { setNotice({ ok: false, text: errorMessage(error, 'Алдаа гарлаа. Дахин оролдоно уу.') }); } finally { setBusy(''); }
  };

  const save = () => run('save', async () => {
    const response = await axios.put(endpoint(apiUrl), draft, request());
    apply(response.data);
    setNotice({ ok: true, text: 'Хадгаллаа.' });
  });
  const preview = () => run('preview', async () => {
    const response = await axios.get(endpoint(apiUrl, '/preview'), { ...request(), params: { includeTrust: draft.includeTrust ? 1 : 0 }, responseType: 'text', transformResponse: data => data });
    setPreviewHtml(String(response.data || ''));
  });
  const sendTest = () => run('test', async () => {
    const response = await axios.post(endpoint(apiUrl, '/test'), {}, request());
    setNotice({ ok: true, text: `Туршилтын имэйл илгээлээ (${response.data?.sent ?? 1}). Өөрийн имэйл хаягаа шалгана уу.` });
    const refreshed = await axios.get(endpoint(apiUrl), request());
    setMeta({ lastResult: refreshed.data.lastResult || null, lastSentDay: refreshed.data.lastSentDay || '', mailerEnabled: Boolean(refreshed.data.mailerEnabled) });
  });

  const segment = (active, label, onClick) => <button key={label} type="button" aria-pressed={active} onClick={onClick} className="adm-chip-btn" style={{ '--hue': SPECTRUM.cyan }}>{label}</button>;

  return <GlassCard hue="cyan" tilt={false} className="adm-rise p-5 md:p-6" style={{ '--d': index }} aria-labelledby="daily-report-title">
    <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
      <div>
        <p className="adm-eyebrow">Автомат тайлан</p>
        <h3 id="daily-report-title" className="mt-1.5 flex items-center gap-2 text-[17px] font-bold tracking-tight text-white"><Mail size={18} aria-hidden="true" />Өглөөний тайлан (имэйл)</h3>
        <p className="mt-1 max-w-xl text-[13px] text-[var(--adm-ink-3)]">Өглөө бүр зээл ба итгэлцлийн хүсэлтийн infographic тайланг имэйлээр илгээнэ. Хувь хүний мэдээлэл ороогүй.</p>
      </div>
      {draft && <Toggle checked={draft.enabled} onChange={value => patch({ enabled: value })} label={draft.enabled ? 'Идэвхтэй' : 'Идэвхгүй'} />}
    </div>

    {loadError && <p role="alert" className="rounded-xl border border-[#FF8FA3]/30 bg-[#FF8FA3]/10 px-4 py-3 text-sm text-[#FFC9D3]">{loadError}</p>}
    {!draft && !loadError && <div className="adm-skeleton h-40 w-full" />}

    {draft && <div className="space-y-5">
      {!meta.mailerEnabled && <p role="status" className="flex items-start gap-2 rounded-xl border border-[#F3CB55]/30 bg-[#F3CB55]/10 px-4 py-3 text-[13px] text-[#F7DC8A]"><AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />Имэйлийн холболт (SMTP) серверт тохируулагдаагүй тул тайлан илгээгдэхгүй. Серверийн MAIL_ENABLED, SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS тохиргоог хийнэ үү.</p>}

      <div>
        <label htmlFor="daily-report-recipients" className="adm-label">Хүлээн авагчид ({draft.recipients.length}/{MAX_RECIPIENTS})</label>
        <div className="adm-field mt-1.5 flex min-h-[44px] flex-wrap items-center gap-2 !py-2" style={{ '--hue': SPECTRUM.cyan }}>
          {draft.recipients.map(email => <span key={email} className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.08] py-1 pl-3 pr-1 text-[13px] text-white ring-1 ring-inset ring-white/10">
            {email}
            <button type="button" onClick={() => patch({ recipients: draft.recipients.filter(item => item !== email) })} aria-label={`${email} хасах`} className="grid h-6 w-6 place-items-center rounded-full text-[var(--adm-ink-3)] hover:bg-white/10 hover:text-white"><X size={13} aria-hidden="true" /></button>
          </span>)}
          <input id="daily-report-recipients" type="email" inputMode="email" autoComplete="off" value={input} onChange={event => { setInput(event.target.value); setInputError(''); }} onKeyDown={onInputKey} onBlur={() => { if (input.trim()) commitInput(input); }}
            onPaste={event => { const text = event.clipboardData?.getData('text'); if (text && /[\s,;]/.test(text.trim())) { event.preventDefault(); commitInput(text); } }}
            placeholder={draft.recipients.length ? 'Имэйл нэмэх…' : 'name@scm.mn — Enter дарж нэмнэ'} aria-describedby="daily-report-recipients-help" className="min-w-[180px] flex-1 bg-transparent text-sm text-white outline-none placeholder:text-[var(--adm-ink-3)]" />
        </div>
        <p id="daily-report-recipients-help" className={`mt-1.5 text-xs ${inputError ? 'text-[#FFC9D3]' : 'text-[var(--adm-ink-3)]'}`} role={inputError ? 'alert' : undefined}>{inputError || 'Enter, таслал эсвэл зайгаар тусгаарлан нэмнэ. Хүн бүрт тусад нь илгээнэ.'}</p>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="daily-report-time" className="adm-label">Илгээх цаг (Улаанбаатар)</label>
          <input id="daily-report-time" type="time" value={draft.sendTime} onChange={event => patch({ sendTime: event.target.value })} className="adm-field mt-1.5 w-full sm:max-w-[180px]" style={{ '--hue': SPECTRUM.cyan }} />
        </div>
        <div>
          <span className="adm-label" id="daily-report-days">Давтамж</span>
          <div role="group" aria-labelledby="daily-report-days" className="mt-1.5 flex flex-wrap gap-2">
            {DAY_OPTIONS.map(([value, label]) => segment(draft.days === value, label, () => patch({ days: value })))}
          </div>
        </div>
      </div>

      <Toggle checked={draft.includeTrust} onChange={value => patch({ includeTrust: value })} label="Итгэлцлийн хүсэлтийг оруулах" />

      {catchUp && !validation && <p role="note" className="text-[12.5px] text-[#F7DC8A]">{catchUp}</p>}

      {validation && <p role="alert" className="text-[13px] text-[#FFC9D3]">{validation}</p>}

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={save} disabled={Boolean(busy) || Boolean(validation) || !dirty} className="adm-btn disabled:opacity-50" style={{ '--hue': SPECTRUM.green }}>{busy === 'save' ? 'Хадгалж байна…' : 'Хадгалах'}</button>
        <button type="button" onClick={preview} disabled={Boolean(busy)} className="adm-btn disabled:opacity-50" style={{ '--hue': SPECTRUM.cyan }}><Eye size={16} aria-hidden="true" />{busy === 'preview' ? 'Бэлтгэж байна…' : 'Урьдчилан харах'}</button>
        <button type="button" onClick={sendTest} disabled={Boolean(busy) || !meta.mailerEnabled || dirty} title={dirty ? 'Эхлээд хадгална уу' : undefined} className="adm-btn disabled:opacity-50" style={{ '--hue': SPECTRUM.indigo }}><Send size={16} aria-hidden="true" />{busy === 'test' ? 'Илгээж байна…' : 'Туршилт илгээх'}</button>
      </div>

      <div aria-live="polite" className="min-h-5 text-[13px]">
        {notice && <p className={notice.ok ? 'text-[#86EFC4]' : 'text-[#FFC9D3]'} role={notice.ok ? 'status' : 'alert'}>{notice.text}</p>}
      </div>
      <p className="text-[12.5px] text-[var(--adm-ink-3)]">{lastResultText(meta.lastResult)}{meta.lastResult && !meta.lastResult.ok && meta.lastResult.failed > 0 ? ' — зарим хаяг руу илгээж чадсангүй.' : ''}</p>
    </div>}
    {previewHtml && <PreviewModal html={previewHtml} onClose={closePreview} />}
  </GlassCard>;
}
