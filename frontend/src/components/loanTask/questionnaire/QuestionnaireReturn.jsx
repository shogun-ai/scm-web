import { useMemo, useState } from 'react';
import { AlertTriangle, Check, CheckCircle2, Copy, Loader2, Undo2 } from 'lucide-react';
import { getQuestionnaireForm, isFieldVisible } from '@shared/loanQuestionnaireSchema';
import { errorMessage } from '../api';
import { returnStaffQuestionnaire } from './questionnaireApi';

const BTN = 'adm-btn disabled:translate-y-0 disabled:opacity-50';
const BTN_LIGHT = 'adm-chip-action disabled:opacity-50';
const dt = value => { try { return value ? new Date(value).toLocaleString('mn-MN') : ''; } catch { return ''; } };
export const RETURN_NOTE_MIN = 5;
export const RETURN_NOTE_MAX = 1000;

// Staff returns a submitted questionnaire to the applicant with a required note and optional highlighted fields.
// For an already returned questionnaire the same dialog re-issues a fresh link (the old one stops working).
export default function ReturnDialog({ apiUrl, id, item, onClose, onDone, onStale }) {
  const reissue = item.status === 'returned' || item.status === 'expired';
  const [note, setNote] = useState(reissue ? item.returned?.note || '' : '');
  const [keys, setKeys] = useState(() => new Set(reissue ? item.returned?.keys || [] : []));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [errorCode, setErrorCode] = useState('');
  const [result, setResult] = useState(null);
  const [copied, setCopied] = useState(false);
  // Highlightable fields grouped by section (same order as the applicant sees them).
  const groups = useMemo(() => (getQuestionnaireForm(item.formType)?.sections || []).filter(section => !section.system && isFieldVisible(section, item.answers || {}))
    .map(section => ({ id: section.id, title: section.title, fields: section.fields.filter(field => !field.system && field.type !== 'computed' && isFieldVisible(field, item.answers || {})) }))
    .filter(group => group.fields.length), [item]);
  const missing = Array.isArray(item.missing) ? item.missing : [];
  const toggle = key => setKeys(previous => { const next = new Set(previous); if (next.has(key)) next.delete(key); else next.add(key); return next; });
  const trimmed = note.trim();
  const noteError = trimmed.length < RETURN_NOTE_MIN ? `Тайлбар хамгийн багадаа ${RETURN_NOTE_MIN} тэмдэгттэй байна.` : trimmed.length > RETURN_NOTE_MAX ? `Тайлбар ${RETURN_NOTE_MAX} тэмдэгтээс хэтрэхгүй.` : '';

  const submit = async () => {
    if (noteError) { setError(noteError); return; }
    setBusy(true); setError(''); setErrorCode('');
    try {
      const data = await returnStaffQuestionnaire(apiUrl, id, item.id, { note: trimmed, keys: [...keys], expectedRevision: item.revision || 0 });
      setResult(data); onDone?.(data);
    } catch (err) {
      if (err.response?.status === 409 && err.response.data?.code === 'STALE') { setError(err.response.data.message || 'Анкетыг өөр ажилтан өөрчилсөн байна. Дахин ачаална уу.'); onStale?.(); }
      else { setError(errorMessage(err, 'Буцааж чадсангүй.')); setErrorCode(err.response?.data?.code || ''); }
    } finally { setBusy(false); }
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(result.url); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { setError('Холбоосыг гараар хуулна уу.'); }
  };
  const sent = result?.email?.result;

  return <div className="fixed inset-0 z-[70] grid place-items-center adm-drawer-overlay p-3 sm:p-4" onMouseDown={event => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <div role="dialog" aria-modal="true" data-nested-dialog="" aria-labelledby="return-dialog-title" data-testid="return-dialog" className="adm-drawer adm-modal max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-3xl p-5 sm:p-6" onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); if (!busy) onClose(); } }}>
      <h3 id="return-dialog-title" className="text-lg font-bold text-white">{reissue ? 'Буцаасан анкетын холбоос шинэчлэх' : 'Анкетыг буцааж бөглүүлэх'}</h3>
      {!result ? <>
        <p className="mt-1 text-xs text-[#AEB9CC]">Харилцагчид шинэ 3 хоногийн холбоос илгээнэ. Өмнөх холбоос хүчингүй болно. Харилцагчийн өмнөх илгээлт хэвээр хадгалагдана.{!reissue && ' Ажилтны хийсэн засвар формд орохгүй (тусад нь хадгалагдана).'}</p>
        <label className="mt-4 block text-sm font-semibold text-white" htmlFor="return-note">Харилцагчид үлдээх тайлбар <span className="text-[#FFC9D3]">*</span></label>
        <textarea id="return-note" data-testid="return-note" rows={4} maxLength={RETURN_NOTE_MAX + 200} value={note} onChange={event => setNote(event.target.value)} aria-invalid={Boolean(noteError && error)} placeholder="Жишээ: Банкны дансны дугаар болон барьцаа хөрөнгийн мэдээллийг бөглөнө үү." className="adm-field mt-1 w-full py-2 text-sm" />
        <p className="mt-1 text-right text-[11px] text-[#8FA0B8]">{trimmed.length} / {RETURN_NOTE_MAX}</p>
        {missing.length > 0 && <div className="mt-2 rounded-xl bg-white/[0.04] p-3 text-xs text-[#E6EBF3]"><p className="font-semibold">Дутуу талбар: {missing.length}</p>
          <button type="button" className="mt-1 text-[#A6E6FF] underline" onClick={() => setKeys(previous => new Set([...previous, ...missing.map(entry => entry.key)]))}>Бүгдийг тэмдэглэх</button>
          <p className="mt-1 text-[#AEB9CC]">{missing.map(entry => entry.label).join(' · ')}</p></div>}
        <fieldset className="mt-4"><legend className="text-xs font-semibold text-[#AEB9CC]">Онцлон харуулах талбар (заавал биш) · <span className="tabular-nums">{keys.size}</span> сонгосон</legend>
          <div className="mt-2 max-h-64 space-y-3 overflow-y-auto rounded-2xl border border-white/10 p-3">{groups.map(group => <div key={group.id}>
            <p className="mb-1 px-1 text-[11px] font-semibold uppercase tracking-wide text-[#8FA0B8]">{group.title}</p>
            <div className="grid gap-0.5 sm:grid-cols-2">{group.fields.map(field => {
              const isMissing = missing.some(entry => entry.key === field.key);
              return <label key={field.key} className={`flex min-h-9 cursor-pointer items-start gap-2 rounded-lg px-2 py-1.5 text-xs transition hover:bg-white/[0.06] ${keys.has(field.key) ? 'bg-[#F3CB55]/10 text-white' : 'text-[#E6EBF3]'}`}>
                <input type="checkbox" checked={keys.has(field.key)} onChange={() => toggle(field.key)} className="mt-0.5 accent-[#F3CB55]" /><span>{field.label}{isMissing && <span className="ml-1 rounded-full bg-[#F3CB55]/15 px-1.5 text-[10px] font-semibold text-[#F7DC8A]">дутуу</span>}</span></label>;
            })}</div></div>)}</div></fieldset>
        {error && <p role="alert" data-testid="return-error" className={`mt-3 flex items-start gap-2 rounded-xl p-3 text-sm ${errorCode === 'MAX_ROUNDS' ? 'border border-[#F3CB55]/40 bg-[#F3CB55]/10 text-[#F7DC8A]' : 'bg-[#FF6B86]/10 text-[#FFC9D3]'}`}><AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />{error}</p>}
        <div className="mt-5 flex flex-wrap justify-end gap-2"><button type="button" className={BTN_LIGHT} disabled={busy} onClick={onClose}>Болих</button>
          <button type="button" data-testid="return-submit" className={BTN} disabled={busy || Boolean(noteError) || errorCode === 'MAX_ROUNDS'} onClick={submit}>{busy ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <Undo2 size={15} aria-hidden="true" />}{reissue ? 'Шинэ холбоос үүсгэх' : 'Буцааж бөглүүлэх'}</button></div>
      </> : <div className="mt-4 space-y-3">
        <p role="status" className="flex items-start gap-2 rounded-xl bg-[#34D399]/10 p-3 text-sm text-[#B5F5D9]"><CheckCircle2 size={16} className="mt-0.5 shrink-0" aria-hidden="true" />{sent === 'queued' ? 'Анкетыг буцаалаа. Тайлбар болон холбоосыг харилцагчийн имэйл рүү илгээж байна.' : 'Анкетыг буцаалаа. Имэйл илгээгдээгүй (имэйл тохиргоо унтраалттай эсвэл имэйл бүртгэлгүй) — холбоосыг хуулж харилцагчид илгээнэ үү.'}</p>
        <div><p className="mb-1 text-xs font-semibold text-[#AEB9CC]">Холбоос · {dt(result.expiresAt)} хүртэл</p>
          <div className="flex items-center gap-2"><input readOnly aria-label="Буцаасан анкетын холбоос" value={result.url} onFocus={event => event.target.select()} className="adm-field min-h-11 min-w-0 flex-1 py-2 font-mono text-xs" />
            <button type="button" onClick={copy} className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-white/15 px-3 font-semibold text-white">{copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}{copied ? 'Хуулсан' : 'Хуулах'}</button></div></div>
        <p className="text-xs text-[#AEB9CC]">Холбоос зөвхөн одоо харагдана. Хаасны дараа дахин авах боломжгүй — хэрэгтэй бол шинэ холбоос үүсгэнэ.</p>
        {error && <p role="alert" className="rounded-lg bg-[#FF6B86]/10 p-2 text-sm text-[#FFC9D3]">{error}</p>}
        <div className="flex justify-end"><button type="button" className={BTN} onClick={onClose}>Хаах</button></div>
      </div>}
    </div>
  </div>;
}
