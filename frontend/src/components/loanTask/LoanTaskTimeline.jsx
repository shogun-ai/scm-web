import { AlertTriangle, CheckCircle2, ClipboardList, FileUp, FilePlus2, Inbox, Mail, MessageSquare, RefreshCw, Send, StickyNote, UserCheck, UserMinus, XCircle } from 'lucide-react';
import { TASK_OUTCOME_LABELS, TASK_STATUS_LABELS } from '@shared/loanTaskStatus';

const CHANNEL_LABELS = { web: 'Вэбээр', messenger: 'Messenger-ээр', webchat: 'Вэб чатаар' };
const DELIVERY = {
  sent: ['Илгээгдсэн', 'bg-[#34D399]/[0.14] text-[#B5F5D9]'],
  queued: ['Илгээгдэж байна', 'bg-[#4CC6FF]/[0.14] text-[#A6E6FF]'],
  failed: ['Амжилтгүй', 'bg-[#FF6B86]/[0.14] text-[#FFC9D3]'],
  skipped: ['Алгассан', 'bg-white/[0.08] text-[#C5CEDC]'],
};
const EMAIL_PARENT = { applicant_doc_request: 'docs_requested', applicant_rejection: 'status', applicant_ack: 'created', applicant_message: 'message', applicant_questionnaire: 'questionnaire_sent', applicant_questionnaire_returned: 'questionnaire_returned' };
const TEMPLATE_LABELS = { applicant_ack: 'Хүлээн авсан мэдэгдэл', applicant_doc_request: 'Нэмэлт баримтын хүсэлт', applicant_rejection: 'Татгалзсан хариу', applicant_message: 'Ажилтны мессеж', staff_assignment: 'Хариуцагчид мэдэгдэл', staff_applicant_upload: 'Ажилтанд баримт орсон мэдэгдэл', applicant_questionnaire: 'Дэлгэрэнгүй анкетын холбоос', applicant_questionnaire_returned: 'Буцаасан анкетын холбоос', staff_questionnaire_submitted: 'Ажилтанд анкет орсон мэдэгдэл' };
const TONES = {
  created: 'text-[#A6E6FF] bg-[#4CC6FF]/15', assigned: 'text-[#B5F5D9] bg-[#34D399]/15', unassigned: 'text-[#F7DC8A] bg-[#F3CB55]/15',
  status: 'text-[#DCC9FF] bg-[#B794FF]/15', reopened: 'text-[#F7DC8A] bg-[#F3CB55]/15', docs_requested: 'text-[#F7DC8A] bg-[#F3CB55]/15',
  file_added: 'text-[#B5F5D9] bg-[#34D399]/15', questionnaire_sent: 'text-[#F7DC8A] bg-[#F3CB55]/15', questionnaire_submitted: 'text-[#B5F5D9] bg-[#34D399]/15', questionnaire_returned: 'text-[#F7DC8A] bg-[#F3CB55]/15', questionnaire_edited: 'text-[#DCC9FF] bg-[#B794FF]/15', questionnaire_confirmed: 'text-[#B5F5D9] bg-[#34D399]/15', questionnaire_unlocked: 'text-[#F7DC8A] bg-[#F3CB55]/15', questionnaire_printed: 'text-[#C5CEDC] bg-white/10', message: 'text-[#A6E6FF] bg-[#4CC6FF]/15', note: 'text-[#C5CEDC] bg-white/10', email: 'text-[#C5CEDC] bg-white/10',
};
const ICONS = { ClipboardList, Inbox, UserCheck, UserMinus, RefreshCw, FilePlus2, FileUp, MessageSquare, StickyNote, Mail, XCircle, CheckCircle2, Send, AlertTriangle };

