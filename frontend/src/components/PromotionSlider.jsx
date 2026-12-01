import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion as Motion } from 'motion/react';
import { ArrowRight, ChevronLeft, ChevronRight, Calculator, MoveUpRight, TrendingUp } from 'lucide-react';
import { AnimatedIcon, PlayPauseIcon } from '../design/icons';
import { requestSafetyNotices } from '../safetyNoticesApi';
import { normalizeHeroSlideArt, normalizeHeroSliderInterval } from '../../../shared/heroSliderConfig.js';
import SafetyNotices from './SafetyNotices';
import GamblingWarning from './GamblingWarning';
import { Magnetic, TiltCard } from '../design/Interactive';
import { EASE_OUT } from '../design/tokens';
import { INTRO_EVENT, introWillPlay, isIntroHolding, isIntroOpen } from '../design/intro/introState';
import HeroLineArt from '../design/HeroLineArt';
import HeroTreeArt from '../design/HeroTreeArt';

const HERO_VIDEO = '/media/hero.mp4';

const word = {
  hidden: { opacity: 0, y: '0.35em', filter: 'blur(12px)' },
  show: { opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: 0.9, ease: EASE_OUT }, transitionEnd: { filter: 'none' } },
};
const rise = {
  hidden: { opacity: 0, y: 18, filter: 'blur(10px)' },
  show: { opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: 0.8, ease: EASE_OUT }, transitionEnd: { filter: 'none' } },
};
const words = text => String(text || '').split(/\s+/).filter(Boolean);

/** Generated hero art: graphite field, two ember light pools, a slow light sweep and a masked dot grid. */
function HeroArt() {
  return (
    <div aria-hidden="true" className="sc-hero-art">
      <div className="sc-hero-art-pool sc-hero-art-pool-a" />
      <div className="sc-hero-art-pool sc-hero-art-pool-b" />
      <div className="sc-hero-art-sweep" />
      <div className="sc-hero-art-grid" />
      <svg className="sc-hero-art-arc" viewBox="0 0 1200 800" preserveAspectRatio="none">
        <defs>
          <linearGradient id="sc-arc" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="var(--accent-soft)" stopOpacity="0" />
            <stop offset="0.55" stopColor="var(--accent-soft)" stopOpacity="0.55" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d="M-40 690 C 260 640, 520 560, 760 380 S 1120 120, 1260 60" fill="none" stroke="url(#sc-arc)" strokeWidth="1.2" />
        <path d="M-40 740 C 300 700, 560 640, 800 470 S 1140 230, 1260 170" fill="none" stroke="url(#sc-arc)" strokeWidth="0.8" opacity="0.6" />
      </svg>
    </div>
  );
}

function HeroVideo({ reducedMotion }) {
  const ref = useRef(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    if (reducedMotion) video.pause();
    else video.play?.().catch(() => {});
  }, [reducedMotion, ready]);
  if (failed) return null;
  return (
    <video
      ref={ref}
      className="sc-hero-media transition-opacity duration-1000"
      style={{ opacity: ready ? 1 : 0 }}
      src={HERO_VIDEO}
      muted
      loop
      playsInline
      autoPlay={!reducedMotion}
      preload="metadata"
      aria-hidden="true"
      tabIndex={-1}
      onLoadedData={() => setReady(true)}
      onError={() => setFailed(true)}
    />
  );
}

