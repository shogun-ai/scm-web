import { useEffect, useRef, useState } from 'react';
import { Plus, Pencil, Trash2, ShieldCheck, ImagePlus, X } from 'lucide-react';
import { requestSafetyNotices, safePosterUrl } from '../safetyNoticesApi';
import Button from './admin/ui/Button';
import { Field, Input, Textarea } from './admin/ui/Form';
import { Pill } from './admin/ui/Feedback';
import { Check, InlineNote, Panel, SubCard } from './admin/tabs/cms/editorKit';

export default function SafetyNoticesAdmin({ token, uploadImage }) {
  const [data, setData] = useState(null);
  const [draft, setDraft] = useState(null);
  const [posterLinks, setPosterLinks] = useState({ safety: '', gambling: '' });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [attempt, setAttempt] = useState(0);
  const fileInputRef = useRef(null);
  const formRef = useRef(null);
  const wasEditingRef = useRef(false);

  useEffect(() => {
    const isEditing = !!draft;
    if (isEditing && !wasEditingRef.current) {
      formRef.current?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
    }
    wasEditingRef.current = isEditing;
  }, [draft]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const timeout = setTimeout(() => controller.abort(), 15000);
    const load = async () => {
      try {
        if (!token) throw new Error('Дахин нэвтэрнэ үү.');
        const result = await requestSafetyNotices({ token, signal: controller.signal });
        if (active) { setData(result); setPosterLinks(result.posterLinks); }
      } catch (err) {
        if (active) setError(err.name === 'AbortError' ? 'Сервер хариу өгсөнгүй. Дахин ачаална уу.' : err.message);
      } finally {
        clearTimeout(timeout);
        if (active) setLoading(false);
      }
    };
    load();
    return () => { active = false; clearTimeout(timeout); controller.abort(); };
  }, [token, attempt]);

  const reload = () => {
    const linksChanged = data && (posterLinks.safety !== data.posterLinks.safety || posterLinks.gambling !== data.posterLinks.gambling);
    if ((draft || linksChanged) && !window.confirm('Хадгалаагүй өөрчлөлтийг орхиод дахин ачаалах уу?')) return;
    setDraft(null); setData(null); setError(''); setSuccess(''); setLoading(true); setAttempt(value => value + 1);
  };

  const persist = async (notices, message, linksToSave) => {
    if (!token || !data || saving) return;
    setSaving(true); setError(''); setSuccess('');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    try {
      const result = await requestSafetyNotices({ token, notices, posterLinks: linksToSave ?? data.posterLinks, revision: data.revision, signal: controller.signal });
      setData(result); setDraft(null); setSuccess(message);
      if (linksToSave) setPosterLinks(result.posterLinks);
    } catch (err) {
      setError(err.name === 'AbortError' ? 'Сервер хариу өгсөнгүй. Хадгалсан эсэхийг дахин ачаалж шалгана уу.' : err.message);
    } finally {
      clearTimeout(timeout); setSaving(false);
    }
  };

  const savePosterLinks = event => {
    event.preventDefault();
    const links = { safety: posterLinks.safety.trim(), gambling: posterLinks.gambling.trim() };
    if (Object.values(links).some(value => value && !safePosterUrl(value))) {
      setError('Постерийн холбоос https://-ээр эхэлсэн зөв URL байх ёстой.'); return;
    }
    persist(data.notices, 'Постерийн холбоосууд хадгалагдлаа.', links);
  };

  const saveDraft = event => {
    event.preventDefault();
    const notice = { ...draft, title: draft.title.trim(), body: draft.body.trim(), order: Number(draft.order) };
    if (!notice.title || !notice.body || !Number.isInteger(notice.order)) {
      setError('Гарчиг, зөвлөмжийн текст болон дарааллыг бүрэн оруулна уу.'); return;
    }
    const exists = data.notices.some(item => item.id === notice.id);
    persist(exists ? data.notices.map(item => item.id === notice.id ? notice : item) : [...data.notices, notice], 'Сэрэмжлүүлэг хадгалагдлаа.');
  };

  const handleImageChange = async event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !draft) return;
    setError(''); setUploadingImage(true);
    try {
      const url = await uploadImage(file);
      setDraft(current => current ? { ...current, imageUrl: url } : current);
    } catch {
      setError('Зураг оруулахад алдаа гарлаа. Дахин оролдоно уу.');
    } finally {
      setUploadingImage(false);
    }
  };

  return (
    <div className="max-w-4xl space-y-4 md:space-y-5">
      <Panel title="Сэрэмжлүүлэг" description="Нийтэлсэн зөвлөмжүүд нүүрний слайдерын сэрэмжлүүлгийн хуудсанд харагдана. Эхний зөвлөмж том гарчигтай байна."
        actions={<Button variant="secondary" icon={<ShieldCheck size={16} aria-hidden="true" />} onClick={reload} disabled={saving || loading}>Дахин ачаалах</Button>}
        bodyClassName="space-y-3">
        {error && <InlineNote kind="err">{error}</InlineNote>}
        {success && <InlineNote kind="ok">{success}</InlineNote>}
        {loading && <p role="status" className="text-sm text-[var(--adm-ink-3)]">Мэдээлэл ачаалж байна…</p>}
        {!loading && !error && !success && <p className="text-sm text-[var(--adm-ink-3)]">Постерийн холбоос болон сэрэмжлүүлгүүдийг доороос удирдана.</p>}
      </Panel>
      {!loading && data && <>
        <form onSubmit={savePosterLinks}>
          <Panel title="Сэрэмжлүүлгийн постерийн холбоос" description="Холбоос оруулсан слайд дээр «Постер үзэх» товч гарна. Хоосон бол товч харагдахгүй.">
            <fieldset disabled={saving || !!draft} className="space-y-4 disabled:opacity-70">
              <legend className="sr-only">Сэрэмжлүүлгийн постерийн холбоос</legend>
              {[['safety', '#1'], ['gambling', '#2']].map(([key, number]) => <Field key={key} label={`Аюулгүй байдлын сэрэмжлүүлэг зөвлөмж ${number}`}>{({ id }) =>
                <Input id={id} type="url" maxLength={2000} placeholder="https://..." value={posterLinks[key]} onChange={event => { setPosterLinks(current => ({ ...current, [key]: event.target.value })); setSuccess(''); }} />}</Field>)}
              <Button type="submit" busy={saving}>{saving ? 'Хадгалж байна…' : 'Постерийн холбоос хадгалах'}</Button>
            </fieldset>
          </Panel>
        </form>
        <div className="flex flex-wrap items-center gap-3">
          <Button icon={<Plus size={17} aria-hidden="true" />} disabled={saving || !!draft || data.notices.length >= 30} onClick={() => {
            setSuccess(''); setError('');
            setDraft({ id: crypto.randomUUID(), title: '', body: '', isPublished: true, imageUrl: '', order: Math.min(1000000, Math.max(0, ...data.notices.map(item => item.order)) + 1) });
          }}>Сэрэмжлүүлэг нэмэх</Button>
          {data.notices.length >= 30 && <p className="text-sm text-[var(--adm-ink-3)]">Хамгийн ихдээ 30 сэрэмжлүүлэг хадгална.</p>}
        </div>
        {draft && <form ref={formRef} onSubmit={saveDraft} className="scroll-mt-6">
          <Panel title={data.notices.some(item => item.id === draft.id) ? 'Сэрэмжлүүлэг засах' : 'Шинэ сэрэмжлүүлэг'}>
            <fieldset disabled={saving} className="space-y-4">
              <Field label="Гарчиг">{({ id }) => <Input id={id} autoFocus required maxLength={120} value={draft.title} onChange={event => setDraft({ ...draft, title: event.target.value })} />}</Field>
              <Field label="Зөвлөмжийн текст" hint={`${draft.body.length}/2000 тэмдэгт`}>{({ id, describedBy }) => <Textarea id={id} aria-describedby={describedBy} required maxLength={2000} rows={6} value={draft.body} onChange={event => setDraft({ ...draft, body: event.target.value })} />}</Field>
              <div className="space-y-2">
                <span className="adm-label">Холбоотой зураг (сонголт)</span>
                <div className="flex flex-wrap items-center gap-3">
                  {draft.imageUrl && <img src={draft.imageUrl} alt={draft.title || 'Зураг preview'} className="h-20 w-20 rounded-xl object-cover ring-1 ring-white/10" />}
                  <Button variant="secondary" icon={<ImagePlus size={16} aria-hidden="true" />} disabled={uploadingImage} onClick={() => fileInputRef.current?.click()}>{uploadingImage ? 'Оруулж байна…' : draft.imageUrl ? 'Зураг солих' : 'Зураг нэмэх'}</Button>
                  {draft.imageUrl && <Button variant="danger" icon={<X size={14} aria-hidden="true" />} onClick={() => setDraft({ ...draft, imageUrl: '' })}>Хасах</Button>}
                </div>
                <input ref={fileInputRef} type="file" accept="image/*" hidden onChange={handleImageChange} />
                <p className="text-xs text-[var(--adm-ink-3)]">Энэ зураг сэрэмжлүүлгийн текстийн хажууд/ард харагдана.</p>
              </div>
              <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
                <Field label="Дараалал" className="w-28">{({ id }) => <Input id={id} type="number" required min={0} max={1000000} step={1} value={draft.order} onChange={event => setDraft({ ...draft, order: event.target.value })} />}</Field>
                <Check label="Нүүр хуудсанд нийтлэх" checked={draft.isPublished} onChange={event => setDraft({ ...draft, isPublished: event.target.checked })} />
              </div>
              <div className="flex flex-wrap gap-3">
                <Button type="submit" busy={saving}>{saving ? 'Хадгалж байна…' : 'Хадгалах'}</Button>
                <Button variant="secondary" onClick={() => { setDraft(null); setError(''); }}>Болих</Button>
              </div>
            </fieldset>
          </Panel>
        </form>}
        {data.notices.length === 0 && <InlineNote kind="info">Сэрэмжлүүлэг байхгүй байна. Шинээр нэмэхэд нийтэлсэн мэдээлэл нүүр хуудсанд харагдана.</InlineNote>}
        <div className="space-y-3">
          {[...data.notices].sort((a, b) => a.order - b.order).map(notice => <article key={notice.id} className="min-w-0">
            <SubCard className="!bg-[rgba(12,16,32,0.78)] !p-4 md:!p-5">
              <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
                <Pill hue={notice.isPublished ? 'green' : 'neutral'}>{notice.isPublished ? 'Нийтэлсэн' : 'Нуусан'}</Pill>
                <span className="text-[var(--adm-ink-3)]">Дараалал: {notice.order}</span>
              </div>
              <div className="flex gap-4">
                {notice.imageUrl && <img src={notice.imageUrl} alt={notice.title} className="h-16 w-16 shrink-0 rounded-lg object-cover ring-1 ring-white/10" />}
                <div className="min-w-0">
                  <h4 className="break-words font-semibold text-white">{notice.title}</h4>
                  <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-[var(--adm-ink-2)]">{notice.body}</p>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap gap-3">
                <Button variant="secondary" icon={<Pencil size={14} aria-hidden="true" />} disabled={saving || !!draft} onClick={() => { setDraft({ ...notice }); setSuccess(''); setError(''); }}>Засах</Button>
                <Button variant="secondary" disabled={saving || !!draft} onClick={() => persist(data.notices.map(item => item.id === notice.id ? { ...item, isPublished: !item.isPublished } : item), notice.isPublished ? 'Сэрэмжлүүлгийг нуусан.' : 'Сэрэмжлүүлэг нийтлэгдлээ.')}>{notice.isPublished ? 'Нуух' : 'Нийтлэх'}</Button>
                <Button variant="danger" icon={<Trash2 size={14} aria-hidden="true" />} disabled={saving || !!draft} aria-label={`${notice.title} — устгах`} onClick={() => { if (window.confirm(`«${notice.title}» сэрэмжлүүлгийг устгах уу?`)) persist(data.notices.filter(item => item.id !== notice.id), 'Сэрэмжлүүлэг устгагдлаа.'); }}>Устгах</Button>
              </div>
            </SubCard>
          </article>)}
        </div>
      </>}
    </div>
  );
}
