import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle, AlertTriangle, ArrowRight, Check, CheckCircle2, ChevronDown, Clock, CloudOff, FileText, Link2Off, ListChecks, Loader2, Lock, RefreshCw, Save, Send, Sparkles, Timer,
} from 'lucide-react';
import {
  QUESTIONNAIRE_CONFIRM_LABEL, QUESTIONNAIRE_FORM_LABELS, computeTotals, getQuestionnaireForm, isFieldVisible, missingFields, questionnaireFields, validateQuestionnaire,
} from '@shared/loanQuestionnaireSchema';
import logoColored from '../../../assets/logo-colored.png';
import { resolveSiteTheme } from '../../../design/themes';
import { loadSiteFont } from '../../../design/siteFonts';
import { resolveSiteFont, siteCssVars } from '../../../design/siteSettings';
import { API_URL, errorMessage } from '../api';
import { AutoHint, FieldRow, SystemBadge, TableField } from './QuestionnaireForm';
import {
  CARD, NUMERIC, cleanPayloadMoney, formatDateTime, formatTime, hasValue, idOf, meaningfulValue, moneyIssues, overallProgress, packFields, parseNumber, retryDelay, same, sanitizeDraft,
  sectionDomId, sectionProgress, timeLeft, withDefaultRows,
} from './questionnaireFormUtils';
import { fetchPublicQuestionnaire, saveQuestionnaireDraft, submitQuestionnaire } from './questionnaireApi';

const dt = formatDateTime;
const hm = formatTime;
const EXPIRED_MESSAGE = 'Холбоосын хугацаа дууссан эсвэл шинэ холбоосоор солигдсон тул илгээх боломжгүй боллоо. Таны бөглөсөн мэдээлэл энэ дэлгэц дээр хэвээр байна — зээлийн ажилтнаас шинэ холбоос авна уу.';
// Autosave: wait for a 6 s pause in typing and leave at least 30 s between saves (well under the public save limit).
// Saves are single-flight: a save requested while one is running is queued once and sent with the latest answers.
const AUTOSAVE_PAUSE = 6000;
const AUTOSAVE_GAP = 30000;
const FOCUSABLE = 'input:not([type=hidden]):not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled])';
const REVIEW_ID = 'review';
const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const BTN = 'inline-flex min-h-12 whitespace-nowrap items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-55';
const BTN_PRIMARY = `${BTN} bg-[color:var(--cta)] text-[color:var(--on-cta,#fff)] shadow-[0_1px_0_rgb(255_255_255/0.24)_inset,0_12px_28px_-12px_rgb(var(--cta-rgb)/0.8)] hover:bg-[color:var(--accent-ink)]`;
const BTN_GHOST = `${BTN} border border-[color:var(--hairline-strong)] bg-white/70 text-[color:var(--ink)] hover:border-[color:rgb(var(--accent-rgb)/0.45)] hover:bg-white hover:text-[color:var(--accent-ink)]`;

