import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, ExternalLink, Eye, Facebook, GraduationCap, Newspaper, RotateCcw, Save, Trash2, Undo2, XCircle } from 'lucide-react';
import Button from '../ui/Button';
import DataTable from '../ui/DataTable';
import { EmptyState, Notice, Pill } from '../ui/Feedback';
import { Field, Input, Select, Textarea } from '../ui/Form';
import { ConfirmDialog } from '../ui/Modal';
import SideDrawer from '../ui/SideDrawer';
import { DetailList, DrawerAction, DrawerSection } from '../ui/Drawer';
import { CATEGORIES, FB_LABELS, NOTE_LABELS, STATUS_LABELS, actOnItem, deleteItem, errorMessage, fetchItems, resolveFacebook, retryFacebook, saveItem } from './newsApi';

const fmt = value => {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toLocaleString('mn-MN', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
};
const PAGE_SIZE = 30;
const STATUS_HUE = { pending: 'gold', published: 'green', rejected: 'rose' };
const FB_HUE = { none: 'neutral', posting: 'cyan', posted: 'green', failed: 'rose', skipped: 'neutral', unknown: 'gold' };
const STALE_POSTING_MS = 10 * 60 * 1000; // same threshold as the server: a "posting" older than this needs a manual check
const fbNeedsCheck = fb => fb?.status === 'unknown' || (fb?.status === 'posting' && Date.now() - new Date(fb.at || 0).getTime() > STALE_POSTING_MS);
const paragraphs = value => String(value || '').split(/\n+/).map(part => part.trim()).filter(Boolean);

function FacebookPill({ item }) {
  if (item.status !== 'published') return <span className="text-[var(--adm-ink-3)]">—</span>;
  const status = item.fb?.status || 'none';
  return <Pill hue={FB_HUE[status] || 'neutral'}>{FB_LABELS[status] || status}</Pill>;
}

// Text-only preview of how the item looks on scm.mn (never renders HTML).
function Preview({ item }) {
  const education = item.type === 'education';
  return <div className="space-y-3 text-sm text-[#F4F7FB]">
    {item.imageUrl && <figure className="overflow-hidden rounded-xl border border-white/10">
      <img src={item.imageUrl} alt="" referrerPolicy="no-referrer" className="aspect-[16/8] w-full object-cover" />
      {item.imageCredit && <figcaption className="px-3 py-1.5 text-xs text-[#AEB9CC]">Зураг: {item.imageCredit}</figcaption>}
    </figure>}
    <p className="text-xs font-semibold uppercase tracking-wide text-[#AEB9CC]">{education ? 'Санхүүгийн боловсрол' : item.category || 'Мэдээ'}</p>
    <h4 className="text-lg font-bold leading-snug text-white">{item.title}</h4>
    <p className="leading-relaxed text-[#E3E8F1]">{item.summary}</p>
    {education && paragraphs(item.body).map((line, index) => <p key={index} className="leading-relaxed text-[#C5CEDC]">{line}</p>)}
    {!education && item.sourceName && <p className="text-xs text-[#AEB9CC]">Эх сурвалж: <b className="text-[#F4F7FB]">{item.sourceName}</b>
      {item.sourceUrl && <> — <a href={item.sourceUrl} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 text-[#8FF0C8] underline">эх нийтлэлийг унших <ExternalLink size={12} aria-hidden="true" /></a></>}</p>}
  </div>;
}

function ItemDrawer({ apiUrl, item, caps, onClose, onChanged }) {
  const [draft, setDraft] = useState({ title: item.title || '', summary: item.summary || '', body: item.body || '', category: item.category || 'Бусад', imageUrl: item.imageUrl || '', imageCredit: item.imageCredit || '' });
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const education = item.type === 'education';
  const dirty = ['title', 'summary', 'body', 'category', 'imageUrl', 'imageCredit'].some(key => (draft[key] || '') !== (item[key] || '') && !(key === 'category' && !item.category && draft.category === 'Бусад'));
  const valid = draft.title.trim() && draft.summary.trim() && (!education || draft.body.trim());
  const set = (key, value) => { setDraft(prev => ({ ...prev, [key]: value })); setMessage(''); };

  const run = async (name, task, success) => {
    setBusy(name); setError(''); setMessage('');
    try { const result = await task(); setMessage(success(result)); await onChanged(result?.item || null, name === 'delete'); return result; }
    catch (err) { setError(errorMessage(err, 'Үйлдэл амжилтгүй боллоо.')); return null; }
    finally { setBusy(''); }
  };
  // The exact same fields are persisted by "Хадгалах" and by publish/reject, so nothing typed in the form is lost.
  const payload = () => ({
    title: draft.title, summary: draft.summary, category: draft.category, ...(education ? { body: draft.body } : {}), imageUrl: draft.imageUrl.trim(), ...(draft.imageUrl.trim() ? { imageCredit: draft.imageCredit } : {}),
  });
  const save = () => run('save', () => saveItem(apiUrl, item.id, payload()), () => 'Өөрчлөлтийг хадгаллаа.');
  const act = (action, success) => run(action, async () => {
    if (dirty) await saveItem(apiUrl, item.id, payload());
    return actOnItem(apiUrl, item.id, action);
  }, success);

  const fb = item.fb || {};
  const needsCheck = fbNeedsCheck(fb);
  const canPost = caps?.fbWillPost && item.status === 'published' && !['posted', 'posting', 'unknown'].includes(fb.status);
  const actions = <>
    {item.status !== 'published' && <DrawerAction icon={<CheckCircle2 size={16} aria-hidden="true" />} busy={busy === 'publish'} disabled={Boolean(busy) || !valid} onClick={() => act('publish', result => (result?.facebook?.posted ? 'Нийтэллээ. Facebook руу мөн нийтэллээ.' : result?.item?.fb?.status === 'failed' ? 'Нийтэллээ, гэхдээ Facebook руу нийтэлж чадсангүй (доор харна уу).' : 'Сайт дээр нийтэллээ.'))}>Нийтлэх</DrawerAction>}
    {item.status === 'pending' && <DrawerAction danger icon={<XCircle size={16} aria-hidden="true" />} busy={busy === 'reject'} disabled={Boolean(busy)} onClick={() => act('reject', () => 'Татгалзлаа.')}>Татгалзах</DrawerAction>}
    {item.status === 'rejected' && <DrawerAction icon={<RotateCcw size={16} aria-hidden="true" />} busy={busy === 'restore'} disabled={Boolean(busy)} onClick={() => run('restore', () => actOnItem(apiUrl, item.id, 'restore'), () => 'Хүлээгдэж буй руу буцаалаа.')}>Сэргээх</DrawerAction>}
    {item.status === 'published' && <DrawerAction icon={<Undo2 size={16} aria-hidden="true" />} busy={busy === 'unpublish'} disabled={Boolean(busy)} onClick={() => run('unpublish', () => actOnItem(apiUrl, item.id, 'unpublish'), () => 'Сайтаас хаалаа (хүлээгдэж буй руу буцлаа).')}>Нийтлэлийг буцаах</DrawerAction>}
    <DrawerAction danger icon={<Trash2 size={16} aria-hidden="true" />} disabled={Boolean(busy)} onClick={() => setConfirmDelete(true)}>Устгах</DrawerAction>
  </>;

  return <>
    <SideDrawer hue="gold" label="Мэдээний дэлгэрэнгүй" eyebrow={education ? 'Боловсрол' : 'Мэдээ'} badge={<span className="ml-2"><Pill hue={STATUS_HUE[item.status] || 'neutral'}>{STATUS_LABELS[item.status] || item.status}</Pill></span>}
      title={item.title || 'Гарчиггүй'} subtitle={education ? `Сэдэв: ${item.topic || '—'}` : item.sourceName ? `Эх сурвалж: ${item.sourceName}` : undefined} actions={actions} onClose={onClose}>
      {error && <Notice kind="err" className="mb-3">{error}</Notice>}
      {message && <Notice kind="ok" className="mb-3">{message}</Notice>}
      <DrawerSection title="Урьдчилан харах" first id="news-preview"><Preview item={{ ...item, ...draft }} /></DrawerSection>
      <DrawerSection title="Засах" id="news-edit">
        <div className="space-y-3">
          <Field label="Гарчиг" tone="dark" required hint={`${draft.title.length}/200`}>{({ id, describedBy }) => <Input id={id} aria-describedby={describedBy} value={draft.title} maxLength={200} onChange={event => set('title', event.target.value)} />}</Field>
          <Field label="Ангилал">{({ id }) => <Select id={id} value={draft.category} onChange={event => set('category', event.target.value)}>{CATEGORIES.map(name => <option key={name} value={name}>{name}</option>)}</Select>}</Field>
          <Field label={education ? 'Товч хураангуй' : 'Хураангуй (AI бичсэн)'} required hint={`${draft.summary.length}/1500`}>{({ id, describedBy }) => <Textarea id={id} aria-describedby={describedBy} rows={5} value={draft.summary} maxLength={1500} onChange={event => set('summary', event.target.value)} />}</Field>
          {education && <Field label="Нийтлэлийн эх бичвэр" required hint="Дэд гарчгийг тусдаа мөрөнд, догол мөрийг хоосон мөрөөр тусгаарлана.">{({ id, describedBy }) => <Textarea id={id} aria-describedby={describedBy} rows={14} value={draft.body} maxLength={20000} onChange={event => set('body', event.target.value)} />}</Field>}
          {!education && <>
            <Field label="Лавлах зургийн хаяг" hint="Хоосон бол зураггүй гарна. Зургийг эх сурвалжийн нэрээр тайлбарлан харуулна.">{({ id, describedBy }) => <Input id={id} aria-describedby={describedBy} inputMode="url" value={draft.imageUrl} maxLength={500} onChange={event => set('imageUrl', event.target.value)} />}</Field>
            {draft.imageUrl.trim() && <Field label="Зургийн эзэмшигч (эх сурвалж)">{({ id }) => <Input id={id} value={draft.imageCredit} maxLength={120} onChange={event => set('imageCredit', event.target.value)} />}</Field>}
          </>}
          <Button icon={<Save size={16} aria-hidden="true" />} busy={busy === 'save'} disabled={Boolean(busy) || !dirty || !valid} onClick={save}>Хадгалах</Button>
        </div>
      </DrawerSection>
      <DrawerSection title="Мэдээллийн дэлгэрэнгүй" id="news-meta">
        <DetailList columns={2} items={[
          { label: 'Үүсгэсэн', value: fmt(item.createdAt) },
          { label: 'Эх сурвалжийн огноо', value: fmt(item.sourcePublishedAt) },
          { label: 'Нийтэлсэн', value: item.publishedAt ? `${fmt(item.publishedAt)}${item.publishedBy ? ` · ${item.publishedBy}` : ''}` : '—' },
          { label: 'AI загвар', value: item.aiModel || '—' },
          item.relevance != null ? { label: 'AI хамаарал', value: `${item.relevance}/10` } : null,
          item.matchedTopics?.length ? { label: 'Таарсан сэдэв', value: item.matchedTopics.join(', ') } : null,
          item.sourceUrl ? { label: 'Эх хаяг', value: <a href={item.sourceUrl} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-[#8FF0C8] underline">{item.sourceUrl}</a> } : null,
        ]} />
      </DrawerSection>
      {item.status === 'published' && <DrawerSection title="Facebook" id="news-fb">
        <div className="space-y-3 text-sm">
          <p className="flex flex-wrap items-center gap-2"><Facebook size={16} aria-hidden="true" /><Pill hue={FB_HUE[fb.status || 'none']}>{FB_LABELS[fb.status || 'none']}</Pill>{fb.attempts ? <span className="text-xs text-[#AEB9CC]">оролдлого: {fb.attempts}</span> : null}</p>
          {fb.status === 'posted' && fb.postUrl && <a href={fb.postUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-[#8FF0C8] underline">Facebook дээрх постыг нээх <ExternalLink size={13} aria-hidden="true" /></a>}
          {fb.status === 'failed' && fb.error && <Notice kind="err">Алдаа: {fb.error}</Notice>}
          {!caps?.fbWillPost && fb.status !== 'posted' && <Notice kind="info">Facebook автомат нийтлэл идэвхгүй: {caps?.fbEnvEnabled ? 'Тохиргооны асаагуур унтраалттай.' : 'серверийн NEWS_FB_AUTOPOST=true тохируулаагүй байна.'}</Notice>}
          {needsCheck && <div className="space-y-2 rounded-xl border border-[#F3CB55]/40 bg-[#F3CB55]/[0.08] p-3">
            <p className="flex items-start gap-2 text-sm text-[#F7DC8A]"><AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />Пост Facebook дээр гарсан эсэх тодорхойгүй{fb.postId ? ` (ID: ${fb.postId})` : ''}. Facebook Page дээрээ шалгаад сонгоно уу. Дахин оролдвол давхар пост гарч болзошгүй.</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" busy={busy === 'fb-posted'} disabled={Boolean(busy)} onClick={() => run('fb-posted', () => resolveFacebook(apiUrl, item.id, 'posted'), () => 'Нийтэлсэн гэж тэмдэглэлээ.')}>Facebook дээр гарсан</Button>
              <Button variant="danger" busy={busy === 'fb-failed'} disabled={Boolean(busy)} onClick={() => run('fb-failed', () => resolveFacebook(apiUrl, item.id, 'failed'), () => 'Гараагүй гэж тэмдэглэлээ. Одоо дахин оролдож болно.')}>Гараагүй, дахин оролдох боломж олгох</Button>
            </div>
          </div>}
          {(fb.status === 'failed' || fb.status === 'none' || fb.status === 'skipped') && <Button variant="secondary" icon={<Facebook size={16} aria-hidden="true" />} busy={busy === 'fb'} disabled={Boolean(busy) || !canPost}
            onClick={() => run('fb', () => retryFacebook(apiUrl, item.id), result => (result?.facebook?.posted ? 'Facebook руу нийтэллээ.' : 'Facebook руу нийтэлж чадсангүй.'))}>{fb.status === 'failed' ? 'Дахин оролдох' : 'Facebook руу нийтлэх'}</Button>}
          <p className="text-xs text-[#AEB9CC]">Нийтлэлийг сайтаас буцаасан ч Facebook дээрх пост автоматаар устахгүй.</p>
        </div>
      </DrawerSection>}
    </SideDrawer>
    {confirmDelete && <ConfirmDialog danger title="Мэдээг устгах уу?" message={item.sourceUrl ? 'Мэдээ жагсаалтаас устна. Эх нийтлэл дахин автоматаар нэмэгдэхгүй.' : 'Нийтлэл бүрмөсөн устна.'} confirmLabel="Устгах" busy={busy === 'delete'}
      onCancel={() => setConfirmDelete(false)} onConfirm={async () => { const done = await run('delete', () => deleteItem(apiUrl, item.id), () => 'Устгалаа.'); if (done) setConfirmDelete(false); }} />}
  </>;
}

// One status list (pending | published | rejected) with a preview/edit drawer.
export default function NewsQueue({ apiUrl, status, caps, refreshKey, onChanged }) {
  const [state, setState] = useState({ key: '', error: '', items: [], hasMore: false });
  const [type, setType] = useState('');
  const [page, setPage] = useState(1);
  const [opened, setOpened] = useState(null);
  const requestKey = `${status}|${type}|${page}|${refreshKey}`;
  const loading = state.key !== requestKey;

  // Reloads whenever the status/type filter changes or the parent bumps refreshKey (after any action).
  useEffect(() => {
    let alive = true;
    fetchItems(apiUrl, { status, ...(type ? { type } : {}), page, limit: PAGE_SIZE })
      .then(result => { if (alive) setState({ key: requestKey, error: '', items: Array.isArray(result?.items) ? result.items : [], hasMore: Boolean(result?.hasMore) }); })
      .catch(err => { if (alive) setState({ key: requestKey, error: errorMessage(err, 'Жагсаалт ачаалж чадсангүй.'), items: [], hasMore: false }); });
    return () => { alive = false; };
  }, [apiUrl, status, type, page, requestKey]);

  const after = async (updated, removed) => {
    onChanged?.();
    // Keep the drawer open after a status change so the result (and any Facebook error) stays visible.
    if (removed) setOpened(null);
    else if (updated) setOpened(updated);
  };

  const filteredColumns = [
    { key: 'url', header: 'Хаяг', cardWide: true, render: row => <div className="min-w-0 max-w-[30rem]"><p className="text-xs text-[var(--adm-ink-3)]">{row.sourceName}</p><a href={row.sourceUrl} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-[#8FF0C8] underline">{row.sourceUrl}</a></div> },
    { key: 'why', header: 'Шалтгаан', cardWide: true, render: row => <div className="max-w-[26rem]"><Pill hue={row.note === 'irrelevant' || row.note === 'off_topic' ? 'neutral' : 'gold'} dot={false}>{NOTE_LABELS[row.note] || row.note || '—'}</Pill><p className="mt-1 text-xs text-[var(--adm-ink-2)]">{row.reason || '—'}</p></div> },
    { key: 'tries', header: 'Оролдлого', render: row => <span className="adm-tnum">{row.attempts || '—'}{row.retryAt ? ` · дахин ${fmt(row.retryAt)}` : ''}</span> },
    { key: 'date', header: 'Огноо', render: row => <span className="adm-tnum">{fmt(row.updatedAt || row.createdAt)}</span> },
  ];
  const columns = [
    { key: 'title', header: 'Гарчиг', cardWide: true, hideOnCard: true, render: row => <div className="min-w-0 max-w-[34rem]"><p className="line-clamp-2 font-semibold text-white">{row.title || 'Гарчиггүй'}</p><p className="mt-0.5 line-clamp-1 text-xs text-[var(--adm-ink-3)]">{row.type === 'education' ? `Сэдэв: ${row.topic || '—'}` : row.sourceName}</p></div> },
    { key: 'type', header: 'Төрөл', render: row => (row.type === 'education' ? <Pill hue="violet"><GraduationCap size={12} aria-hidden="true" />Боловсрол</Pill> : <Pill hue="cyan"><Newspaper size={12} aria-hidden="true" />{row.category || 'Мэдээ'}</Pill>) },
    { key: 'date', header: status === 'published' ? 'Нийтэлсэн' : 'Үүсгэсэн', render: row => <span className="adm-tnum">{fmt(status === 'published' ? row.publishedAt : row.createdAt)}</span> },
    ...(status === 'published' ? [{ key: 'fb', header: 'Facebook', render: row => <FacebookPill item={row} /> }] : []),
    { key: 'open', header: '', srHeader: 'Нээх', align: 'right', hideOnCard: true, render: row => <Button variant="secondary" icon={<Eye size={15} aria-hidden="true" />} onClick={() => setOpened(row)} aria-label={`${row.title || 'Мэдээ'} нээх`}>Нээх</Button> },
  ];

  return <div className="space-y-4">
    <div className="flex flex-wrap items-center gap-3">
      <Field label="Төрөл" className="w-56">{({ id }) => <Select id={id} value={type} onChange={event => { setType(event.target.value); setPage(1); }}><option value="">Бүгд</option><option value="news">Мэдээ</option><option value="education">Санхүүгийн боловсрол</option></Select>}</Field>
    </div>
    {state.error && <Notice kind="err">{state.error}</Notice>}
    {loading && !state.items.length && <p role="status" className="text-sm text-[var(--adm-ink-2)]">Ачаалж байна…</p>}
    {!loading && !state.error && !state.items.length && <EmptyState icon={Newspaper} title={`${STATUS_LABELS[status]} мэдээ алга`} description={status === 'filtered' ? 'Автоматаар шүүгдсэн нийтлэлүүд энд шалтгаантайгаа харагдана (зөвхөн админд).' : status === 'pending' ? 'Шинэ мэдээ тохиргооны дагуу автоматаар ирнэ. "Одоо татах" товчоор шууд шалгаж болно.' : 'Одоогоор энд мэдээ байхгүй байна.'} />}
    {state.items.length > 0 && <DataTable caption={`${STATUS_LABELS[status]} мэдээ`} columns={status === 'filtered' ? filteredColumns : columns} rows={state.items} rowKey={row => row.id}
      {...(status === 'filtered' ? {} : {
        cardTitle: row => <button type="button" onClick={() => setOpened(row)} className="text-left font-semibold text-white underline-offset-2 hover:underline">{row.title || 'Гарчиггүй'}</button>,
        cardAside: row => (row.type === 'education' ? <Pill hue="violet" dot={false}>Боловсрол</Pill> : null),
      })} />}
    {(page > 1 || state.hasMore) && <nav className="flex items-center justify-between gap-3" aria-label="Хуудаслалт">
      <Button variant="secondary" icon={<ChevronLeft size={16} aria-hidden="true" />} disabled={page <= 1 || loading} onClick={() => setPage(value => Math.max(1, value - 1))}>Өмнөх</Button>
      <span className="adm-tnum text-sm text-[var(--adm-ink-2)]" aria-live="polite">Хуудас {page}</span>
      <Button variant="secondary" disabled={!state.hasMore || loading} onClick={() => setPage(value => value + 1)}>Цааш <ChevronRight size={16} aria-hidden="true" /></Button>
    </nav>}
    {opened && <ItemDrawer key={opened.id} apiUrl={apiUrl} item={opened} caps={caps} onClose={() => setOpened(null)} onChanged={after} />}
  </div>;
}