export default function PromotionSlider({ promotions, homeSlide, intervalSeconds = 15, onOpen, onProducts, onRequest, onCalculator, onTrustCalculator, onContact, initialSlideKind = 'home' }) {
    const [notices, setNotices] = useState([]);
    const [posterLinks, setPosterLinks] = useState({ safety: '', gambling: '' });
    const [active, setActive] = useState(0);
    const [hovered, setHovered] = useState(false);
    const [focused, setFocused] = useState(false);
    const [paused, setPaused] = useState(false);
    const [heroHeight, setHeroHeight] = useState(0);
    const sliderRef = useRef(null);
    const [hidden, setHidden] = useState(() => document.hidden);
    const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    // While the opening intro plays, hold the hero copy under the curtain and do not autoplay.
    const [introHold, setIntroHold] = useState(introWillPlay);
    const [introOpen, setIntroOpen] = useState(introWillPlay);
    const safePromotions = Array.isArray(promotions) ? promotions.filter(item => item && typeof item === 'object') : [];
    const slides = [homeSlide, ...(notices.length ? [{ kind: 'safety' }] : []), { kind: 'gambling-warning' }, ...safePromotions];
    const activeIndex = active < slides.length ? active : 0;
    const current = slides[activeIndex];
    const duration = normalizeHeroSliderInterval(intervalSeconds);
    const autoplayOn = slides.length > 1 && duration > 0 && !reducedMotion;
    const autoplayRunning = autoplayOn && !paused && !hovered && !focused && !hidden && !introOpen;

    useEffect(() => {
        if (current?.kind !== 'home' || !sliderRef.current) return;
        const measure = () => setHeroHeight(sliderRef.current?.getBoundingClientRect().height || 0);
        const observer = new ResizeObserver(measure);
        observer.observe(sliderRef.current);
        return () => observer.disconnect();
    }, [current?.kind]);

    useEffect(() => {
        const controller = new AbortController();
        let mounted = true;
        const timeout = window.setTimeout(() => controller.abort(), 15000);
        requestSafetyNotices({ signal: controller.signal })
            .then(data => {
                if (!mounted) return;
                const published = data.notices.filter(item => item.isPublished);
                setNotices(published);
                setPosterLinks(data.posterLinks);
                if (initialSlideKind === 'safety' && published.length) setActive(1);
            })
            .catch(() => { /* Optional notices must not interrupt the homepage. */ })
            .finally(() => window.clearTimeout(timeout));
        return () => {
            mounted = false;
            window.clearTimeout(timeout);
            controller.abort();
        };
    }, [initialSlideKind]);

    useEffect(() => {
        const media = window.matchMedia('(prefers-reduced-motion: reduce)');
        const onMotionChange = event => setReducedMotion(event.matches);
        const onVisibilityChange = () => setHidden(document.hidden);
        const onIntro = () => { setIntroHold(isIntroHolding()); setIntroOpen(isIntroOpen()); };
        window.addEventListener(INTRO_EVENT, onIntro);
        media.addEventListener('change', onMotionChange);
        document.addEventListener('visibilitychange', onVisibilityChange);
        return () => {
            window.removeEventListener(INTRO_EVENT, onIntro);
            media.removeEventListener('change', onMotionChange);
            document.removeEventListener('visibilitychange', onVisibilityChange);
        };
    }, []);

    useEffect(() => {
        if (slides.length <= 1 || duration === 0 || paused || hovered || focused || hidden || reducedMotion || introOpen) return undefined;
        const timer = window.setTimeout(() => setActive((activeIndex + 1) % slides.length), duration * 1000);
        return () => window.clearTimeout(timer);
    }, [activeIndex, slides.length, duration, paused, hovered, focused, hidden, reducedMotion, introOpen]);

    const go = direction => setActive((activeIndex + direction + slides.length) % slides.length);
    const slideKey = current?._id || current?.slug || current?.kind || activeIndex;
    const fade = reducedMotion
        ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } }
        : {
            initial: { opacity: 0, filter: 'blur(14px)', scale: 1.015 },
            animate: { opacity: 1, filter: 'blur(0px)', scale: 1, transition: { duration: 0.75, ease: EASE_OUT }, transitionEnd: { filter: 'none' } },
            exit: { opacity: 0, filter: 'blur(10px)', scale: 0.99, transition: { duration: 0.35, ease: [0.55, 0, 1, 0.45] } },
        };

    return (
        <div
            ref={sliderRef}
            className="sc-hero-frame outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[color:var(--accent-soft)]"
            style={current?.kind !== 'home' ? { height: heroHeight || 'clamp(640px, 94svh, 920px)' } : undefined}
            role="region"
            aria-roledescription="слайд"
            aria-label="Нүүр хуудасны мэдээлэл"
            tabIndex={0}
            onKeyDown={(event) => {
                if (event.target !== event.currentTarget) return;
                if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                    event.preventDefault();
                    go(event.key === 'ArrowLeft' ? -1 : 1);
                }
            }}
            onMouseEnter={() => setHovered(true)}
            onMouseLeave={() => setHovered(false)}
            onFocusCapture={() => setFocused(true)}
            onBlurCapture={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
            }}
            data-active-slide={current?.kind || 'promotion'}
        >
            <HeroArt />
            <AnimatePresence initial={false}>
                {current?.kind === 'home' && (
                    <Motion.div key="hero-video" className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.8 }}>
                        <HeroVideo reducedMotion={reducedMotion} />
                    </Motion.div>
                )}
            </AnimatePresence>
            <div className="sc-hero-wash" />

            <AnimatePresence mode="wait" initial={false}>
                <Motion.div key={slideKey} className={current?.kind === 'home' ? 'relative z-10' : 'absolute inset-0 z-10'} {...fade}>
                    {current?.kind === 'gambling-warning' ? (
                        <GamblingWarning posterUrl={posterLinks.gambling} />
                    ) : current?.kind === 'safety' ? (
                        <SafetyNotices notices={notices} posterUrl={posterLinks.safety} />
                    ) : current?.kind === 'home' ? (
                        <HomeSlide slide={current} hold={introHold} artPlaying={!introOpen && !paused && !hidden} reducedMotion={reducedMotion} onProducts={onProducts} onRequest={onRequest} onContact={onContact} onCalculator={onCalculator} onTrustCalculator={onTrustCalculator} />
                    ) : (
                        <PromoSlide slide={current} onOpen={onOpen} artPlaying={!introOpen && !paused && !hidden} />
                    )}
                </Motion.div>
            </AnimatePresence>

            {slides.length > 1 && (
                <>
                <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 z-[15] h-28 bg-gradient-to-t from-[var(--surface-dark)] via-[rgb(var(--surface-dark-rgb)/0.8)] to-transparent md:h-24" />
                <div className="absolute bottom-4 left-4 z-20 flex items-center gap-2 text-white md:bottom-6 md:left-auto md:right-28">
                    <div className="sc-glass-dark flex items-center gap-1.5 rounded-full p-1.5 pl-4">
                        <span className="mr-1 whitespace-nowrap text-xs font-semibold tabular-nums text-white/85" aria-live="off">{String(activeIndex + 1).padStart(2, '0')} / {String(slides.length).padStart(2, '0')}</span>
                        {autoplayOn && (
                            <span className="sc-hero-progress mr-2 hidden w-16 sm:block" aria-hidden="true">
                                <span key={`${activeIndex}-${slides.length}`} className={`is-running ${autoplayRunning ? '' : 'is-paused'}`} style={{ animationDuration: `${duration}s` }} />
                            </span>
                        )}
                        <button type="button" onClick={() => go(-1)} className="sc-icon-btn sc-icon-btn-dark" aria-label="Өмнөх слайд"><AnimatedIcon icon={ChevronLeft} motion="step" dir="l" size="md" /></button>
                        <button type="button" onClick={() => go(1)} className="sc-icon-btn sc-icon-btn-dark" aria-label="Дараах слайд"><AnimatedIcon icon={ChevronRight} motion="step" dir="r" size="md" /></button>
                        {duration > 0 && !reducedMotion && <button type="button" onClick={() => setPaused(value => !value)} className="sc-icon-btn sc-icon-btn-dark" aria-label={paused ? 'Слайдын автомат шилжилтийг үргэлжлүүлэх' : 'Слайдын автомат шилжилтийг түр зогсоох'} aria-pressed={paused}><PlayPauseIcon playing={!paused} size={15} stroke={2} /></button>}
                    </div>
                </div>
                </>
            )}
        </div>
    );
}