const ubTime = value => {
  try {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat('mn-MN', { timeZone: 'Asia/Ulaanbaatar', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(date);
  } catch { return ''; }
};

const actorName = entry => (entry?.actor?.system ? 'Систем' : (entry?.actor?.name || ''));
const timeOf = entry => { const value = new Date(entry?.at).getTime(); return Number.isNaN(value) ? 0 : value; };

// Pure, legacy-safe: oldest first. Applicant-facing email deliveries fold into the event that triggered them.
function buildTimeline(detail) {
  const history = Array.isArray(detail?.history) ? detail.history.filter(Boolean) : [];
  const ordered = history.map((entry, index) => ({ entry, index })).sort((a, b) => timeOf(a.entry) - timeOf(b.entry) || a.index - b.index).map(item => item.entry);
  const events = [];
  if (!ordered.some(entry => entry.type === 'created') && detail?.createdAt) events.push({ key: 'synthetic-created', type: 'created', at: detail.createdAt, actor: null, mails: [], synthetic: true });
  for (const entry of ordered) {
    if (entry.type === 'email' && entry.email) {
      const parentType = EMAIL_PARENT[entry.email.template];
      const parent = parentType && [...events].reverse().find(event => event.type === parentType && event.mails.length < 1 && (parentType !== 'status' || event.to === 'rejected'));
      if (parent) { parent.mails.push(entry.email); continue; }
      events.push({ ...entry, key: entry.id || `e${events.length}`, mails: [entry.email] });
      continue;
    }
    events.push({ ...entry, key: entry.id || `h${events.length}`, mails: entry.email ? [entry.email] : [] });
  }
  return events;
}

function describe(event, detail) {
  const by = actorName(event);
  const status = value => TASK_STATUS_LABELS[value] || value || '';
  switch (event.type) {
    case 'created': return { title: `Хүсэлт хүлээн авсан · ${CHANNEL_LABELS[detail?.channel || 'web'] || CHANNEL_LABELS.web}`, icon: 'Inbox' };
    case 'assigned': return { title: `${event.assignee?.name ? `${event.assignee.name}-д хуваарилсан` : 'Хуваарилсан'}${by ? ` · хуваарилсан: ${by}` : ''}`, icon: 'UserCheck' };
    case 'unassigned': return { title: 'Хуваарилалт цуцалсан', icon: 'UserMinus' };
    case 'status': {
      if (event.to === 'rejected') return { title: 'Татгалзсан', icon: 'XCircle' };
      if (event.to === 'resolved') return { title: `Шийдвэрлэсэн${event.outcome ? ` · ${TASK_OUTCOME_LABELS[event.outcome?.code || event.outcome] || ''}` : ''}`, icon: 'CheckCircle2' };
      return { title: `Төлөв: ${status(event.from)}${event.from ? ' → ' : ''}${status(event.to)}`, icon: 'RefreshCw' };
    }
    case 'reopened': return { title: 'Дахин нээсэн', icon: 'RefreshCw' };
    case 'docs_requested': return { title: 'Нэмэлт баримт хүссэн', icon: 'FilePlus2' };
    case 'file_added': return { title: event.actor?.name === 'Харилцагч' ? 'Харилцагч баримт оруулсан' : 'Файл нэмсэн', icon: 'FileUp' };
    case 'questionnaire_sent': return { title: 'Дэлгэрэнгүй анкет илгээсэн', icon: 'ClipboardList' };
    case 'questionnaire_submitted': return { title: 'Харилцагч анкет бөглөж илгээсэн', icon: 'ClipboardList' };
    case 'questionnaire_returned': return { title: 'Анкетыг харилцагчид буцааж бөглүүлсэн', icon: 'ClipboardList' };
    case 'questionnaire_edited': return { title: 'Ажилтан анкетыг зассан', icon: 'ClipboardList' };
    case 'questionnaire_confirmed': return { title: 'Анкет баталгаажсан', icon: 'CheckCircle2' };
    case 'questionnaire_unlocked': return { title: 'Анкетыг засварлахаар нээсэн', icon: 'RefreshCw' };
    case 'questionnaire_printed': return { title: 'Анкет хэвлэсэн', icon: 'ClipboardList' };
    case 'message': return { title: 'Харилцагчид имэйл илгээсэн', icon: 'MessageSquare' };
    case 'note': return { title: 'Тэмдэглэл', icon: 'StickyNote' };
    case 'email': return { title: TEMPLATE_LABELS[event.email?.template] || 'Имэйл', icon: 'Mail' };
    default: return { title: String(event.type || 'Үйл явдал'), icon: 'StickyNote' };
  }
}

function MailLine({ mail }) {
  const [label, tone] = DELIVERY[mail.result] || DELIVERY.skipped;
  return <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#AEB9CC]">
    <Mail size={12} aria-hidden="true" />
    <span className="break-all">{TEMPLATE_LABELS[mail.template] || mail.template}{mail.to ? ` → ${mail.to}` : ''}</span>
    <span className={`rounded-full px-2 py-0.5 font-semibold ${tone}`}>{label}</span>
    {mail.subject && <span className="basis-full break-words text-[#8FA0B8]">Гарчиг: {mail.subject}</span>}
  </p>;
}

export default function LoanTaskTimeline({ detail, isLegacy = false, legacyLabel = '' }) {
  const events = buildTimeline(detail);
  if (events.length === 0) return <p className="text-sm text-[#AEB9CC]">{isLegacy ? `Хуучин урсгалын түүх бүртгэгдээгүй — хуучин төлөв: ${legacyLabel}` : 'Түүх алга.'}</p>;
  return <ol className="relative space-y-4" aria-label="Процессын хугацааны дараалал">
    {events.map((event, index) => {
      const { title, icon } = describe(event, detail);
      const Icon = ICONS[icon] || StickyNote;
      const failed = event.mails.some(mail => mail.result === 'failed');
      const by = event.type === 'assigned' ? '' : actorName(event);
      return <li key={event.key} className="relative flex gap-3">
        <div className="flex flex-col items-center">
          <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full ring-1 ring-white/10 ${failed ? 'bg-[#FF6B86]/15 text-[#FFC9D3]' : (TONES[event.type] || TONES.note)}`}><Icon size={15} aria-hidden="true" /></span>
          {index < events.length - 1 && <span className="mt-1 w-px flex-1 bg-white/10" aria-hidden="true" />}
        </div>
        <div className="min-w-0 flex-1 pb-1 text-sm">
          <p className="font-semibold text-white">{title}</p>
          <p className="text-xs text-[#AEB9CC]">{ubTime(event.at) || '—'}{by ? ` · ${by}` : ''}</p>
          {Array.isArray(event.items) && event.items.length > 0 && <p className="mt-1 text-[#C5CEDC]">{event.type === 'file_added' ? 'Файл' : 'Хүссэн'}: {event.items.join(', ')}</p>}
          {event.note && <p className="mt-1 whitespace-pre-wrap break-words rounded-lg bg-white/[0.04] px-3 py-2 text-[#C5CEDC]">{event.note}</p>}
          {event.mails.map((mail, mailIndex) => <MailLine key={mailIndex} mail={mail} />)}
        </div>
      </li>;
    })}
  </ol>;
}
