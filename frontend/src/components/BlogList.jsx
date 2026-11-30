import { useMemo, useState } from 'react';
import { motion as Motion } from 'motion/react';
import { ArrowLeft, ArrowUpRight, GraduationCap, Newspaper } from 'lucide-react';
import { AnimatedIcon } from '../design/icons';
import { TiltCard } from '../design/Interactive';
import { staggerChild, staggerParent } from '../design/tokens';
import { useAppContext } from '../context/AppContext';
import { useNews } from '../hooks/useNews';
import { dateOf } from './newsFormat';

const ART_HUES = ['var(--hue-1)', 'var(--hue-2)', 'var(--hue-3)', 'var(--hue-4)'];

const FILTERS = [
    { id: 'all', label: 'Бүгд' },
    { id: 'news', label: 'Мэдээ' },
    { id: 'education', label: 'Санхүүгийн боловсрол' },
    { id: 'company', label: 'Компанийн мэдээ' },
];

const NewsCardSkeleton = () => (
    <div className="sc-glass rounded-[26px] p-2" aria-hidden="true">
        <div className="h-44 animate-pulse rounded-[20px] bg-[rgb(var(--ink-rgb)/0.06)]" />
        <div className="space-y-3 p-4">
            <div className="h-3 w-1/4 animate-pulse rounded bg-[rgb(var(--ink-rgb)/0.08)]" />
            <div className="h-5 w-3/4 animate-pulse rounded bg-[rgb(var(--ink-rgb)/0.1)]" />
            <div className="h-3 animate-pulse rounded bg-[rgb(var(--ink-rgb)/0.06)]" />
        </div>
    </div>
);