const isShown = element => Boolean(element && element.getClientRects().length);
// Scrolls to a field/section and focuses something useful: the control itself, or the first control inside a group.
function scrollToElement(element) {
  if (!element) return;
  element.scrollIntoView({ block: element.dataset?.qSection ? 'start' : 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
  const target = element.matches?.(FOCUSABLE) ? element : (!element.dataset?.qSection && element.querySelector?.(FOCUSABLE)) || element;
  if (typeof target.focus === 'function') target.focus({ preventScroll: true });
}

// Public pages use the site's theme tokens (html[data-surface=public] + data-sc-theme + CMS font).
function useSiteSurface(apiUrl) {
  useLayoutEffect(() => {
    const root = document.documentElement;
    const previous = { surface: root.dataset.surface, theme: root.dataset.scTheme };
    const previousVars = {};
    root.dataset.surface = 'public';
    root.dataset.scTheme = resolveSiteTheme(null);
    let alive = true;
    fetch(`${apiUrl}/api/config/flat`).then(response => (response.ok ? response.json() : null)).then(cfg => {
      if (!alive || !cfg || typeof cfg !== 'object') return;
      root.dataset.scTheme = resolveSiteTheme(cfg.theme_color);
      const font = resolveSiteFont(cfg.site_font);
      Object.entries(siteCssVars({ site_font: font, logo_scale: cfg.logo_scale })).forEach(([name, value]) => {
        if (!(name in previousVars)) previousVars[name] = root.style.getPropertyValue(name);
        root.style.setProperty(name, value);
      });
      loadSiteFont(font);
    }).catch(() => {});
    return () => {
      alive = false;
      if (previous.surface === undefined) delete root.dataset.surface; else root.dataset.surface = previous.surface;
      if (previous.theme === undefined) delete root.dataset.scTheme; else root.dataset.scTheme = previous.theme;
      Object.entries(previousVars).forEach(([name, value]) => { if (value) root.style.setProperty(name, value); else root.style.removeProperty(name); });
    };
  }, [apiUrl]);
}

function Atmosphere() {
  return <div className="sc-backdrop" aria-hidden="true"><div className="sc-glow sc-glow-apricot opacity-50" /><div className="sc-glow sc-glow-mist opacity-60" /><div className="sc-backdrop-grain" /></div>;
}

function StatusDot({ state, index, percent = 0, size = 22 }) {
  const style = { width: size, height: size };
  if (state === 'done') return <span style={style} className="grid shrink-0 place-items-center rounded-full bg-[color:var(--cta)] text-white" aria-hidden="true"><Check size={12} strokeWidth={3} /></span>;
  if (state === 'error') return <span style={style} className="grid shrink-0 place-items-center rounded-full bg-red-50 text-red-600 ring-1 ring-red-500" aria-hidden="true"><AlertCircle size={13} /></span>;
  if (state === 'flagged') return <span style={style} className="grid shrink-0 place-items-center rounded-full bg-amber-50 text-amber-700 ring-1 ring-amber-500" aria-hidden="true"><AlertTriangle size={11} /></span>;
  if (state === 'system') return <span style={style} className="grid shrink-0 place-items-center rounded-full bg-[rgb(var(--ink-rgb)/0.06)] text-[color:var(--ink-3)]" aria-hidden="true"><Lock size={11} /></span>;
  if (state === 'review') return <span style={style} className="grid shrink-0 place-items-center rounded-full bg-[color:var(--ink)] text-white" aria-hidden="true"><Send size={11} /></span>;
  if (state === 'partial') {
    return <span style={{ ...style, background: `conic-gradient(var(--cta) ${Math.max(8, percent)}%, rgb(var(--ink-rgb) / 0.12) 0)` }} className="grid shrink-0 place-items-center rounded-full" aria-hidden="true">
      <span className="grid place-items-center rounded-full bg-white text-[10px] font-semibold tabular-nums text-[color:var(--ink-2)]" style={{ width: size - 5, height: size - 5 }}>{index}</span></span>;
  }
  return <span style={style} className="grid shrink-0 place-items-center rounded-full text-[11px] font-semibold tabular-nums text-[color:var(--ink-3)] ring-1 ring-inset ring-[color:var(--hairline-strong)]" aria-hidden="true">{index}</span>;
}
const STATE_TEXT = { done: 'бөглөсөн', partial: 'хэсэгчлэн бөглөсөн', empty: 'бөглөөгүй', error: 'алдаатай', flagged: 'нөхөх шаардлагатай', system: 'системээс', review: '' };

function ProgressBar({ percent, className = '' }) {
  return <div className={`h-1.5 overflow-hidden rounded-full bg-[rgb(var(--ink-rgb)/0.08)] ${className}`} role="progressbar" aria-label="Анкетын бөглөлт" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
    <div className="h-full rounded-full bg-[linear-gradient(90deg,var(--cta),var(--accent))] transition-[width] duration-500 ease-out" style={{ width: `${percent}%` }} /></div>;
}

function SaveIndicator({ state, savedAt, compact = false }) {
  const map = {
    saving: [<Loader2 key="i" size={14} className="animate-spin" aria-hidden="true" />, 'Хадгалж байна…', 'text-[color:var(--ink-3)]'],
    saved: [<CheckCircle2 key="i" size={14} aria-hidden="true" />, `Хадгалсан${savedAt ? ` · ${hm(savedAt)}` : ''}`, 'text-[color:var(--accent-ink)]'],
    dirty: [<span key="i" className="h-2 w-2 rounded-full bg-[color:rgb(var(--ink-rgb)/0.35)]" aria-hidden="true" />, 'Хадгалаагүй өөрчлөлт', 'text-[color:var(--ink-3)]'],
    blocked: [<AlertTriangle key="i" size={14} aria-hidden="true" />, compact ? 'Алдаа засна уу' : 'Алдаатай талбарыг засахад автоматаар хадгална', 'text-amber-800'],
    error: [<CloudOff key="i" size={14} aria-hidden="true" />, 'Хадгалагдсангүй', 'text-red-700'],
    retry: [<RefreshCw key="i" size={14} aria-hidden="true" />, compact ? 'Дахин оролдоно' : 'Хадгалж чадсангүй — автоматаар дахин оролдоно', 'text-red-700'],
    partial: [<AlertTriangle key="i" size={14} aria-hidden="true" />, compact ? 'Хэсэгчлэн хадгалсан' : 'Бусдыг хадгалсан — алдаатай талбарыг засна уу', 'text-amber-800'],
    idle: [<Save key="i" size={14} aria-hidden="true" />, savedAt ? `Хадгалсан · ${hm(savedAt)}` : 'Автоматаар хадгална', 'text-[color:var(--ink-3)]'],
  };
  const [icon, text, tone] = map[state] || map.idle;
  return <p role="status" aria-live="polite" className={`inline-flex min-w-0 items-center gap-1.5 text-xs font-medium ${tone}`}>{icon}<span className="truncate">{text}</span></p>;
}

function ExpiryChip({ left }) {
  if (!left) return null;
  return <p className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${left.urgent ? 'bg-amber-100 text-amber-900' : 'bg-[rgb(var(--ink-rgb)/0.05)] text-[color:var(--ink-2)]'}`}><Timer size={13} aria-hidden="true" />{left.label}</p>;
}

function TopBar({ requestNo, children }) {
  return <header className="sticky top-0 z-30 border-b border-[color:var(--hairline)] bg-[color:color-mix(in_srgb,var(--paper-hi)_80%,transparent)] backdrop-blur-xl backdrop-saturate-150">
    <div className="mx-auto flex h-16 w-full max-w-[1280px] items-center gap-3 px-4 sm:px-6 lg:px-8">
      <a href="/" className="-ml-2 shrink-0 rounded-lg" aria-label="Солонго Капитал — нүүр хуудас"><img src={logoColored} alt="" className="h-11 w-auto" width="130" height="44" /></a>
      <span className="hidden h-6 w-px bg-[color:var(--hairline-strong)] sm:block" aria-hidden="true" />
      <div className="hidden min-w-0 sm:block"><p className="truncate text-sm font-semibold leading-5">Дэлгэрэнгүй анкет</p>{requestNo && <p className="truncate text-xs tabular-nums text-[color:var(--ink-3)]">{requestNo}</p>}</div>
      <div className="ml-auto flex min-w-0 items-center gap-3">{children}</div>
    </div>
  </header>;
}

function Shell({ children, requestNo, bar }) {
  return <div className="relative min-h-screen text-[color:var(--ink)] antialiased" style={{ fontFamily: 'var(--font-ui)' }}>
    <Atmosphere />
    <div className="relative z-[1]"><TopBar requestNo={requestNo}>{bar}</TopBar>{children}</div>
  </div>;
}

function StateCard({ icon, tone = 'accent', title, text, role = 'status', focusRef, children }) {
  const Icon = icon;
  const tones = { accent: 'bg-[color:var(--accent-wash)] text-[color:var(--accent-ink)] ring-[rgb(var(--accent-rgb)/0.2)]', amber: 'bg-amber-50 text-amber-700 ring-amber-200', red: 'bg-red-50 text-red-600 ring-red-200' };
  return <main className="mx-auto flex min-h-[calc(100vh-4rem)] w-full max-w-xl items-center px-4 py-12">
    <section role={role} ref={focusRef} tabIndex={focusRef ? -1 : undefined} className={`${CARD} w-full animate-fade-in-up p-7 text-center outline-none sm:p-10`}>
      <span className={`mx-auto grid h-16 w-16 place-items-center rounded-full ring-8 ${tones[tone]}`}><Icon size={28} strokeWidth={1.75} aria-hidden="true" /></span>
      <h1 className="mt-6 text-2xl font-semibold tracking-tight sm:text-[28px]">{title}</h1>
      <p className="mx-auto mt-3 max-w-md text-[15px] leading-relaxed text-[color:var(--ink-3)]">{text}</p>
      {children}
    </section>
  </main>;
}
const RequestNo = ({ value }) => (value ? <p className="mx-auto mt-6 inline-flex flex-col rounded-2xl border border-[color:var(--hairline)] bg-[rgb(var(--ink-rgb)/0.03)] px-6 py-3 text-xs text-[color:var(--ink-3)]">Хүсэлтийн дугаар<strong className="mt-1 text-lg font-semibold tabular-nums tracking-wide text-[color:var(--ink)]">{value}</strong></p> : null);

export default function QuestionnairePage({ token, apiUrl = API_URL }) {
  useSiteSurface(apiUrl);
  const [state, setState] = useState({ status: 'loading', data: null });
  const [answers, setAnswers] = useState({});
  const [errors, setErrors] = useState({});
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState('');
  const [formError, setFormError] = useState('');
  const [savedAt, setSavedAt] = useState(null);
  const [saveState, setSaveState] = useState('idle');
  const [expired, setExpired] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [activeId, setActiveId] = useState('');
  const [reviewVisible, setReviewVisible] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const doneRef = useRef(null);
  const dirtyRef = useRef(false);
  const versionRef = useRef(0);
  const lastSaveRef = useRef(0);
  const inflightRef = useRef(null);
  const queuedRef = useRef(null); // 'auto' | 'manual' save requested while one was in flight
  const saveRef = useRef(null);
  const lastSavedRef = useRef({}); // answers as last accepted by the server (fallback for invalid fields)
  const retryAtRef = useRef(0);

  useEffect(() => {
    document.title = 'Дэлгэрэнгүй анкет | SCM';
    const metas = [['robots', 'noindex,nofollow'], ['referrer', 'no-referrer']].map(([name, content]) => { const meta = document.createElement('meta'); meta.name = name; meta.content = content; document.head.appendChild(meta); return meta; });
    return () => metas.forEach(meta => meta.remove());
  }, []);

  const [reloadTick, setReloadTick] = useState(0);
  useEffect(() => {
    let alive = true;
    fetchPublicQuestionnaire(apiUrl, token)
      .then(data => {
        if (!alive) return;
        if (data.status === 'submitted') { setState({ status: 'submitted', data }); return; }
        lastSavedRef.current = data.answers || {};
        setAnswers(withDefaultRows(data.formType, data.answers)); setSavedAt(data.draftSavedAt || null);
        setState({ status: 'ready', data });
      })
      .catch(error => { if (alive) setState({ status: [404, 410, 400].includes(error.response?.status) ? 'invalid' : error.response?.status === 503 ? 'disabled' : 'error', data: null, message: errorMessage(error, '') }); });
    return () => { alive = false; };
  }, [apiUrl, token, reloadTick]);
  useEffect(() => { if (state.status === 'done') doneRef.current?.focus(); }, [state.status]);

  const ready = state.status === 'ready';
  const data = state.data;
  const formType = data?.formType;
  const form = getQuestionnaireForm(formType);
  const initial = useMemo(() => data?.answers || {}, [data]);
  const prefilled = useMemo(() => new Set(data?.prefilledKeys || []), [data]);
  const flagged = useMemo(() => new Set(data?.returned?.keys || []), [data]);
  const fields = useMemo(() => questionnaireFields(formType), [formType]);
  const numbers = useMemo(() => {
    if (!form) return {};
    const out = {};
    for (const field of fields) if (NUMERIC.includes(field.type)) { const value = parseNumber(answers[field.key]); if (value !== undefined) out[field.key] = value; }
    return computeTotals(formType, out);
  }, [form, formType, fields, answers]);

  // The countdown ticks every 30 s. It is only a warning: the server (404) decides when the link is really closed,
  // so a wrong device clock never locks the applicant out.
  useEffect(() => {
    if (!ready) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, [ready]);
  const left = timeLeft(data?.expiresAt, now);
  const linkExpired = expired;

  const setValue = useCallback((key, value) => {
    setAnswers(previous => ({ ...previous, [key]: value }));
    setErrors(previous => { if (!Object.keys(previous).some(path => path === key || path.startsWith(`${key}.`))) return previous; return Object.fromEntries(Object.entries(previous).filter(([path]) => path !== key && !path.startsWith(`${key}.`))); });
    setNotice('');
    setFormError(previous => (previous === EXPIRED_MESSAGE ? previous : ''));
    dirtyRef.current = true;
    versionRef.current += 1;
    setSaveState(previous => (previous === 'retry' ? previous : 'dirty'));
  }, []);

  const jumpTo = useCallback(path => {
    const key = String(path);
    const sectionOf = sectionDomId(form?.sections.find(section => section.fields.some(field => field.key === key.split('.')[0]))?.id || key);
    const candidates = [document.getElementById(idOf(key)), document.getElementById(idOf(key.split('.')[0]))].filter(Boolean);
    const element = candidates.find(isShown) || document.getElementById(sectionOf);
    setNavOpen(false);
    scrollToElement(element);
  }, [form]);

  const showErrors = list => {
    setErrors(list);
    const first = Object.keys(list).find(key => key !== '_form' && key !== 'confirmed') || (list.confirmed ? 'confirmed' : '');
    if (list._form) setFormError(list._form);
    if (first) setTimeout(() => jumpTo(first), 30);
  };

  // Money values a comma would silently change ("1,5" -> 15) are flagged on the client and never sent.
  const moneyErrors = useMemo(() => moneyIssues(fields, answers), [fields, answers]);
  const shownErrors = useMemo(() => ({ ...moneyErrors, ...errors }), [moneyErrors, errors]);
  const buildPayload = useCallback(() => cleanPayloadMoney(fields, Object.fromEntries(Object.entries(answers).filter(([key]) => fields.some(field => field.key === key && field.type !== 'computed' && !field.system)))), [answers, fields]);

  // Draft save shared by autosave (silent, never disables the form) and "Түр хадгалах". Single-flight: while a save runs,
  // further requests are queued once and re-run with the latest answers. Invalid fields fall back to their last saved value.
  const persist = async mode => {
    const manual = mode === 'manual';
    if (!ready || linkExpired || busy === 'submit' || (manual && busy)) return;
    if (inflightRef.current) { queuedRef.current = manual || queuedRef.current === 'manual' ? 'manual' : 'auto'; return; }
    const validate = payload => validateQuestionnaire(formType, payload, { final: false, system: initial });
    const draft = sanitizeDraft(buildPayload(), lastSavedRef.current, validate, moneyErrors);
    if (!draft.ok) {
      setSaveState('blocked');
      if (manual) showErrors({ ...validate(buildPayload()).errors, ...moneyErrors });
      return;
    }
    const version = versionRef.current;
    if (manual) { setBusy('draft'); setFormError(''); setNotice(''); }
    setSaveState('saving');
    const request = saveQuestionnaireDraft(apiUrl, token, draft.payload);
    inflightRef.current = request;
    try {
      const result = await request;
      lastSaveRef.current = Date.now();
      lastSavedRef.current = draft.payload;
      setSavedAt(result.draftSavedAt);
      const clean = versionRef.current === version && draft.replaced.length === 0;
      if (versionRef.current === version) dirtyRef.current = draft.replaced.length > 0;
      setSaveState(clean ? 'saved' : draft.replaced.length && versionRef.current === version ? 'partial' : 'dirty');
      if (!manual && draft.replaced.length) { const pending = validate(buildPayload()).errors || {}; setErrors(previous => ({ ...previous, ...Object.fromEntries(Object.entries(pending).filter(([path]) => path !== '_form')) })); }
      if (manual) {
        if (draft.replaced.length) { showErrors({ ...validate(buildPayload()).errors, ...moneyErrors }); setNotice('Бусад мэдээлэл хадгалагдлаа. Улаанаар тэмдэглэсэн талбарыг засна уу.'); }
        else setNotice('Анкет түр хадгалагдлаа. Дараа энэ холбоосоор үргэлжлүүлж болно.');
      }
    } catch (error) {
      const code = error.response?.status;
      lastSaveRef.current = Date.now();
      if (code === 409) setState(previous => (previous.status === 'ready' ? { status: 'submitted', data: previous.data } : previous));
      else if (code === 404) { setExpired(true); setFormError(EXPIRED_MESSAGE); setSaveState('error'); }
      else if (code === 400 && error.response.data?.errors) {
        setSaveState('blocked');
        if (manual) { showErrors(error.response.data.errors); setFormError('Мэдээллээ шалгана уу.'); }
      } else {
        // Rate limit or network: retry automatically while there are unsaved changes.
        retryAtRef.current = Date.now() + retryDelay(code === 429 ? error.response?.headers?.['retry-after'] : undefined);
        setSaveState('retry');
        if (manual) setFormError(`${errorMessage(error, 'Хадгалж чадсангүй.')} ${formatTime(retryAtRef.current)}-д автоматаар дахин оролдоно.`);
      }
    } finally {
      inflightRef.current = null;
      if (manual) setBusy('');
      const next = queuedRef.current;
      queuedRef.current = null;
      if (next) setTimeout(() => saveRef.current?.(next), 0);
    }
  };
  useEffect(() => { saveRef.current = persist; });
  useEffect(() => {
    if (!ready || linkExpired || busy === 'submit') return undefined;
    let wait;
    if (saveState === 'dirty') wait = Math.max(AUTOSAVE_PAUSE, lastSaveRef.current + AUTOSAVE_GAP - Date.now());
    else if (saveState === 'retry') wait = Math.max(1000, retryAtRef.current - Date.now());
    else return undefined;
    const timer = setTimeout(() => { if (dirtyRef.current) saveRef.current?.('auto'); }, wait);
    return () => clearTimeout(timer);
  }, [answers, ready, linkExpired, saveState, busy]);
  useEffect(() => {
    if (!ready) return undefined;
    const onLeave = event => { if (!dirtyRef.current) return; event.preventDefault(); event.returnValue = ''; };
    const onHide = () => { if (document.visibilityState === 'hidden' && dirtyRef.current) saveRef.current?.('auto'); };
    window.addEventListener('beforeunload', onLeave);
    document.addEventListener('visibilitychange', onHide);
    return () => { window.removeEventListener('beforeunload', onLeave); document.removeEventListener('visibilitychange', onHide); };
  }, [ready]);

  const submit = async event => {
    event.preventDefault();
    if (busy || linkExpired) return;
    setFormError(''); setNotice('');
    const payload = buildPayload();
    const result = validateQuestionnaire(formType, payload, { final: true, confirmed, system: initial });
    const problems = { ...(result.ok ? {} : result.errors), ...moneyErrors };
    if (Object.keys(problems).length) { showErrors(problems); setFormError(problems.confirmed && Object.keys(problems).length === 1 ? 'Илгээхийн өмнө мэдээллээ үнэн зөв болохыг баталгаажуулна уу.' : 'Мэдээллээ шалгана уу: улаанаар тэмдэглэсэн талбарыг засна уу.'); return; }
    setBusy('submit');
    queuedRef.current = null;
    try {
      if (inflightRef.current) await inflightRef.current.catch(() => {});
      const response = await submitQuestionnaire(apiUrl, token, payload, true);
      dirtyRef.current = false;
      setState(previous => ({ status: 'done', data: { ...previous.data, submittedAt: response.submittedAt } }));
    } catch (error) {
      const code = error.response?.status;
      if (code === 400 && error.response.data?.errors) { showErrors(error.response.data.errors); setFormError('Мэдээллээ шалгана уу.'); }
      else if (code === 409) setState(previous => ({ status: 'submitted', data: previous.data }));
      else if (code === 404) { setExpired(true); setFormError(EXPIRED_MESSAGE); }
      else setFormError(errorMessage(error, 'Илгээж чадсангүй. Оруулсан мэдээлэл энэ дэлгэцэд хадгалагдсан тул дахин оролдоно уу.'));
    } finally { setBusy(''); }
  };

  // ---- Sections, progress and the review summary ----
  const sections = useMemo(() => (form ? form.sections.filter(section => isFieldVisible(section, answers) && (!section.system || section.fields.some(field => prefilled.has(field.key) || hasValue(answers[field.key])))) : []), [form, answers, prefilled]);
  const progress = useMemo(() => overallProgress(sections, answers), [sections, answers]);
  // A highlighted field counts as handled once its normalized value differs from what was returned; hidden fields never count.
  const unresolvedFlag = useCallback(key => {
    if (!flagged.has(key)) return false;
    const field = fields.find(item => item.key === key);
    if (!field || !isFieldVisible(field, answers)) return false;
    return same(meaningfulValue(answers[key]), meaningfulValue(initial[key]));
  }, [flagged, fields, answers, initial]);
  const navItems = useMemo(() => sections.map((section, index) => {
    const stats = sectionProgress(section, answers, shownErrors);
    const isFlagged = section.fields.some(field => unresolvedFlag(field.key));
    const visual = section.system ? 'system' : stats.state === 'error' ? 'error' : isFlagged ? 'flagged' : stats.state;
    return { id: section.id, title: section.title, index: index + 1, stats, visual, percent: stats.total ? Math.round((stats.filled / stats.total) * 100) : 0 };
  }), [sections, answers, shownErrors, unresolvedFlag]);
  const review = useMemo(() => {
    if (!form) return { issues: [], recommended: [] };
    const result = validateQuestionnaire(formType, buildPayload(), { final: true, confirmed: true, system: initial });
    const issues = Object.entries(result.errors).filter(([path]) => path !== '_form' && path !== 'confirmed').map(([path, message]) => {
      const [key, row, column] = path.split('.');
      const field = fields.find(item => item.key === key);
      const columnLabel = column ? field?.columns?.find(item => item.key === column)?.label : '';
      return { path, message, label: [field?.label || key, row !== undefined && column ? `${Number(row) + 1}-р мөр` : '', columnLabel].filter(Boolean).join(' · ') };
    });
    const recommended = missingFields(formType, result.value).filter(item => !item.required && !result.errors[item.key]);
    return { issues, recommended };
  }, [form, formType, fields, buildPayload, initial]);

  // Scroll spy for the section navigation + whether the review step is on screen.
  const sectionKey = sections.map(section => section.id).join(',');
  useEffect(() => {
    if (!ready || typeof IntersectionObserver === 'undefined') return undefined;
    const elements = [...document.querySelectorAll('[data-q-section]')];
    const spy = new IntersectionObserver(entries => {
      const hit = entries.filter(entry => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (hit) setActiveId(hit.target.dataset.qSection);
    }, { rootMargin: '-30% 0px -60% 0px' });
    elements.forEach(element => spy.observe(element));
    const reviewElement = document.getElementById(sectionDomId(REVIEW_ID));
    const reviewSpy = new IntersectionObserver(([entry]) => setReviewVisible(entry.isIntersecting), { threshold: 0.12 });
    if (reviewElement) reviewSpy.observe(reviewElement);
    return () => { spy.disconnect(); reviewSpy.disconnect(); };
  }, [ready, sectionKey]);

  const goSection = id => { setNavOpen(false); scrollToElement(document.getElementById(sectionDomId(id))); };

  // ---- Non-form states ----
  const homeLink = <a href="/" className={`${BTN_GHOST} mt-7`}>scm.mn руу буцах</a>;
  if (state.status === 'loading') {
    return <Shell><main className="mx-auto w-full max-w-[1280px] px-4 py-10 sm:px-6 lg:px-8" aria-busy="true">
      <p role="status" className="flex items-center gap-2.5 text-sm text-[color:var(--ink-3)]"><Loader2 className="animate-spin" size={18} aria-hidden="true" />Анкетыг ачаалж байна…</p>
      <div className="mt-8 space-y-6" aria-hidden="true">{[0, 1].map(item => <div key={item} className={`${CARD} h-56 animate-pulse bg-white/60`} />)}</div>
    </main></Shell>;
  }
  if (state.status === 'invalid') return <Shell><StateCard icon={Link2Off} tone="amber" role="alert" title="Холбоос хүчингүй эсвэл хугацаа дууссан" text="Энэ холбоосоор анкет бөглөх боломжгүй байна. Холбоос 3 хоног хүчинтэй бөгөөд шинэ холбоос илгээгдсэн бол хуучин нь хаагддаг. Зээлийн ажилтнаасаа шинэ холбоос авна уу.">{homeLink}</StateCard></Shell>;
  if (state.status === 'disabled') return <Shell><StateCard icon={AlertTriangle} tone="amber" role="alert" title="Үйлчилгээ түр хаалттай" text="Түр хүлээгээд дахин оролдоно уу."><button type="button" onClick={() => { setState({ status: 'loading', data: null }); setReloadTick(value => value + 1); }} className={`${BTN_GHOST} mt-7`}><RefreshCw size={16} aria-hidden="true" />Дахин оролдох</button></StateCard></Shell>;
  if (state.status === 'error') return <Shell><StateCard icon={CloudOff} tone="red" role="alert" title="Ачаалж чадсангүй" text={state.message || 'Интернэт холболтоо шалгаад дахин оролдоно уу.'}><button type="button" onClick={() => { setState({ status: 'loading', data: null }); setReloadTick(value => value + 1); }} className={`${BTN_GHOST} mt-7`}><RefreshCw size={16} aria-hidden="true" />Дахин оролдох</button></StateCard></Shell>;
  if (state.status === 'submitted') return <Shell requestNo={data?.requestNo}><StateCard icon={CheckCircle2} title="Анкет илгээгдсэн байна" text={`Энэ анкет ${data?.submittedAt ? `${dt(data.submittedAt)}-д ` : ''}аль хэдийн илгээгдсэн тул дахин засах боломжгүй. Нэмэлт мэдээлэл шаардлагатай бол ажилтан тантай холбогдоно.`}><RequestNo value={data?.requestNo} /><div>{homeLink}</div></StateCard></Shell>;
  if (state.status === 'done') {
    return <Shell requestNo={data?.requestNo}><StateCard icon={CheckCircle2} focusRef={doneRef} title="Анкет амжилттай илгээгдлээ" text="Баярлалаа. Таны мэдээлэл зээлийн ажилтанд хүрлээ. Энэ холбоос дахин ашиглагдахгүй.">
      <RequestNo value={data?.requestNo} />
      <ol className="mx-auto mt-7 max-w-sm space-y-3 text-left text-sm">
        {[['Ажилтан анкетыг хянана', 'Таны илгээсэн мэдээллийг баримттай тулгаж шалгана.'], ['Шаардлагатай бол холбогдоно', 'Тодруулах зүйл байвал утас эсвэл имэйлээр холбогдоно.']].map(([title, text], index) => <li key={title} className="flex gap-3">
          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[color:var(--accent-wash)] text-xs font-semibold text-[color:var(--accent-ink)]">{index + 1}</span>
          <span><span className="block font-medium">{title}</span><span className="text-[color:var(--ink-3)]">{text}</span></span></li>)}
      </ol>
      <div>{homeLink}</div>
    </StateCard></Shell>;
  }

  // ---- Form ----
  const disabled = Boolean(busy);
  const locked = disabled || linkExpired;
  const returned = data.returned || null;
  const prefilledCount = prefilled.size;
  const active = navItems.find(item => item.id === activeId) || (reviewVisible ? null : navItems[0]);
  const reviewIndex = navItems.length + 1;
  const flaggedList = returned ? returned.keys.filter(key => { const field = fields.find(item => item.key === key); return !field || isFieldVisible(field, answers); }).map(key => ({ key, label: fields.find(field => field.key === key)?.label || key, done: !unresolvedFlag(key) })) : [];
  const message = linkExpired && !formError ? EXPIRED_MESSAGE : formError;

  const navList = <ol className="space-y-0.5">
    {navItems.map(item => {
      const current = item.id === activeId && !reviewVisible;
      return <li key={item.id}><a href={`#${sectionDomId(item.id)}`} onClick={event => { event.preventDefault(); goSection(item.id); }} aria-current={current ? 'location' : undefined}
        className={`group relative flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-[13.5px] leading-snug transition ${current ? 'bg-white text-[color:var(--ink)] shadow-[0_1px_2px_rgb(var(--ink-rgb)/0.06),0_0_0_1px_var(--hairline)]' : 'text-[color:var(--ink-2)] hover:bg-white/60 hover:text-[color:var(--ink)]'}`}>
        <StatusDot state={item.visual} index={item.index} percent={item.percent} />
        <span className="min-w-0 flex-1"><span className={current ? 'font-semibold' : 'font-medium'}>{item.title}</span><span className="sr-only"> — {STATE_TEXT[item.visual]}</span></span>
        {!item.stats.total ? null : <span className="shrink-0 text-[11px] tabular-nums text-[color:var(--ink-3)]">{item.stats.filled}/{item.stats.total}</span>}
      </a></li>;
    })}
    <li><a href={`#${sectionDomId(REVIEW_ID)}`} onClick={event => { event.preventDefault(); goSection(REVIEW_ID); }} aria-current={reviewVisible ? 'location' : undefined}
      className={`mt-1 flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-[13.5px] transition ${reviewVisible ? 'bg-white font-semibold shadow-[0_1px_2px_rgb(var(--ink-rgb)/0.06),0_0_0_1px_var(--hairline)]' : 'font-medium text-[color:var(--ink-2)] hover:bg-white/60'}`}>
      <StatusDot state="review" index={reviewIndex} /><span className="flex-1">Хянаж, илгээх</span>{review.issues.length > 0 && <span className="rounded-full bg-red-50 px-1.5 text-[11px] font-semibold tabular-nums text-red-700">{review.issues.length}</span>}</a></li>
  </ol>;

  return <Shell requestNo={data.requestNo} bar={<><span className="hidden md:inline-flex"><SaveIndicator state={saveState} savedAt={savedAt} /></span><ExpiryChip left={left} /></>}>
    {/* Compact progress + section picker below xl */}
    <div className="sticky top-16 z-20 border-b border-[color:var(--hairline)] bg-[color:color-mix(in_srgb,var(--paper-hi)_88%,transparent)] backdrop-blur-xl xl:hidden">
      <div className="mx-auto w-full max-w-[1280px] px-4 sm:px-6 lg:px-8">
        <button type="button" onClick={() => setNavOpen(value => !value)} aria-expanded={navOpen} aria-controls="q-mobile-nav" className="flex min-h-12 w-full items-center gap-3 text-left">
          <ListChecks size={18} className="shrink-0 text-[color:var(--accent-ink)]" aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate text-sm"><span className="text-[color:var(--ink-3)]">{reviewVisible ? `${reviewIndex}/${reviewIndex}` : `${active?.index || 1}/${reviewIndex}`} · </span><span className="font-semibold">{reviewVisible ? 'Хянаж, илгээх' : active?.title}</span></span>
          <span className="shrink-0 text-xs font-semibold tabular-nums text-[color:var(--ink-2)]">{progress.percent}%</span>
          <ChevronDown size={18} className={`shrink-0 text-[color:var(--ink-3)] transition-transform ${navOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
        <ProgressBar percent={progress.percent} className="-mt-0.5 mb-2 h-1" />
        {navOpen && <nav id="q-mobile-nav" aria-label="Анкетын хэсгүүд" className="max-h-[60vh] overflow-y-auto pb-3">{navList}</nav>}
      </div>
    </div>

    <form onSubmit={submit} noValidate onKeyDown={event => { if (event.key === 'Enter' && (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement)) event.preventDefault(); }}>
      <div className="mx-auto w-full max-w-[1280px] px-4 pb-44 pt-7 sm:px-6 lg:px-8 lg:pt-10 xl:grid xl:grid-cols-[248px_minmax(0,1fr)] xl:gap-12">
        <aside className="hidden xl:block" aria-label="Анкетын явц">
          <div className="sticky top-24 space-y-4">
            <div className="rounded-[20px] border border-[color:var(--hairline)] bg-white/70 p-5 backdrop-blur">
              <p className="text-xs font-medium text-[color:var(--ink-3)]">Бөглөлт</p>
              <p className="mt-1 text-[32px] font-semibold leading-none tracking-tight tabular-nums">{progress.percent}<span className="ml-0.5 text-lg text-[color:var(--ink-3)]">%</span></p>
              <ProgressBar percent={progress.percent} className="mt-4" />
              <p className="mt-2.5 text-xs text-[color:var(--ink-3)]">{progress.filled} / {progress.total} талбар · <span className="text-red-600">*</span> заавал</p>
            </div>
            <nav aria-label="Анкетын хэсгүүд">{navList}</nav>
          </div>
        </aside>

        <div className="min-w-0">
          {/* Welcome */}
          <header className="animate-fade-in-up">
            <p className="sc-kicker">Хүсэлт <span className="tabular-nums">{data.requestNo}</span></p>
            <h1 className="sc-ink-gradient mt-4 pb-1 text-[30px] font-semibold leading-[1.1] tracking-[-0.03em] sm:text-[40px]">{form.title}</h1>
            <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-[color:var(--ink-3)]">Зээлийн судалгаанд шаардлагатай мэдээллийг хэсэг тус бүрээр бөглөнө үү. Бөглөсөн мэдээлэл автоматаар түр хадгалагдах тул дараа энэ холбоосоор үргэлжлүүлж болно.</p>
            {returned && <section role="alert" aria-labelledby="q-returned-title" className="mt-6 rounded-[20px] border border-amber-300 bg-amber-50/95 p-5 text-amber-950 shadow-[0_18px_40px_-30px_rgb(180_83_9/0.5)] sm:p-6">
              <h2 id="q-returned-title" className="flex items-center gap-2 text-base font-semibold"><AlertTriangle size={18} aria-hidden="true" />Ажилтан анкетыг нөхөж бөглөхийг хүссэн<span className="whitespace-nowrap rounded-full bg-amber-200/70 px-2 py-0.5 text-xs font-semibold">{data.round}-р илгээлт</span></h2>
              {returned.note && <blockquote className="mt-3 whitespace-pre-line border-l-2 border-amber-400 pl-3 text-sm leading-relaxed">{returned.note}</blockquote>}
              {flaggedList.length > 0 && <div className="mt-4"><p className="text-xs font-medium text-amber-900">Нөхөх талбарууд — дарж шууд очно:</p>
                <ul className="mt-2 flex flex-wrap gap-2">{flaggedList.map(item => <li key={item.key}><button type="button" onClick={() => jumpTo(item.key)} className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition ${item.done ? 'border-amber-200 bg-white/60 text-amber-800 line-through decoration-amber-400' : 'border-amber-400 bg-white text-amber-950 hover:bg-amber-100'}`}>{item.done ? <Check size={12} aria-hidden="true" /> : <ArrowRight size={12} aria-hidden="true" />}{item.label}{item.done && <span className="sr-only"> (өөрчилсөн)</span>}</button></li>)}</ul></div>}
              <p className="mt-4 text-xs text-amber-900/90">Таны өмнө илгээсэн хариулт хадгалагдсан. Зөвхөн дутууг нөхөөд дахин илгээнэ үү.</p>
            </section>}
            <dl className="mt-6 grid overflow-hidden rounded-2xl border border-[color:var(--hairline)] bg-white/75 sm:grid-cols-3 sm:divide-x sm:divide-[color:var(--hairline)] max-sm:divide-y max-sm:divide-[color:var(--hairline)]">
              <div className="flex items-start gap-3 p-4"><FileText size={18} className="mt-0.5 shrink-0 text-[color:var(--accent-ink)]" aria-hidden="true" /><div className="min-w-0"><dt className="text-xs text-[color:var(--ink-3)]">{data.productName ? 'Бүтээгдэхүүн' : 'Анкетын төрөл'}</dt><dd className="mt-0.5 truncate text-sm font-semibold">{data.productName || QUESTIONNAIRE_FORM_LABELS[formType]}</dd></div></div>
              <div className="flex items-start gap-3 p-4"><Clock size={18} className="mt-0.5 shrink-0 text-[color:var(--accent-ink)]" aria-hidden="true" /><div><dt className="text-xs text-[color:var(--ink-3)]">Бөглөх хугацаа</dt><dd className="mt-0.5 text-sm font-semibold">Ойролцоогоор 15–20 минут</dd></div></div>
              <div className="flex items-start gap-3 p-4"><Timer size={18} className={`mt-0.5 shrink-0 ${left?.urgent ? 'text-amber-700' : 'text-[color:var(--accent-ink)]'}`} aria-hidden="true" /><div><dt className="text-xs text-[color:var(--ink-3)]">Холбоос хүчинтэй</dt><dd className="mt-0.5 text-sm font-semibold">{data.expiresAt ? `${dt(data.expiresAt)} хүртэл` : '—'}</dd>{left && <dd className={`text-xs ${left.urgent ? 'font-medium text-amber-800' : 'text-[color:var(--ink-3)]'}`}>{left.label}</dd>}</div></div>
            </dl>
            {prefilledCount > 0 && <p className="mt-4 flex items-start gap-2.5 rounded-2xl border border-[rgb(var(--accent-rgb)/0.18)] bg-[color:var(--accent-wash)] px-4 py-3 text-sm leading-relaxed text-[color:var(--ink-2)]"><Sparkles size={16} className="mt-0.5 shrink-0 text-[color:var(--accent-ink)]" aria-hidden="true" /><span>Таны өмнө өгсөн мэдээлэл, баримтаас <strong className="text-[color:var(--ink)]">{prefilledCount}</strong> хэсгийг бөглөсөн. <AutoHint /> тэмдэгтэй талбаруудыг шалгаад, буруу бол засна уу.</span></p>}
          </header>


          <fieldset disabled={disabled} className="mt-8 min-w-0 border-0 p-0">
            <legend className="sr-only">{form.title}</legend>
            <div className="space-y-6 lg:space-y-8">
            {sections.map((section, index) => {
              const nav = navItems[index];
              const single = section.fields.length === 1 && section.fields[0].type === 'table';
              const spans = packFields(section.fields, answers);
              return <section key={section.id} id={sectionDomId(section.id)} data-q-section={section.id} tabIndex={-1} aria-labelledby={`${sectionDomId(section.id)}-title`} className={`${CARD} scroll-mt-36 p-5 outline-none sm:p-7 lg:p-8 xl:scroll-mt-24`}>
                <div className="mb-6 flex items-start gap-3.5 border-b border-[color:var(--hairline)] pb-5">
                  <StatusDot state={nav.visual} index={nav.index} percent={nav.percent} size={28} />
                  <div className="min-w-0 flex-1">
                    <h2 id={`${sectionDomId(section.id)}-title`} className="text-lg font-semibold tracking-tight sm:text-[19px]">{section.title}</h2>
                    {section.note && <p className="mt-1 text-sm leading-relaxed text-[color:var(--ink-3)]">{section.note}</p>}
                  </div>
                  {section.system ? <SystemBadge /> : nav.stats.total > 0 && <span className={`hidden shrink-0 rounded-full px-2.5 py-1 text-xs font-medium tabular-nums sm:inline-flex ${nav.visual === 'done' ? 'bg-[color:var(--accent-wash)] text-[color:var(--accent-ink)]' : 'bg-[rgb(var(--ink-rgb)/0.05)] text-[color:var(--ink-3)]'}`}>{nav.stats.filled} / {nav.stats.total}</span>}
                </div>
                <div className="grid grid-cols-12 gap-x-5 gap-y-6">
                  {section.fields.map(field => (field.type === 'table'
                    ? <div key={field.key} className="col-span-12"><TableField flagged={unresolvedFlag(field.key)} field={field} rows={answers[field.key]} initialRows={initial[field.key]} auto={prefilled.has(field.key) && same(answers[field.key], initial[field.key])} onChange={rows => setValue(field.key, rows)} errors={shownErrors} disabled={disabled} showTitle={!single} /></div>
                    : <FieldRow key={field.key} flagged={unresolvedFlag(field.key)} values={answers} field={field} path={field.key} value={answers[field.key]} computedValue={numbers[field.key]} onChange={value => setValue(field.key, value)} className={spans[field.key]} error={shownErrors[field.key]} auto={prefilled.has(field.key) && (field.system || same(answers[field.key], initial[field.key]))} disabled={disabled} />))}
                </div>
              </section>;
            })}

            {/* Review + submit */}
            <section id={sectionDomId(REVIEW_ID)} data-q-section={REVIEW_ID} tabIndex={-1} aria-labelledby="q-review-title" className={`${CARD} scroll-mt-36 p-5 outline-none sm:p-7 lg:p-8 xl:scroll-mt-24`}>
              <div className="mb-6 flex items-start gap-3.5 border-b border-[color:var(--hairline)] pb-5">
                <StatusDot state="review" index={reviewIndex} size={28} />
                <div><h2 id="q-review-title" className="text-lg font-semibold tracking-tight sm:text-[19px]">Хянаж, илгээх</h2>
                  <p className="mt-1 text-sm leading-relaxed text-[color:var(--ink-3)]">Илгээхийн өмнө мэдээллээ шалгана уу. Анкетыг зөвхөн нэг удаа илгээх бөгөөд дараа нь засах боломжгүй.</p></div>
              </div>
              <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-8">
                <div className="min-w-0 space-y-5">
                  {review.issues.length > 0
                    ? <div className="rounded-2xl border border-red-200 bg-red-50/80 p-4"><p className="flex items-center gap-2 text-sm font-semibold text-red-800"><AlertCircle size={16} aria-hidden="true" />Илгээхийн өмнө {review.issues.length} талбарыг засна уу</p>
                      <ul className="mt-3 flex flex-wrap gap-2">{review.issues.map(issue => <li key={issue.path}><button type="button" onClick={() => jumpTo(issue.path)} title={issue.message} className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-red-300 bg-white px-3 text-left text-xs font-medium text-red-800 transition hover:bg-red-100"><ArrowRight size={12} aria-hidden="true" />{issue.label}<span className="sr-only">: {issue.message}</span></button></li>)}</ul></div>
                    : <p className="flex items-center gap-2 rounded-2xl border border-[rgb(var(--accent-rgb)/0.2)] bg-[color:var(--accent-wash)] p-4 text-sm font-medium text-[color:var(--accent-ink)]"><CheckCircle2 size={16} aria-hidden="true" />Заавал бөглөх бүх талбар бөглөгдсөн байна.</p>}
                  {review.recommended.length > 0 && <div><p className="text-xs font-medium text-[color:var(--ink-3)]">Бөглөхийг зөвлөж буй (заавал биш)</p>
                    <ul className="mt-2 flex flex-wrap gap-2">{review.recommended.map(item => <li key={item.key}><button type="button" onClick={() => jumpTo(item.key)} className="inline-flex min-h-9 items-center rounded-full border border-[color:var(--hairline-strong)] bg-white/80 px-3 text-xs font-medium text-[color:var(--ink-2)] transition hover:border-[color:rgb(var(--accent-rgb)/0.5)] hover:text-[color:var(--accent-ink)]">{item.label}</button></li>)}</ul></div>}
                  <div className="overflow-hidden rounded-2xl border border-[color:var(--hairline)]">
                    <ul className="divide-y divide-[color:var(--hairline)]">{navItems.map(item => <li key={item.id}><button type="button" onClick={() => goSection(item.id)} className="flex min-h-12 w-full items-center gap-3 px-4 py-2.5 text-left text-sm transition hover:bg-[rgb(var(--ink-rgb)/0.03)]">
                      <StatusDot state={item.visual} index={item.index} percent={item.percent} size={20} /><span className="min-w-0 flex-1 truncate font-medium">{item.title}</span>
                      <span className="shrink-0 text-xs tabular-nums text-[color:var(--ink-3)]">{item.visual === 'system' ? 'Системээс' : `${item.stats.filled} / ${item.stats.total}`}</span><span className="sr-only"> — {STATE_TEXT[item.visual]}, засах</span></button></li>)}</ul>
                  </div>
                </div>
                <div className="lg:sticky lg:top-28 lg:self-start">
                  <div className="rounded-2xl border border-[color:var(--hairline)] bg-[rgb(var(--ink-rgb)/0.02)] p-5">
                    <label htmlFor="q-confirmed" className={`flex cursor-pointer items-start gap-3 rounded-xl border bg-white p-4 text-sm font-medium leading-relaxed transition ${errors.confirmed ? 'border-red-500' : confirmed ? 'border-[color:rgb(var(--accent-rgb)/0.6)] shadow-[0_0_0_3px_rgb(var(--accent-rgb)/0.12)]' : 'border-[color:var(--hairline-strong)]'}`}>
                      <input id="q-confirmed" type="checkbox" checked={confirmed} aria-invalid={Boolean(errors.confirmed) || undefined} aria-describedby={errors.confirmed ? 'q-confirmed-err' : undefined} onChange={event => { setConfirmed(event.target.checked); setErrors(previous => { const { confirmed: _removed, ...rest } = previous; return rest; }); }} className="mt-0.5 h-5 w-5 shrink-0 accent-[color:var(--cta)]" />
                      <span>{QUESTIONNAIRE_CONFIRM_LABEL} <span className="text-red-600" aria-hidden="true">*</span></span>
                    </label>
                    {errors.confirmed && <p id="q-confirmed-err" role="alert" className="mt-2 flex items-center gap-1.5 text-[13px] text-red-700"><AlertCircle size={14} aria-hidden="true" />{errors.confirmed}</p>}
                    <button type="submit" disabled={locked} className={`${BTN_PRIMARY} mt-4 w-full`}>{busy === 'submit' ? <Loader2 size={17} className="animate-spin" aria-hidden="true" /> : <Send size={16} aria-hidden="true" />}Анкет илгээх</button>
                    <p className="mt-3 text-center text-xs leading-relaxed text-[color:var(--ink-3)]">Илгээсний дараа энэ холбоос хаагдана.</p>
                  </div>
                </div>
              </div>
            </section>
            </div>
          </fieldset>
        </div>
      </div>

      {/* Action bar */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30">
        <div className="mx-auto w-full max-w-[1280px] sm:px-6 lg:px-8 xl:grid xl:grid-cols-[248px_minmax(0,1fr)] xl:gap-12">
          <div className="pointer-events-auto xl:col-start-2 sm:pb-4">
            {message || notice ? <p role={message ? 'alert' : 'status'} className={`mx-3 mb-2 flex items-start gap-2 rounded-2xl px-4 py-3 text-sm shadow-lg sm:mx-0 ${message ? 'border border-red-200 bg-red-50 text-red-800' : 'border border-[rgb(var(--accent-rgb)/0.2)] bg-[color:var(--accent-wash)] text-[color:var(--accent-ink)]'}`}>{message ? <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" /> : <CheckCircle2 size={16} className="mt-0.5 shrink-0" aria-hidden="true" />}{message || notice}</p> : null}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-[color:var(--hairline)] bg-[color:color-mix(in_srgb,var(--paper-hi)_90%,transparent)] px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-12px_30px_-20px_rgb(var(--shadow-rgb)/0.35)] backdrop-blur-xl sm:rounded-full sm:border sm:py-2.5 sm:pl-5 sm:pr-2.5">
              <div className="flex w-full min-w-0 sm:w-auto sm:flex-1"><SaveIndicator state={saveState} savedAt={savedAt} /></div>
              <button type="button" onClick={() => persist('manual')} disabled={locked} className={`${BTN_GHOST} min-h-11 flex-1 px-4 sm:flex-none`}>{busy === 'draft' ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Save size={16} aria-hidden="true" />}<span className="sm:hidden">Хадгалах</span><span className="hidden sm:inline">Түр хадгалах</span></button>
              {reviewVisible
                ? <button type="submit" disabled={locked} className={`${BTN_PRIMARY} min-h-11 flex-[1.4] sm:flex-none`}>{busy === 'submit' ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Send size={16} aria-hidden="true" />}Анкет илгээх</button>
                : <button type="button" onClick={() => goSection(REVIEW_ID)} className={`${BTN_PRIMARY} min-h-11 flex-[1.4] sm:flex-none`}>Хянаж илгээх<ArrowRight size={16} aria-hidden="true" /></button>}
            </div>
          </div>
        </div>
      </div>
    </form>
  </Shell>;
}
