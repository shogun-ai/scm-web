import { useCallback, useEffect, useRef, useState } from 'react';
import { Newspaper } from 'lucide-react';
import PageHeader from '../ui/PageHeader';
import Tabs from '../ui/Tabs';
import { Notice } from '../ui/Feedback';
import NewsQueue from '../news/NewsQueue';
import { LegacyBlogsCard, NewsEducationPanel, NewsSourcesPanel } from '../news/NewsSettingsPanels';
import { errorMessage, fetchOverview, fetchSettings, saveSettings, startFetch } from '../news/newsApi';

const PANEL_ID = 'news-panel';

// Солонго News: AI-ээр товчилсон мэдээ ба санхүүгийн боловсролын нийтлэлийг хянаж нийтлэх (Prism Sky, gold).
// API: /api/admin/news/* (зөвхөн админ). Нийтлэхээс өмнө юу ч сайт дээр гарахгүй.
export default function NewsTab({ API_URL }) {
  const [tab, setTab] = useState('pending');
  const [overview, setOverview] = useState(null);
  const [settingsState, setSettingsState] = useState({ settings: null, caps: null, error: '' });
  const [saving, setSaving] = useState(false);
  const [saveState, setSaveState] = useState({ error: '', message: '' });
  const [refreshKey, setRefreshKey] = useState(0);
  const [loadError, setLoadError] = useState('');
  const [fetchError, setFetchError] = useState('');
  const wasFetching = useRef(false);
  const [waiting, setWaiting] = useState(false); // a manual fetch was started and has not been seen finishing yet
  const waitRef = useRef(null);

  const loadOverview = useCallback(async () => {
    try {
      const data = await fetchOverview(API_URL);
      setOverview(data); setLoadError('');
      // The job may finish before the first poll (it is fire-and-forget on the server): settle on lastFetch changing, or after 3 minutes.
      const wait = waitRef.current;
      if (wait && !data.fetching && (data.lastFetch?.at !== wait.baseline || Date.now() - wait.since > 180000)) { waitRef.current = null; setWaiting(false); setRefreshKey(value => value + 1); }
    } catch (err) { setLoadError(errorMessage(err, 'Мэдээний төлөв ачаалж чадсангүй.')); }
  }, [API_URL]);
  const loadSettings = useCallback(async () => {
    try { const data = await fetchSettings(API_URL); setSettingsState({ settings: data.settings, caps: data.capabilities, error: '' }); }
    catch (err) { setSettingsState(prev => ({ ...prev, error: errorMessage(err, 'Тохиргоо ачаалж чадсангүй.') })); }
  }, [API_URL]);

  useEffect(() => { loadOverview(); loadSettings(); }, [loadOverview, loadSettings]);

  // While a manual fetch is running, poll the overview; refresh the lists when it ends.
  const fetching = Boolean(overview?.fetching);
  useEffect(() => {
    if (fetching) wasFetching.current = true;
    else if (wasFetching.current) { wasFetching.current = false; setRefreshKey(value => value + 1); }
    if (!fetching && !waiting) return undefined;
    const timer = setInterval(loadOverview, 3000);
    return () => clearInterval(timer);
  }, [fetching, waiting, loadOverview]);

  const caps = overview?.capabilities || settingsState.caps;
  const counts = overview?.counts || {};
  const items = [
    { id: 'pending', label: 'Хүлээгдэж буй', count: counts.pending ?? 0, dot: '#F3CB55' },
    { id: 'published', label: 'Нийтлэгдсэн', count: counts.published ?? 0, dot: '#34D399' },
    { id: 'rejected', label: 'Татгалзсан', count: counts.rejected ?? 0, dot: '#FF6B86' },
    { id: 'filtered', label: 'Шүүгдсэн (оношилгоо)' },
    { id: 'sources', label: 'Эх сурвалж, сэдэв' },
    { id: 'education', label: 'Боловсролын нийтлэл' },
  ];

  const setSettings = next => { setSettingsState(prev => ({ ...prev, settings: next })); setSaveState({ error: '', message: '' }); };
  const persist = async () => {
    setSaving(true); setSaveState({ error: '', message: '' });
    try {
      const data = await saveSettings(API_URL, settingsState.settings);
      setSettingsState({ settings: data.settings, caps: data.capabilities, error: '' });
      setSaveState({ error: '', message: 'Тохиргоог хадгаллаа.' });
      loadOverview();
    } catch (err) { setSaveState({ error: errorMessage(err, 'Хадгалж чадсангүй.'), message: '' }); }
    finally { setSaving(false); }
  };
  const fetchNow = async () => {
    setFetchError('');
    waitRef.current = { baseline: overview?.lastFetch?.at, since: Date.now() };
    setWaiting(true);
    try { await startFetch(API_URL); await loadOverview(); }
    catch (err) { waitRef.current = null; setWaiting(false); setFetchError(errorMessage(err, 'Татаж эхэлж чадсангүй.')); }
  };
  const refreshAll = () => { loadOverview(); setRefreshKey(value => value + 1); };

  const lastFetch = overview?.lastFetch;
  const settingsReady = Boolean(settingsState.settings);
  const settingsProps = { settings: settingsState.settings, caps, onChange: setSettings, onSave: persist, saving, error: saveState.error, message: saveState.message };

  return <div className="adm-board space-y-4 md:space-y-5" style={{ '--hue': 'var(--sp-gold)' }}>
    <PageHeader hue="gold" icon={Newspaper} eyebrow="Контент" title="Солонго News" description="AI-ээр товчилсон мэдээ, санхүүгийн боловсролын нийтлэл. Та нийтлэх хүртэл сайт дээр гарахгүй."
      count={counts.pending ?? 0} countLabel="хүлээгдэж буй" />
    {loadError && <Notice kind="err">{loadError}</Notice>}
    {fetchError && <Notice kind="err">{fetchError}</Notice>}
    {(fetching || waiting) && <Notice kind="info">Мэдээ татаж байна…</Notice>}
    {!fetching && !waiting && lastFetch?.errorSamples?.length > 0 && <Notice kind="info">Сүүлийн таталтын алдаа: {lastFetch.errorSamples.join(' · ')}</Notice>}
    {!fetching && !waiting && lastFetch && <p className="text-xs text-[var(--adm-ink-3)]">Сүүлийн таталт: {new Date(lastFetch.at).toLocaleString('mn-MN')} · шинэ {lastFetch.created}{lastFetch.errors ? ` · алдаа ${lastFetch.errors}` : ''}</p>}
    {caps && !caps.aiEnabled && <Notice kind="info">OPENAI_API_KEY тохируулаагүй тул AI хураангуй болон автомат хуваарь ажиллахгүй. Хянах, засах, нийтлэх боломж хэвээр.</Notice>}
    <Tabs items={items} value={tab} onChange={setTab} label="Солонго News хэсгүүд" panelId={PANEL_ID} />
    <div id={PANEL_ID} role="tabpanel" className="space-y-4">
      {['pending', 'published', 'rejected', 'filtered'].includes(tab) && <NewsQueue key={tab} apiUrl={API_URL} status={tab} caps={caps} refreshKey={refreshKey} onChanged={refreshAll} />}
      {tab === 'sources' && (settingsReady ? <NewsSourcesPanel {...settingsProps} fetching={fetching || waiting} onFetchNow={fetchNow} /> : <p role="status" className="text-sm text-[var(--adm-ink-2)]">{settingsState.error || 'Ачаалж байна…'}</p>)}
      {tab === 'sources' && <LegacyBlogsCard apiUrl={API_URL} />}
      {tab === 'education' && (settingsReady ? <NewsEducationPanel {...settingsProps} apiUrl={API_URL} onDraftCreated={refreshAll} /> : <p role="status" className="text-sm text-[var(--adm-ink-2)]">{settingsState.error || 'Ачаалж байна…'}</p>)}
    </div>
  </div>;
}

