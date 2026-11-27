import { useEffect } from 'react';
import { motion as Motion } from 'motion/react';
import { TiltCard } from '../design/Interactive';
import { EASE_OUT, staggerChild, staggerParent } from '../design/tokens';
import { useAppContext } from '../context/AppContext';

const PromotionDetailPage = () => {
    const { selectedItem } = useAppContext();
    const promotion = selectedItem;

    useEffect(() => { window.scrollTo(0, 0); }, []);
    const widgets = Array.isArray(promotion?.widgets) ? promotion.widgets : [];
    const bg = promotion?.backgroundImageUrl || null;

    return (
        <div className="sc-public-page relative min-h-screen px-4 pb-24 pt-32 md:px-6 md:pt-36">
            <div className="mx-auto max-w-6xl">
                <Motion.div className="sc-on-dark relative grid overflow-hidden rounded-[32px] text-white lg:grid-cols-[1.3fr_0.7fr]"
                    initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease: EASE_OUT }}>
                    <div aria-hidden="true" className="sc-hero-art"><div className="sc-hero-art-pool sc-hero-art-pool-a" /><div className="sc-hero-art-grid" /></div>
                    <div className="relative flex min-h-[320px] flex-col justify-end p-7 md:p-12">
                        <span className="sc-kicker sc-kicker-light mb-5">{promotion?.subtitle || 'Мэдээлэл'}</span>
                        <h1 className="max-w-4xl text-3xl font-semibold leading-[1.08] tracking-[-0.03em] md:text-5xl">{promotion?.title}</h1>
                        {promotion?.excerpt && <p className="mt-6 max-w-3xl text-lg leading-relaxed text-white/80 md:text-xl">{promotion.excerpt}</p>}
                    </div>
                    {bg && (
                        <div className="relative hidden p-4 lg:block">
                            <TiltCard className="relative h-full min-h-[300px] overflow-hidden rounded-[24px] border border-white/15" max={5}>
                                <img src={bg} alt="" className="absolute inset-0 h-full w-full object-cover" />
                            </TiltCard>
                        </div>
                    )}
                </Motion.div>
                <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[1.4fr_0.8fr]">
                    <Motion.article className="sc-glass-strong rounded-[32px] p-6 md:p-10" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.15, ease: EASE_OUT }}>
                        {(promotion?.body || '').split('\n').filter(Boolean).map((para, idx) => (
                            <p key={idx} className="mb-6 text-base leading-8 text-[color:var(--ink-2)] last:mb-0">{para}</p>
                        ))}
                    </Motion.article>
                    <Motion.aside className="space-y-3" variants={staggerParent(0.08, 0.25)} initial="hidden" animate="show">
                        {widgets.map((widget, idx) => (
                            <Motion.div key={idx} variants={staggerChild}>
                                <TiltCard className="sc-glass rounded-[26px] p-6" max={4}>
                                    {widget.meta && <span className="sc-kicker">{widget.meta}</span>}
                                    <h3 className="mb-3 mt-3 text-xl font-semibold tracking-tight text-[color:var(--ink)]">{widget.title}</h3>
                                    <p className={`leading-relaxed ${widget.type === 'stat' ? 'text-3xl font-semibold tracking-[-0.03em] text-[color:var(--accent-ink)]' : 'text-[color:var(--ink-3)]'}`}>{widget.content}</p>
                                </TiltCard>
                            </Motion.div>
                        ))}
                    </Motion.aside>
                </div>
            </div>
        </div>
    );
};

export default PromotionDetailPage;