const HERO_POINTS = ['Хурдан шийдэл', 'Ил тод нөхцөл', 'Найдвартай түнш'];

function HomeSlideBody({ slide, onProducts, onRequest, onContact, onCalculator, onTrustCalculator, animated, hold = false, artPlaying = true }) {
    const Wrap = animated ? Motion.div : 'div';
    const Word = animated ? Motion.span : 'span';
    const Item = animated ? Motion.div : 'div';
    const v = variants => (animated ? { variants } : {});
    return (
        <div className={`sc-hero-layout mx-auto grid max-w-[1200px] items-center gap-10 px-5 pb-28 pt-32 text-white sm:px-8 lg:gap-14 lg:px-12 lg:pt-36 ${onCalculator || onTrustCalculator ? 'lg:grid-cols-[1.35fr_0.85fr]' : 'sc-hero-layout-art'}`}>
            <Wrap {...(animated ? { initial: 'hidden', animate: hold ? 'hidden' : 'show', variants: { hidden: {}, show: { transition: { staggerChildren: 0.06, delayChildren: 0.25 } } } } : {})} className="sc-hero-copy min-w-0">
                <Item {...v(rise)} className="mb-7"><span className="sc-glass-dark sc-kicker sc-kicker-light rounded-full px-4 py-2">ТАНЫ САНХҮҮГИЙН ТҮНШ</span></Item>
                <h1 className={`sc-hero-title font-semibold ${onCalculator || onTrustCalculator ? '' : 'max-w-4xl lg:text-[6rem]'}`}>
                    <span className="block">{words(slide.line1).map((part, index) => <Word key={`a${index}`} {...v(word)} className="mr-[0.22em] inline-block">{part}</Word>)}</span>
                    <span className="block">
                        {words(slide.highlight).map((part, index) => <Word key={`b${index}`} {...v(word)} className="sc-ember-text mr-[0.22em] inline-block pb-[0.08em]">{part}</Word>)}
                        {words(slide.line2).map((part, index) => <Word key={`c${index}`} {...v(word)} className="mr-[0.22em] inline-block">{part}</Word>)}
                    </span>
                </h1>
                <Item {...v(rise)}><p className="mt-7 max-w-xl text-base leading-[1.75] text-white/80 md:text-lg">{slide.description}</p></Item>
                <Item {...v(rise)} className="mt-9 flex flex-wrap items-center gap-3">
                    {onRequest ? (
                        <>
                            <Magnetic strength={0.25}>
                                <button type="button" onClick={onRequest} className="sc-btn sc-btn-light !min-h-[54px] !px-7 text-[0.95rem]">Зээл хүсэх<AnimatedIcon icon={ArrowRight} motion="nudge" dir="r" size="md" /></button>
                            </Magnetic>
                            <Magnetic strength={0.2}>
                                <button type="button" onClick={onProducts} className="sc-btn sc-btn-glass-dark !min-h-[54px]">{slide.button}<AnimatedIcon icon={MoveUpRight} motion="nudge" dir="ur" /></button>
                            </Magnetic>
                        </>
                    ) : (
                        <>
                            <Magnetic strength={0.25}>
                                <button type="button" onClick={onProducts} className="sc-btn sc-btn-light">{slide.button}<AnimatedIcon icon={ArrowRight} motion="nudge" dir="r" size="md" /></button>
                            </Magnetic>
                            <Magnetic strength={0.2}>
                                <button type="button" onClick={onContact || (() => document.getElementById('contact')?.scrollIntoView({ behavior: 'smooth' }))} className="sc-btn sc-btn-glass-dark">Холбоо барих<AnimatedIcon icon={MoveUpRight} motion="nudge" dir="ur" /></button>
                            </Magnetic>
                        </>
                    )}
                </Item>
                <Item {...v(rise)}>
                    <ul className="mt-10 flex flex-wrap gap-2">
                        {HERO_POINTS.map(label => (
                            <li key={label} className="flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-3.5 py-2 text-xs font-medium text-white/85">
                                <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-[color:var(--accent-soft)]" />{label}
                            </li>
                        ))}
                    </ul>
                </Item>
            </Wrap>
            {!onCalculator && !onTrustCalculator && (
                <Item className="sc-hero-line-art-slot" {...(animated ? { initial: { opacity: 0, y: 12 }, animate: hold ? { opacity: 0, y: 12 } : { opacity: 1, y: 0 }, transition: { duration: 1.4, delay: 0.45, ease: EASE_OUT } } : {})}>
                    <HeroLineArt playing={artPlaying && !hold && animated} />
                </Item>
            )}
            {(onCalculator || onTrustCalculator) && (
                <Item {...(animated ? { initial: { opacity: 0, y: 30, filter: 'blur(14px)' }, animate: hold ? { opacity: 0, y: 30, filter: 'blur(14px)' } : { opacity: 1, y: 0, filter: 'blur(0px)', transitionEnd: { filter: 'none' } }, transition: { duration: 1, delay: 0.55, ease: EASE_OUT } } : {})}>
                    <TiltCard as="aside" className="sc-glass-dark rounded-[28px] p-6 md:p-7" max={5}>
                        <div className="mb-5 flex items-center justify-between">
                            <span className="grid h-11 w-11 place-items-center rounded-[14px] border border-white/15 bg-white/10"><AnimatedIcon icon={TrendingUp} size="lg" stroke="tile" draw="inview" drawDelay={700} /></span>
                            <svg aria-hidden="true" viewBox="0 0 120 36" className="h-9 w-28 text-[color:var(--accent-soft)]">
                                <path className="sc-spark" d="M2 30 C 22 28, 30 22, 44 22 S 66 10, 80 12 S 104 4, 118 3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                            </svg>
                        </div>
                        <p className="sc-kicker sc-kicker-light mb-3">ТООЦООЛЛОО ХИЙНЭ ҮҮ</p>
                        <h2 className="text-2xl font-semibold leading-snug tracking-tight">Зээлийн нөхцөлөө<br className="hidden lg:block" /> урьдчилан тооцоол</h2>
                        <p className="mb-6 mt-3 text-sm leading-relaxed text-white/75">Сарын төлбөр, нийт зардал болон бодит өртгийг шалгаарай.</p>
                        {onCalculator && <button type="button" onClick={onCalculator} className="group flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl bg-white px-5 text-left text-sm font-semibold text-[color:var(--ink)] transition-colors hover:bg-[color:var(--accent-wash)]"><span className="flex items-center gap-3"><AnimatedIcon icon={Calculator} motion="stagger" size="md" stroke={1.5} />Зээлийн тооцоолуур</span><AnimatedIcon icon={MoveUpRight} motion="nudge" dir="ur" /></button>}
                        {onTrustCalculator && <button type="button" onClick={onTrustCalculator} className="group mt-2 flex min-h-14 w-full items-center gap-3 rounded-2xl border border-white/15 px-5 text-left text-sm font-medium text-white transition-colors hover:bg-white/10"><AnimatedIcon icon={Calculator} motion="stagger" size="md" stroke={1.5} />Итгэлцлийн тооцоолуур<AnimatedIcon icon={MoveUpRight} motion="nudge" dir="ur" className="ml-auto" /></button>}
                    </TiltCard>
                </Item>
            )}
        </div>
    );
}

