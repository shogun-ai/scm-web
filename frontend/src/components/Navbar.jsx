import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, LayoutGroup, motion as Motion, useReducedMotion } from 'motion/react';
import { ArrowUpRight } from 'lucide-react';
import logoColored from '../assets/logo-colored.png';
import { useAppContext } from '../context/AppContext';
import { Magnetic } from '../design/Interactive';
import { EASE_OUT } from '../design/tokens';
import { AnimatedIcon, ChevronIcon, MenuCloseIcon } from '../design/icons';

export default function Navbar() {
  const { navigateTo, scrollToSection, currentView, products, scrolled } = useAppContext();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [openDropdown, setOpenDropdown] = useState(null);
  const [hovered, setHovered] = useState(null);
  const reduced = useReducedMotion();
  const navRef = useRef(null);
  const toggleRef = useRef(null);
  const triggerRefs = useRef({});
  const items = useMemo(() => [
    { name: 'Нүүр', id: 'home' },
    { name: 'Бидний тухай', id: 'about-intro', children: [
      { name: 'Бид хэн бэ?', id: 'about-intro' },
      { name: 'Санхүүгийн үзүүлэлтүүд', id: 'financials' },
      { name: 'Компанийн засаглал', id: 'governance' },
    ] },
    { name: 'Бүтээгдэхүүн', id: 'products', children: [
      ...(Array.isArray(products) ? products : []).map(product => ({ name: product.title, product })),
      // Calculators are no longer featured on home; they stay one tap away here.
      { name: 'Зээлийн тооцоолуур', view: 'calculator' },
      { name: 'Итгэлцлийн тооцоолуур', view: 'trust_calculator' },
    ] },
    { name: 'Мэдээ / Медиа', id: 'blog', view: 'blog_list' },
    { name: 'Холбоо барих', id: 'contact' },
  ], [products]);

  useEffect(() => {
    const outside = event => {
      if (!navRef.current?.contains(event.target)) {
        setOpenDropdown(null);
        setMobileMenuOpen(false);
      }
    };
    const escape = event => {
      if (event.key !== 'Escape') return;
      if (openDropdown) triggerRefs.current[openDropdown]?.focus();
      else if (mobileMenuOpen) toggleRef.current?.focus();
      setOpenDropdown(null);
      setMobileMenuOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [openDropdown, mobileMenuOpen]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const desktop = window.matchMedia('(min-width: 1280px)');
    const containFocus = event => {
      if (event.key !== 'Tab') return;
      const controls = Array.from(navRef.current?.querySelectorAll('button, a[href]') || []).filter(element => element.getClientRects().length > 0);
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    const close = () => { if (desktop.matches) setMobileMenuOpen(false); };
    desktop.addEventListener('change', close);
    document.addEventListener('keydown', containFocus);
    return () => {
      document.body.style.overflow = previous;
      desktop.removeEventListener('change', close);
      document.removeEventListener('keydown', containFocus);
    };
  }, [mobileMenuOpen]);

  const go = item => {
    setMobileMenuOpen(false);
    setOpenDropdown(null);
    if (item.product) navigateTo('product_detail', item.product);
    else if (item.view) navigateTo(item.view);
    else scrollToSection(item.id);
  };
  // /login is a full-screen bridge into the admin console; it carries its own back link.
  if (currentView === 'shogun_studio' || currentView === 'login') return null;

  // Sub-pages light up their parent menu entry in the theme accent (home relies on the section dock).
  const activeId = ['product_detail', 'calculator', 'trust_calculator', 'loan_request', 'trust_request'].includes(currentView) ? 'products'
    : ['governance_detail', 'financials', 'policies'].includes(currentView) ? 'about-intro'
      : ['blog_list', 'news_detail'].includes(currentView) ? 'blog' : null;
  const origin = 'at calc(100% - 34px) -40px';
  const menuReveal = reduced
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } }
    : {
      initial: { opacity: 0, clipPath: `circle(0% ${origin})` },
      animate: { opacity: 1, clipPath: `circle(160% ${origin})`, transition: { duration: 0.6, ease: EASE_OUT } },
      exit: { opacity: 0, clipPath: `circle(0% ${origin})`, transition: { duration: 0.35, ease: [0.55, 0, 1, 0.45] } },
    };
  const item = { hidden: { opacity: 0, y: 14, filter: 'blur(6px)' }, show: { opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: 0.45, ease: EASE_OUT }, transitionEnd: { filter: 'none' } } };

  return (
    <nav ref={navRef} aria-label="Үндсэн цэс" className="sc-public-nav fixed inset-x-0 top-0 z-50 px-3 pt-3 text-[color:var(--ink)] md:px-5 md:pt-4">
      <Motion.div
        className={`sc-nav-pill mx-auto flex h-16 max-w-[1180px] items-center justify-between gap-4 rounded-full pl-5 pr-2.5 ${scrolled || currentView !== 'home' ? 'is-scrolled' : ''}`}
        initial={{ opacity: 0, y: -18, filter: 'blur(10px)' }}
        animate={{ opacity: 1, y: 0, filter: 'blur(0px)', transitionEnd: { filter: 'none' } }}
        transition={{ duration: 0.8, ease: EASE_OUT, delay: 0.1 }}
      >
        <button type="button" onClick={() => go({ view: 'home' })} aria-label="Нүүр хуудас" className="shrink-0 rounded-full">
          <img src={logoColored} alt="Solongo Capital" className="-ml-2 h-12 w-auto max-w-[170px] object-contain md:h-[56px] md:max-w-[190px]" />
        </button>

        <LayoutGroup id="nav">
          <div className="hidden items-center xl:flex" onPointerLeave={() => setHovered(null)}>
            {items.map(entry => <div key={entry.id} className="relative" onBlur={event => {
              if (!event.currentTarget.contains(event.relatedTarget)) {
                setOpenDropdown(previous => previous === entry.id ? null : previous);
                setHovered(previous => previous === entry.id ? null : previous);
              }
            }}>
              <button type="button" ref={element => { triggerRefs.current[entry.id] = element; }}
                onPointerEnter={() => setHovered(entry.id)}
                onFocus={() => setHovered(entry.id)}
                onClick={() => entry.children ? setOpenDropdown(openDropdown === entry.id ? null : entry.id) : go(entry)}
                onKeyDown={event => {
                  if (entry.children && event.key === 'ArrowDown') {
                    event.preventDefault();
                    setOpenDropdown(entry.id);
                    requestAnimationFrame(() => document.getElementById(`nav-${entry.id}`)?.querySelector('button')?.focus());
                  }
                }}
                aria-expanded={entry.children ? openDropdown === entry.id : undefined}
                aria-controls={entry.children ? `nav-${entry.id}` : undefined}
                aria-current={activeId === entry.id ? 'page' : undefined}
                className={`relative flex min-h-11 items-center gap-1.5 rounded-full px-4 text-[0.88rem] font-medium transition-colors hover:text-[color:var(--ink)] ${activeId === entry.id ? 'text-[color:var(--accent-ink)]' : 'text-[color:var(--ink-2)]'}`}>
                {activeId === entry.id && <span aria-hidden="true" className="sc-nav-active absolute inset-0 rounded-full" />}
                {(hovered === entry.id || openDropdown === entry.id) && (
                  <Motion.span layoutId="nav-hover" className="absolute inset-0 rounded-full bg-[rgb(var(--accent-rgb)/0.1)]" transition={{ type: 'spring', stiffness: 420, damping: 34 }} aria-hidden="true" />
                )}
                <span className="relative">{entry.name}</span>
                {entry.children && <ChevronIcon open={openDropdown === entry.id} size="xs" stroke={2} className="relative" />}
              </button>
              <AnimatePresence>
                {entry.children && openDropdown === entry.id && (
                  <Motion.div
                    id={`nav-${entry.id}`}
                    className="sc-glass-strong absolute left-0 top-full mt-3 w-80 origin-top-left rounded-[22px] p-2"
                    initial={{ opacity: 0, y: -8, scale: 0.96, filter: 'blur(8px)' }}
                    animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)', transitionEnd: { filter: 'none' } }}
                    exit={{ opacity: 0, y: -6, scale: 0.97, filter: 'blur(6px)', transition: { duration: 0.16 } }}
                    transition={{ duration: 0.32, ease: EASE_OUT }}
                  >
                    {entry.children.map((child, index) => (
                      <Motion.button
                        type="button"
                        key={index}
                        onClick={() => go(child)}
                        initial={{ opacity: 0, x: -6 }}
                        animate={{ opacity: 1, x: 0, transition: { delay: 0.03 * index, duration: 0.3, ease: EASE_OUT } }}
                        className="group flex w-full items-center justify-between gap-3 rounded-2xl px-4 py-3 text-left text-sm leading-snug text-[color:var(--ink-2)] transition-colors hover:bg-[rgb(var(--accent-rgb)/0.08)] hover:text-[color:var(--accent-ink)]"
                      >
                        {child.name}
                        <AnimatedIcon icon={ArrowUpRight} motion="nudge" dir="ur" size={15} className="opacity-0 transition-opacity duration-300 group-hover:opacity-60 group-focus-visible:opacity-60" />
                      </Motion.button>
                    ))}
                  </Motion.div>
                )}
              </AnimatePresence>
            </div>)}
          </div>
        </LayoutGroup>

        <div className="hidden shrink-0 items-center gap-2 xl:flex">
          <button type="button" onClick={() => go({ view: 'login' })} className="min-h-11 rounded-full px-4 text-sm font-medium text-[color:var(--ink-2)] transition-colors hover:text-[color:var(--ink)]">Нэвтрэх</button>
          <Magnetic strength={0.22}>
            <button type="button" onClick={() => go({ view: 'loan_request' })} className="sc-btn sc-btn-ink !min-h-11">Хүсэлт гаргах <AnimatedIcon icon={ArrowUpRight} motion="nudge" dir="ur" /></button>
          </Magnetic>
        </div>

        <button type="button" ref={toggleRef} onClick={() => { setOpenDropdown(null); setMobileMenuOpen(!mobileMenuOpen); }} aria-label={mobileMenuOpen ? 'Цэс хаах' : 'Цэс нээх'} aria-expanded={mobileMenuOpen} aria-controls="mobile-menu" className="relative grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[color:var(--ink)] text-white xl:hidden">
          <MenuCloseIcon open={mobileMenuOpen} size="lg" />
        </button>
      </Motion.div>

      <AnimatePresence>
        {mobileMenuOpen && (
          <Motion.div id="mobile-menu" key="mobile-menu" {...menuReveal} className="sc-glass-strong fixed inset-x-3 bottom-3 top-[84px] overflow-y-auto overscroll-contain rounded-[28px] px-4 pb-6 pt-4 xl:hidden">
            <Motion.div className="mx-auto max-w-xl" initial="hidden" animate="show" variants={{ hidden: {}, show: { transition: { staggerChildren: 0.045, delayChildren: 0.12 } } }}>
              {items.map(entry => (
                <Motion.div key={entry.id} className="border-b border-[rgb(var(--ink-rgb)/0.08)] py-1.5" variants={item}>
                  <button type="button" onClick={() => go(entry)} className="flex min-h-12 w-full items-center justify-between rounded-2xl px-3 text-left text-[1.35rem] font-semibold tracking-tight text-[color:var(--ink)] hover:bg-white/70">
                    {entry.name}<AnimatedIcon icon={ArrowUpRight} motion="nudge" dir="ur" size="md" className="opacity-40" />
                  </button>
                  {entry.children && <div className="mb-2 ml-3 grid border-l border-[rgb(var(--ink-rgb)/0.1)] pl-3">
                    {entry.children.map((child, index) => <button type="button" key={index} onClick={() => go(child)} className="min-h-11 w-full rounded-xl px-3 py-2 text-left text-[0.95rem] leading-snug text-[color:var(--ink-3)] hover:bg-white/70 hover:text-[color:var(--ink)]">{child.name}</button>)}
                  </div>}
                </Motion.div>
              ))}
              <Motion.div className="mt-6 grid gap-2" variants={item}>
                <button type="button" onClick={() => go({ view: 'loan_request' })} className="sc-btn sc-btn-ink w-full">Хүсэлт гаргах <AnimatedIcon icon={ArrowUpRight} motion="nudge" dir="ur" size="md" /></button>
                <button type="button" onClick={() => go({ view: 'login' })} className="sc-btn sc-btn-ghost w-full">Нэвтрэх</button>
              </Motion.div>
            </Motion.div>
          </Motion.div>
        )}
      </AnimatePresence>
    </nav>
  );
}