/** News + financial-literacy + company post cards. `embedded` = home section variant without the page header. */
const BlogList = ({ onBack, limit, embedded = false }) => {
    const { status, posts, retry } = useNews();
    const { navigateTo } = useAppContext();
    const [filter, setFilter] = useState('all');
    const containerClass = embedded ? 'w-full' : 'sc-container pb-24 pt-36 md:pt-40';
    const visible = useMemo(() => {
        const filtered = embedded || filter === 'all' ? posts : posts.filter(post => post.type === filter);
        return limit ? filtered.slice(0, limit) : filtered;
    }, [posts, filter, limit, embedded]);
    const present = useMemo(() => new Set(posts.map(post => post.type)), [posts]);

    const header = !embedded && (
        <div className="mb-10">
            {onBack && (
                <button type="button" onClick={onBack} className="sc-link mb-6 text-[color:var(--ink-3)]">
                    <AnimatedIcon icon={ArrowLeft} motion="nudge" dir="l" /> Буцах
                </button>
            )}
            <span className="sc-kicker mb-5">Мэдээ ба боловсрол</span>
            <h1 className="sc-h2 sc-ink-gradient pb-1">Мэдээ, мэдээлэл</h1>
            {posts.length > 0 && present.size > 1 && (
                <div className="mt-6 flex flex-wrap gap-2" role="group" aria-label="Мэдээг төрлөөр шүүх">
                    {FILTERS.filter(item => item.id === 'all' || present.has(item.id)).map(item => (
                        <button key={item.id} type="button" aria-pressed={filter === item.id} onClick={() => setFilter(item.id)}
                            className={`sc-btn min-h-11 ${filter === item.id ? 'sc-btn-ink' : 'sc-btn-ghost'}`}>{item.label}</button>
                    ))}
                </div>
            )}
        </div>
    );

    if (status === 'loading') {
        return (
            <div className={containerClass}>
                {header}
                <p className="sr-only" aria-live="polite">Мэдээ ачааллаж байна...</p>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                    <NewsCardSkeleton />
                    <NewsCardSkeleton />
                    <NewsCardSkeleton />
                </div>
            </div>
        );
    }

    return (
        <div className={containerClass}>
            {header}
            {status === 'error' ? (
                <div role="status" className="sc-glass rounded-[24px] px-6 py-8 text-[color:var(--ink-2)]"><p>Мэдээ ачааллах боломжгүй байна.</p><button type="button" onClick={retry} className="sc-btn sc-btn-ghost mt-4">Дахин оролдох</button></div>
            ) : visible.length === 0 ? (
                <p role="status" className="sc-glass rounded-[24px] px-6 py-8 text-sm text-[color:var(--ink-3)]">Одоогоор нийтлэгдсэн мэдээ байхгүй байна.</p>
            ) : null}
            <Motion.div key={filter} className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3" variants={staggerParent(0.07)} initial="hidden" whileInView="show" viewport={{ once: true, amount: 0.1 }}>
                {visible.map((post, idx) => {
                    const education = post.type === 'education';
                    return (
                        <Motion.div key={post.id || post.slug} variants={staggerChild} className="h-full">
                            <TiltCard as="article" max={4} className="sc-glass sc-ai-host group relative flex h-full flex-col rounded-[26px] p-2">
                                <div className="relative h-48 overflow-hidden rounded-[20px] bg-[color:var(--ink)]">
                                    {post.imageUrl ? (
                                        <img src={post.imageUrl} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-full w-full object-cover transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.04]" />
                                    ) : (
                                        <div className="sc-cf-art h-full w-full" style={{ '--hue': ART_HUES[idx % ART_HUES.length] }}>
                                            <div className="sc-cf-art-beam" />
                                            <AnimatedIcon icon={education ? GraduationCap : Newspaper} className="sc-cf-art-icon" size={24} stroke="art" motion="draw" draw="inview" inViewAmount={0.3} drawDelay={200 + (idx % 3) * 140} />
                                        </div>
                                    )}
                                    {education && <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-white/90 px-3 py-1 text-xs font-semibold text-[color:var(--ink)] shadow-sm"><GraduationCap size={13} aria-hidden="true" />Санхүүгийн боловсрол</span>}
                                    {post.imageUrl && post.imageCredit && <span className="absolute bottom-2 right-2 max-w-[70%] truncate rounded-full bg-black/55 px-2.5 py-0.5 text-[11px] text-white/90">Зураг: {post.imageCredit}</span>}
                                </div>
                                <div className="flex flex-grow flex-col p-4">
                                    <p className="mb-2 flex flex-wrap items-center gap-x-2 text-xs font-medium tabular-nums text-[color:var(--ink-3)]">
                                        <time dateTime={post.publishedAt || undefined}>{dateOf(post.publishedAt)}</time>
                                        {post.category && !education && <span aria-hidden="true">·</span>}
                                        {post.category && !education && <span>{post.category}</span>}
                                    </p>
                                    <h3 className="mb-3 line-clamp-3 text-lg font-semibold leading-snug tracking-tight text-[color:var(--ink)]">
                                        {/* One stretched control per card: opens the article page (/news/:slug). */}
                                        <a href={`/news/${post.slug}`} onClick={event => { if (event.metaKey || event.ctrlKey || event.shiftKey || event.button) return; event.preventDefault(); navigateTo('news_detail', { slug: post.slug }); }}
                                            className="outline-none after:absolute after:inset-0 after:rounded-[26px] after:content-[''] focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-[color:var(--accent-ink)]">{post.title}</a>
                                    </h3>
                                    {post.summary && <p className="mb-4 line-clamp-3 text-sm leading-relaxed text-[color:var(--ink-3)]">{post.summary}</p>}
                                    {post.type === 'news' && post.sourceName && <p className="mb-4 text-xs text-[color:var(--ink-3)]">Эх сурвалж: <span className="font-semibold text-[color:var(--ink-2)]">{post.sourceName}</span></p>}
                                    <span aria-hidden="true" className="mt-auto inline-flex items-center gap-1.5 pt-2 text-sm font-semibold text-[color:var(--ink)] transition-colors group-hover:text-[color:var(--accent-ink)]">
                                        Дэлгэрэнгүй унших <AnimatedIcon icon={ArrowUpRight} motion="nudge" dir="ur" size={15} />
                                    </span>
                                </div>
                            </TiltCard>
                        </Motion.div>
                    );
                })}
            </Motion.div>
        </div>
    );
};

export default BlogList;