function HomeSlide({ reducedMotion, ...props }) {
    return <HomeSlideBody {...props} animated={!reducedMotion} />;
}

// Local preview only: `?art=tree` shows the art on the bond slide without touching CMS data.
const DEV_SLIDE_ART = import.meta.env.DEV && typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('art') : null;
const slideArt = slide => {
    if (DEV_SLIDE_ART && /bond|бонд/i.test(`${slide.slug || ''} ${slide.title || ''}`)) return normalizeHeroSlideArt(DEV_SLIDE_ART);
    return normalizeHeroSlideArt(slide.art);
};

function PromoSlide({ slide, onOpen, artPlaying = true }) {
    const art = slideArt(slide);
    return (
        <div className="h-full overflow-y-auto overflow-x-hidden">
            <div className="sc-promo-layout mx-auto grid min-h-full w-full max-w-[1200px] items-center gap-10 px-6 pb-28 pt-28 sm:px-10 lg:grid-cols-[1.2fr_0.8fr] lg:px-12">
                <div className="sc-promo-copy max-w-3xl text-white">
                    <span className="sc-kicker sc-kicker-light mb-6">{slide.subtitle || 'Шинэ мэдээ'}</span>
                    <h1 className="text-4xl font-semibold leading-[1.05] tracking-[-0.035em] md:text-6xl">{slide.title}</h1>
                    {slide.excerpt && <p className="mt-6 max-w-2xl text-lg leading-relaxed text-white/80 md:text-xl">{slide.excerpt}</p>}
                    <Magnetic strength={0.22} className="mt-9">
                        <button type="button" onClick={() => onOpen(slide)} className="sc-btn sc-btn-light">{slide.ctaLabel || 'Дэлгэрэнгүй'} <AnimatedIcon icon={ArrowRight} motion="nudge" dir="r" /></button>
                    </Magnetic>
                </div>
                {art === 'tree' ? (
                    <div className="sc-promo-art-slot"><HeroTreeArt playing={artPlaying} /></div>
                ) : slide.backgroundImageUrl && (
                    <TiltCard className="relative hidden aspect-[4/5] w-full max-w-sm justify-self-end overflow-hidden rounded-[32px] border border-white/15 shadow-[0_40px_80px_-30px_rgba(0,0,0,0.7)] lg:block" max={7}>
                        <img src={slide.backgroundImageUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent" />
                    </TiltCard>
                )}
            </div>
        </div>
    );
}
