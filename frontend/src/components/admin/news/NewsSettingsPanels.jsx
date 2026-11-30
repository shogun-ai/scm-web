import { useEffect, useState } from 'react';
import { Facebook, GraduationCap, Globe, Plus, RefreshCw, Save, Sparkles, Tags, Trash2 } from 'lucide-react';
import Button from '../ui/Button';
import { Notice, Pill } from '../ui/Feedback';
import { Field, Input, Select, Textarea, Toggle } from '../ui/Form';
import { SettingsCard } from '../AutomationSettings';
import ConfirmDeleteDialog from '../ConfirmDeleteDialog';
import { errorMessage, fetchLegacyBlogCount, generateDraft, purgeLegacyBlogs } from './newsApi';

const MAX_SOURCES = 20;
const newId = () => `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
const linesOf = text => String(text || '').split('\n').map(line => line.trim()).filter(Boolean);

function SaveBar({ onSave, saving, error, message, disabled }) {
  return <div className="mt-5 space-y-3">
    {error && <Notice kind="err">{error}</Notice>}
    {message && <Notice kind="ok">{message}</Notice>}
    <Button icon={<Save size={16} aria-hidden="true" />} busy={saving} disabled={saving || disabled} onClick={onSave}>Хадгалах</Button>
  </div>;
}

export function NewsSourcesPanel({ settings, caps, onChange, onSave, saving, error, message, fetching, onFetchNow }) {
  const [topicText, setTopicText] = useState(() => settings.topics.join('\n'));
  const patchSource = (index, patch) => onChange({ ...settings, sources: settings.sources.map((source, i) => (i === index ? { ...source, ...patch } : source)) });
  const invalid = settings.sources.some(source => !source.name.trim() || !/^https?:\/\/\S+$/i.test(source.url.trim()));

  return <div className="space-y-4">
    <SettingsCard id="news-fetch-title" icon={RefreshCw} title="Мэдээ татах" description="Тохируулсан эх сурвалжуудаас 4 цаг тутам шинэ мэдээг шалгаж, сэдэвт нийцсэнийг AI-аар товчилж 'Хүлээгдэж буй' жагсаалтад нэмнэ. Автоматаар нийтлэхгүй."
      aside={caps?.aiEnabled ? <Pill hue="green">AI бэлэн</Pill> : <Pill hue="rose">OPENAI_API_KEY байхгүй</Pill>}>
      <div className="space-y-3">
        <Toggle checked={settings.fetchEnabled} onChange={value => onChange({ ...settings, fetchEnabled: value })} label="Автомат таталт асаалттай" />
        {!caps?.aiEnabled && <Notice kind="info">AI түлхүүр тохируулаагүй тул автомат таталт болон нийтлэл бичих боломжгүй.</Notice>}
        <Button variant="secondary" icon={<RefreshCw size={16} aria-hidden="true" />} busy={fetching} disabled={fetching || !caps?.aiEnabled} onClick={onFetchNow}>Одоо татах</Button>
        {fetching && <p role="status" className="text-sm text-[var(--adm-ink-2)]">Татаж байна… Дуусахад "Хүлээгдэж буй" жагсаалтад шинэ мэдээ гарна.</p>}
      </div>
    </SettingsCard>

    <SettingsCard id="news-sources-title" icon={Globe} title="Эх сурвалжууд" description="Мэдээ татах хуудас. Зөвхөн энд жагсаасан домэйноос л нийтлэл татна. CSS сонгогч хоосон бол хуудасны урт гарчигтай холбоос бүгдийг авна.">
      <ul className="space-y-3">
        {settings.sources.map((source, index) => <li key={source.id} className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
          <div className="grid gap-3 md:grid-cols-2">
            <Field label="Нэр" required>{({ id }) => <Input id={id} value={source.name} maxLength={60} onChange={event => patchSource(index, { name: event.target.value })} />}</Field>
            <Field label="Жагсаалтын хуудасны хаяг" required>{({ id }) => <Input id={id} inputMode="url" value={source.url} maxLength={300} onChange={event => patchSource(index, { url: event.target.value })} />}</Field>
            <Field label="Холбоосын CSS сонгогч (заавал биш)" hint='Жишээ: a[href^="/news/"]'>{({ id, describedBy }) => <Input id={id} aria-describedby={describedBy} value={source.linkSelector} maxLength={100} onChange={event => patchSource(index, { linkSelector: event.target.value })} />}</Field>
            <Field label="Нийтлэлийн замын загвар (заавал биш)" hint={'Зөвхөн энэ загварт таарсан хаягийг нийтлэл гэж үзнэ (үйлчилгээ, холбоо барих хуудас орохгүй). Жишээ: ^/news/'}>{({ id, describedBy }) => <Input id={id} aria-describedby={describedBy} value={source.articlePattern || ''} maxLength={80} onChange={event => patchSource(index, { articlePattern: event.target.value })} />}</Field>
            <div className="flex items-end justify-between gap-3">
              <Toggle checked={source.enabled} onChange={value => patchSource(index, { enabled: value })} label={source.enabled ? 'Идэвхтэй' : 'Идэвхгүй'} />
              <Button variant="danger" icon={<Trash2 size={15} aria-hidden="true" />} onClick={() => onChange({ ...settings, sources: settings.sources.filter((_, i) => i !== index) })} aria-label={`${source.name || 'Эх сурвалж'} хасах`}>Хасах</Button>
            </div>
          </div>
        </li>)}
      </ul>
      {invalid && <Notice kind="err" className="mt-3">Бүх эх сурвалжийн нэр болон http(s):// хаяг заавал байх ёстой.</Notice>}
      <div className="mt-3"><Button variant="secondary" icon={<Plus size={16} aria-hidden="true" />} disabled={settings.sources.length >= MAX_SOURCES} onClick={() => onChange({ ...settings, sources: [...settings.sources, { id: newId(), name: '', url: '', linkSelector: '', articlePattern: '', enabled: true }] })}>Эх сурвалж нэмэх</Button></div>
    </SettingsCard>

    <SettingsCard id="news-topics-title" icon={Tags} title="Сэдвийн түлхүүр үг" description="Гарчигт (эсвэл текстэд хоёр өөр түлхүүр үг) таарсан мэдээг л сонгоно. Мөр бүрт нэг түлхүүр үг, хамгийн багадаа 3 тэмдэгт.">
      <Field label="Түлхүүр үгс" hint={`${settings.topics.length} түлхүүр үг`}>{({ id, describedBy }) => <Textarea id={id} aria-describedby={describedBy} rows={8} value={topicText} onChange={event => { setTopicText(event.target.value); onChange({ ...settings, topics: linesOf(event.target.value) }); }} />}</Field>
    </SettingsCard>

    <SettingsCard id="news-fb-title" icon={Facebook} title="Facebook автомат нийтлэл" description="Админ мэдээг 'Нийтлэх' үед Facebook Page дээр мөн нийтэлнэ (гарчиг, хураангуй, эх сурвалж, scm.mn холбоос). Анхдагчаар унтраалттай."
      aside={caps?.fbWillPost ? <Pill hue="green">Идэвхтэй</Pill> : <Pill hue="neutral">Унтраалттай</Pill>}>
      <div className="space-y-3">
        <Toggle checked={settings.fbAutoPost} onChange={value => onChange({ ...settings, fbAutoPost: value })} label="Нийтлэхэд Facebook руу автоматаар нийтлэх" />
        {settings.fbAutoPost && !caps?.fbEnvEnabled && <Notice kind="info">Серверийн <code>NEWS_FB_AUTOPOST=true</code> тохируулаагүй тул одоогоор Facebook руу нийтлэхгүй.</Notice>}
        {settings.fbAutoPost && caps?.fbEnvEnabled && !caps?.fbTokenConfigured && <Notice kind="err">Facebook Page token (FB_PAGE_ACCESS_TOKEN) тохируулаагүй байна.</Notice>}
        <p className="text-xs leading-relaxed text-[var(--adm-ink-3)]">Хоёр нөхцөл хоёулаа биелэхэд л нийтэлнэ: энэ асаагуур болон серверийн NEWS_FB_AUTOPOST=true. Page token нь pages_manage_posts эрхтэй байх ёстой.</p>
      </div>
    </SettingsCard>
    <SaveBar onSave={onSave} saving={saving} error={error} message={message} disabled={invalid} />
  </div>;
}

export function NewsEducationPanel({ apiUrl, settings, caps, onChange, onSave, saving, error, message, onDraftCreated }) {
  const [topicText, setTopicText] = useState(() => settings.education.topics.join('\n'));
  const [topic, setTopic] = useState('');
  const [busy, setBusy] = useState(false);
  const [draftError, setDraftError] = useState('');
  const [draftMessage, setDraftMessage] = useState('');
  const edu = settings.education;
  const patch = next => onChange({ ...settings, education: { ...edu, ...next } });

  const generate = async () => {
    setBusy(true); setDraftError(''); setDraftMessage('');
    try {
      const result = await generateDraft(apiUrl, topic.trim());
      setDraftMessage(`Ноорог бэлэн боллоо: "${result?.item?.title || 'Шинэ нийтлэл'}". "Хүлээгдэж буй" жагсаалтаас хянан нийтэлнэ үү.`);
      setTopic('');
      onDraftCreated?.();
    } catch (err) { setDraftError(errorMessage(err, 'Ноорог үүсгэж чадсангүй.')); }
    finally { setBusy(false); }
  };

  return <div className="space-y-4">
    <SettingsCard id="news-edu-gen-title" icon={Sparkles} title="Ноорог үүсгэх" description="Сэдвээ бичихэд AI 400–700 үгтэй санхүүгийн боловсролын нийтлэл бичиж, 'Хүлээгдэж буй' жагсаалтад ноорог болгон хадгална. Хянаж засаад та өөрөө нийтэлнэ."
      aside={caps?.aiEnabled ? null : <Pill hue="rose">OPENAI_API_KEY байхгүй</Pill>}>
      <div className="space-y-3">
        <Field label="Сэдэв" required hint="5–120 тэмдэгт. Жишээ: Зээлийн жилийн бодит өртөг гэж юу вэ">{({ id, describedBy }) => <Input id={id} aria-describedby={describedBy} value={topic} maxLength={120} disabled={busy} onChange={event => setTopic(event.target.value)} />}</Field>
        {edu.topics.length > 0 && <div className="flex flex-wrap gap-2" role="group" aria-label="Санал болгох сэдвүүд">{edu.topics.slice(0, 8).map(item => <button key={item} type="button" className="adm-chip-btn" disabled={busy} onClick={() => setTopic(item)}>{item}</button>)}</div>}
        {draftError && <Notice kind="err">{draftError}</Notice>}
        {draftMessage && <Notice kind="ok">{draftMessage}</Notice>}
        <Button icon={<Sparkles size={16} aria-hidden="true" />} busy={busy} disabled={busy || !caps?.aiEnabled || topic.trim().length < 5} onClick={generate}>Ноорог үүсгэх</Button>
        {busy && <p role="status" className="text-sm text-[var(--adm-ink-2)]">Нийтлэл бичиж байна… 30–60 секунд болно.</p>}
      </div>
    </SettingsCard>

    <SettingsCard id="news-edu-sched-title" icon={GraduationCap} title="Автомат хуваарь" description="Идэвхжүүлвэл долоо хоногт тохируулсан тооны нийтлэлийн ноорогийг сэдвүүдийн дундаас эргүүлэн (хамгийн удаан ашиглаагүйгээс нь) үүсгэнэ. Зөвхөн ноорог — нийтлэхийг та шийднэ.">
      <div className="space-y-3">
        <Toggle checked={edu.enabled} onChange={value => patch({ enabled: value })} label="Автомат ноорог асаалттай" />
        <Field label="Долоо хоногт хэдэн нийтлэл" className="max-w-xs">{({ id }) => <Select id={id} value={edu.perWeek} onChange={event => patch({ perWeek: Number(event.target.value) })}>{[0, 1, 2, 3, 4, 5, 6, 7].map(n => <option key={n} value={n}>{n === 0 ? '0 (түр зогсоох)' : n}</option>)}</Select>}</Field>
        <Field label="Боловсролын сэдвүүд" hint={`Мөр бүрт нэг сэдэв (5–120 тэмдэгт). ${edu.topics.length} сэдэв`}>{({ id, describedBy }) => <Textarea id={id} aria-describedby={describedBy} rows={8} value={topicText} onChange={event => { setTopicText(event.target.value); patch({ topics: linesOf(event.target.value) }); }} />}</Field>
      </div>
    </SettingsCard>
    <SaveBar onSave={onSave} saving={saving} error={error} message={message} />
  </div>;
}

// Хуучин (устгагдсан scrapeNews-ээр татсан) гадаад мэдээг Blog цуглуулгаас цэвэрлэх. SCM-ийн өөрийн нийтлэл (isCustom) хөндөгдөхгүй.
export function LegacyBlogsCard({ apiUrl }) {
  const [count, setCount] = useState(0);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState('');

  useEffect(() => {
    let alive = true;
    // Optional card: a failed request must not blank the page.
    fetchLegacyBlogCount(apiUrl).then(data => { if (alive) setCount(Number(data?.count) || 0); }).catch(() => {});
    return () => { alive = false; };
  }, [apiUrl]);

  const purge = async () => {
    setBusy(true); setError('');
    try {
      const data = await purgeLegacyBlogs(apiUrl, 'УСТГАХ');
      setResult(`${Number(data?.deleted) || 0} хуучин мэдээ устгагдлаа.`);
      setCount(0); setOpen(false);
    } catch (err) { setError(errorMessage(err, 'Устгаж чадсангүй.')); }
    finally { setBusy(false); }
  };

  if (count === 0 && !result) return null;
  return <>
    <SettingsCard id="news-legacy-title" icon={Trash2} title="Хуучин татсан мэдээ" description="Өмнө нь автоматаар татагдсан гадаад мэдээний хуучин бичлэгүүд. SCM-ийн өөрийн нийтлэл болон Солонго News-ийн мэдээнд нөлөөлөхгүй.">
      <div className="space-y-3">
        {result ? <Notice kind="ok">{result}</Notice> : <p className="text-sm text-[var(--adm-ink-2)]">Устгах боломжтой бичлэг: <b>{count}</b></p>}
        {!result && <Button variant="danger" icon={<Trash2 size={16} aria-hidden="true" />} onClick={() => { setError(''); setOpen(true); }}>Хуучин мэдээг устгах</Button>}
      </div>
    </SettingsCard>
    {open && <ConfirmDeleteDialog title="Хуучин татсан мэдээг устгах" description={<>Хуучин татагдсан <b>{count}</b> мэдээ бүрмөсөн устгагдана, сэргээх боломжгүй. SCM-ийн өөрийн нийтлэл хадгалагдана.</>} busy={busy} error={error} onCancel={() => setOpen(false)} onConfirm={purge} />}
  </>;
}
