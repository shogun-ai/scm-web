import { useState } from 'react';
import { AnimatePresence, motion as Motion } from 'motion/react';
import { ArrowLeft, ArrowUpRight, Newspaper } from 'lucide-react';
import { TiltCard } from '../design/Interactive';
import { staggerChild, staggerParent } from '../design/tokens';
import { useNews } from '../hooks/useNews';
import { isExternalBlog, getBlogHref } from './blogLinks';
import NewsReader from './NewsReader';

const ART_HUES = ['#D9573F', '#B8743A', '#B25867', '#6E5C8F'];
const dateOf = post => (post.pubDate ? new Date(post.pubDate).toLocaleDateString('mn-MN') : 'Саяхан');

const NewsCardSkeleton = () => (
    <div className="sc-glass rounded-[26px] p-2" aria-hidden="true">
        <div className="h-44 animate-pulse rounded-[20px] bg-[#1a1612]/[0.06]" />
        <div className="space-y-3 p-4">
            <div className="h-3 w-1/4 animate-pulse rounded bg-[#1a1612]/[0.08]" />
            <div className="h-5 w-3/4 animate-pulse rounded bg-[#1a1612]/[0.1]" />
            <div className="h-3 animate-pulse rounded bg-[#1a1612]/[0.06]" />
        </div>
    </div>
);

/** Company news cards (admin-created posts). `embedded` = home section variant without the page header. */
const BlogList = ({ onBack, limit, embedded = false }) => {
    const { status, posts, retry } = useNews();
    const [reading, setReading] = useState(null);
    const containerClass = embedded ? 'w-full' : 'sc-container pb-24 pt-36 md:pt-40';
    const list = limit ? posts.slice(0, limit) : posts;

    const header = !embedded && (
        <div className="mb-10">
            {onBack && (
                <button type="button" onClick={onBack} className="sc-link mb-6 text-[#6b6259]">
                    <ArrowLeft size={16} aria-hidden="true" /> Буцах
                </button>
            )}
            <span className="sc-kicker mb-5">Компанийн мэдээ</span>
            <h1 className="sc-h2 sc-ink-gradient pb-1">Мэдээ, мэдээлэл</h1>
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
                <div role="status" className="sc-glass rounded-[24px] px-6 py-8 text-[#3d362e]"><p>Мэдээ ачааллах боломжгүй байна.</p><button type="button" onClick={retry} className="sc-btn sc-btn-ghost mt-4">Дахин оролдох</button></div>
            ) : list.length === 0 ? (
                <p role="status" className="sc-glass rounded-[24px] px-6 py-8 text-sm text-[#6b6259]">Одоогоор нийтлэгдсэн мэдээ байхгүй байна.</p>
            ) : null}
            <Motion.div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3" variants={staggerParent(0.07)} initial="hidden" whileInView="show" viewport={{ once: true, amount: 0.1 }}>
                {list.map((post, idx) => {
                    const external = isExternalBlog(post);
                    return (
                        <Motion.div key={post._id || idx} variants={staggerChild} className="h-full">
                            <TiltCard as="article" max={4} className="sc-glass group relative flex h-full flex-col rounded-[26px] p-2">
                                <div className="relative h-48 overflow-hidden rounded-[20px] bg-[#1a1612]">
                                    {post.imageUrl ? (
                                        <img src={post.imageUrl} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.04]" />
                                    ) : (
                                        <div className="sc-cf-art h-full w-full" style={{ '--hue': ART_HUES[idx % ART_HUES.length] }}>
                                            <div className="sc-cf-art-beam" />
                                            <Newspaper className="sc-cf-art-icon" strokeWidth={0.9} aria-hidden="true" />
                                        </div>
                                    )}
                                </div>
                                <div className="flex flex-grow flex-col p-4">
                                    <p className="mb-2 text-xs font-medium tabular-nums text-[#6b6259]"><time dateTime={post.pubDate || undefined}>{dateOf(post)}</time></p>
                                    <h3 className="mb-3 line-clamp-3 text-lg font-semibold leading-snug tracking-tight text-[#1a1612]">
                                        {/* One stretched control per card: internal reader for SCM posts, source link otherwise. */}
                                        {external ? (
                                            <a href={getBlogHref(post)} target="_blank" rel="noopener noreferrer" className="outline-none after:absolute after:inset-0 after:rounded-[26px] after:content-[''] focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-[#b5391f]">{post.title}</a>
                                        ) : (
                                            <button type="button" onClick={() => setReading(post)} className="text-left outline-none after:absolute after:inset-0 after:rounded-[26px] after:content-[''] focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-[#b5391f]">{post.title}</button>
                                        )}
                                    </h3>
                                    {post.contentSnippet && <p className="mb-5 line-clamp-3 text-sm leading-relaxed text-[#6b6259]">{post.contentSnippet}</p>}
                                    <span aria-hidden="true" className="mt-auto inline-flex items-center gap-1.5 pt-2 text-sm font-semibold text-[#1a1612] transition-colors group-hover:text-[#b5391f]">
                                        Дэлгэрэнгүй унших <ArrowUpRight size={15} className="transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                                    </span>
                                </div>
                            </TiltCard>
                        </Motion.div>
                    );
                })}
            </Motion.div>
            <AnimatePresence>
                {reading && <NewsReader key={reading._id || reading.title} post={reading} onClose={() => setReading(null)} />}
            </AnimatePresence>
        </div>
    );
};

export default BlogList;
