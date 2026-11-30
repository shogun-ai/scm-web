import { useEffect, useState } from 'react';
import { Helmet } from 'react-helmet-async';
import { motion as Motion } from 'motion/react';
import { ArrowLeft, ArrowUpRight, GraduationCap, Info } from 'lucide-react';
import { AnimatedIcon } from '../design/icons';
import { EASE_OUT } from '../design/tokens';
import { useAppContext } from '../context/AppContext';
import { fetchNewsDetail } from '../hooks/useNews';
import { dateOf, isHeadingLine, paragraphsOf, typeLabel } from '../components/newsFormat';

// /news/:slug — one published item. Every field is rendered as text (no HTML injection); the only link out is the source article.
const NewsDetailPage = () => {
    const { selectedItem, navigateTo } = useAppContext();
    const slug = selectedItem?.slug || '';
    const [state, setState] = useState({ slug: '', status: 'loading', item: null });
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        let alive = true;
        window.scrollTo(0, 0);
        fetchNewsDetail(slug).then(result => { if (alive) setState({ slug, status: result.status, item: result.item || null }); });
        return () => { alive = false; };
    }, [slug, attempt]);

    const loading = state.slug !== slug || state.status === 'loading';
    const item = !loading && state.status === 'done' ? state.item : null;
    const education = item?.type === 'education';
    const back = (
        <button type="button" onClick={() => navigateTo('blog_list')} className="sc-link mb-6 text-[color:var(--ink-3)]">
            <AnimatedIcon icon={ArrowLeft} motion="nudge" dir="l" /> Бүх мэдээ
        </button>
    );

    return (
        <div className="sc-public-page relative min-h-screen px-4 pb-24 pt-32 md:px-6 md:pt-36">
            <div className="mx-auto max-w-3xl">
                {back}
                {loading && (
                    <div className="sc-glass-strong rounded-[32px] p-6 md:p-10" aria-busy="true">
                        <p className="sr-only" role="status">Мэдээ ачааллаж байна...</p>
                        <div className="h-4 w-1/4 animate-pulse rounded bg-[rgb(var(--ink-rgb)/0.08)]" />
                        <div className="mt-5 h-9 w-5/6 animate-pulse rounded bg-[rgb(var(--ink-rgb)/0.1)]" />
                        <div className="mt-8 space-y-3"><div className="h-4 animate-pulse rounded bg-[rgb(var(--ink-rgb)/0.06)]" /><div className="h-4 animate-pulse rounded bg-[rgb(var(--ink-rgb)/0.06)]" /><div className="h-4 w-2/3 animate-pulse rounded bg-[rgb(var(--ink-rgb)/0.06)]" /></div>
                    </div>
                )}
                {!loading && state.status === 'notfound' && (
                    <div role="status" className="sc-glass rounded-[24px] px-6 py-8 text-[color:var(--ink-2)]"><p className="font-semibold">Мэдээ олдсонгүй.</p><p className="mt-1 text-sm text-[color:var(--ink-3)]">Энэ мэдээ устгагдсан эсвэл нийтлэгдээгүй байж магадгүй.</p></div>
                )}
                {!loading && state.status === 'error' && (
                    <div role="status" className="sc-glass rounded-[24px] px-6 py-8 text-[color:var(--ink-2)]"><p>Мэдээ ачааллах боломжгүй байна.</p><button type="button" onClick={() => { setState({ slug: '', status: 'loading', item: null }); setAttempt(value => value + 1); }} className="sc-btn sc-btn-ghost mt-4">Дахин оролдох</button></div>
                )}
                {item && (
                    <Motion.article className="sc-glass-strong relative overflow-hidden rounded-[32px]" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease: EASE_OUT }}>
                        <Helmet>
                            <title>{`${item.title} — Солонго Капитал`}</title>
                            <meta name="description" content={item.summary.slice(0, 200)} />
                            {item.type === 'news' && <meta name="robots" content="index,follow" />}
                        </Helmet>
                        {item.imageUrl && (
                            <figure className="relative">
                                <img src={item.imageUrl} alt="" referrerPolicy="no-referrer" className="aspect-[16/8] w-full object-cover" />
                                {item.imageCredit && <figcaption className="absolute bottom-3 right-3 rounded-full bg-black/55 px-3 py-1 text-xs text-white/90">Зураг: {item.imageCredit}</figcaption>}
                            </figure>
                        )}
                        <div className="p-6 md:p-10">
                            <p className="sc-kicker mb-4">
                                {education && <GraduationCap size={14} aria-hidden="true" />}
                                {typeLabel(item)}
                            </p>
                            <h1 className="text-3xl font-semibold leading-tight tracking-[-0.03em] text-[color:var(--ink)] md:text-4xl">{item.title}</h1>
                            <p className="mt-4 flex flex-wrap items-center gap-x-2 text-sm tabular-nums text-[color:var(--ink-3)]">
                                <time dateTime={item.publishedAt || undefined}>{dateOf(item.publishedAt)}</time>
                                {item.category && !education && <><span aria-hidden="true">·</span><span>{item.category}</span></>}
                            </p>
                            <p className="mt-6 text-lg leading-8 text-[color:var(--ink-2)]">{item.summary}</p>
                            {education && item.body && (
                                <div className="mt-6 space-y-5">
                                    {paragraphsOf(item.body).map((line, index) => (isHeadingLine(line)
                                        ? <h2 key={index} className="pt-3 text-xl font-semibold tracking-tight text-[color:var(--ink)]">{line}</h2>
                                        : <p key={index} className="text-base leading-8 text-[color:var(--ink-2)]">{line}</p>))}
                                </div>
                            )}
                            {item.type === 'company' && item.body && item.body !== item.summary && (
                                <div className="mt-6 space-y-5">{paragraphsOf(item.body).map((line, index) => <p key={index} className="text-base leading-8 text-[color:var(--ink-2)]">{line}</p>)}</div>
                            )}
                            {item.type === 'news' && (
                                <div className="mt-8 rounded-[20px] border border-[color:var(--hairline-strong)] bg-white/50 p-5">
                                    <p className="text-sm leading-relaxed text-[color:var(--ink-3)]">Энэхүү хураангуйг Солонго Капитал эх нийтлэлд тулгуурлан өөрийн үгээр бэлтгэсэн болно. Бүрэн мэдээллийг эх сурвалжаас уншина уу.</p>
                                    {item.sourceUrl ? (
                                        <a href={item.sourceUrl} target="_blank" rel="noopener noreferrer nofollow" className="sc-btn sc-btn-ink mt-4 inline-flex">
                                            Эх сурвалж: {item.sourceName || 'эх нийтлэл'} — эх нийтлэлийг унших <AnimatedIcon icon={ArrowUpRight} motion="nudge" dir="ur" />
                                        </a>
                                    ) : item.sourceName && <p className="mt-3 text-sm font-semibold text-[color:var(--ink-2)]">Эх сурвалж: {item.sourceName}</p>}
                                </div>
                            )}
                            {education && item.disclaimer && (
                                <p className="mt-8 flex gap-3 rounded-[20px] border border-[color:var(--hairline-strong)] bg-white/50 p-5 text-sm leading-relaxed text-[color:var(--ink-3)]"><Info size={18} className="mt-0.5 shrink-0" aria-hidden="true" />{item.disclaimer}</p>
                            )}
                        </div>
                    </Motion.article>
                )}
            </div>
        </div>
    );
};

export default NewsDetailPage;
