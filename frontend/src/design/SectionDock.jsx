import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion as Motion, useMotionValue, useReducedMotion, useSpring, useTransform } from 'motion/react';
import { BarChart3, HelpCircle, Home, Info, Landmark, LayoutGrid, ListChecks, Newspaper, Phone } from 'lucide-react';
import { useNews } from '../hooks/useNews';
import { AnimatedIcon } from './icons';
import { useAppContext } from '../context/AppContext';

const ITEMS = [
  { id: 'home', label: 'Нүүр', Icon: Home, motion: 'pop' },
  { id: 'products', label: 'Бүтээгдэхүүн', Icon: LayoutGrid, motion: 'stagger' },
  { id: 'how', label: 'Хэрхэн хүсэлт гаргах вэ', Icon: ListChecks, motion: 'draw' },
  { id: 'about-intro', label: 'Бидний тухай', Icon: Info, motion: 'pop' },
  { id: 'financials', label: 'Санхүүгийн үзүүлэлтүүд', Icon: BarChart3, motion: 'bars' },
  { id: 'governance', label: 'Компанийн засаглал', Icon: Landmark, motion: 'stagger' },
  { id: 'blog', label: 'Мэдээ / Медиа', Icon: Newspaper, motion: 'draw' },
  { id: 'faq', label: 'Түгээмэл асуулт', Icon: HelpCircle, motion: 'wiggle' },
  { id: 'contact', label: 'Холбоо барих', Icon: Phone, motion: 'ring' },
];

function DockItem({ item, mouseY, active, onSelect }) {
  const ref = useRef(null);
  const reduced = useReducedMotion();
  const [hint, setHint] = useState(false);
  const distance = useTransform(mouseY, value => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect || value === Infinity) return 200;
    return value - (rect.top + rect.height / 2);
  });
  const sizeTarget = useTransform(distance, [-110, 0, 110], [40, 54, 40]);
  const size = useSpring(sizeTarget, { stiffness: 320, damping: 24, mass: 0.4 });

  return (
    <Motion.button
      ref={ref}
      type="button"
      onClick={() => onSelect(item.id)}
      onPointerEnter={() => setHint(true)}
      onPointerLeave={() => setHint(false)}
      onFocus={() => setHint(true)}
      onBlur={() => setHint(false)}
      aria-label={item.label}
      aria-current={active ? 'true' : undefined}
      className="sc-dock-item"
      style={reduced ? undefined : { width: size, height: size }}
    >
      {active && <Motion.span layoutId="dock-active" className="absolute inset-0 rounded-[14px] bg-[color:var(--cta)]" transition={{ type: 'spring', stiffness: 380, damping: 32 }} />}
      <AnimatedIcon icon={item.Icon} motion={item.motion} size="md" className={`relative ${active ? 'text-white' : ''}`} />
      <AnimatePresence>
        {hint && (
          <Motion.span
            className="sc-dock-label"
            initial={{ opacity: 0, x: -6, y: '-50%', filter: 'blur(4px)' }}
            animate={{ opacity: 1, x: 0, y: '-50%', filter: 'blur(0px)' }}
            exit={{ opacity: 0, x: -6, y: '-50%' }}
            transition={{ duration: 0.18 }}
          >
            {item.label}
          </Motion.span>
        )}
      </AnimatePresence>
    </Motion.button>
  );
}

/** macOS-style section dock on wide screens: magnifies near the cursor and tracks the section in view. */
export default function SectionDock() {
  const { scrollToSection, navigateTo } = useAppContext();
  const mouseY = useMotionValue(Infinity);
  const [active, setActive] = useState('home');
  const { posts } = useNews();
  const hasNews = posts.length > 0;
  const items = ITEMS;
  const select = id => id === 'blog' ? navigateTo('blog_list') : scrollToSection(id);

  useEffect(() => {
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => { if (entry.isIntersecting) setActive(entry.target.id); });
    }, { rootMargin: '-45% 0px -50% 0px' });
    // Home may still be entering (route transition), so attach once its sections exist.
    let attempts = 0;
    let timer = 0;
    const attach = () => {
      const wanted = ITEMS.filter(item => item.id !== 'blog' || hasNews);
      const nodes = wanted.map(item => document.getElementById(item.id)).filter(Boolean);
      if (nodes.length < wanted.length && attempts < 15) {
        attempts += 1;
        timer = window.setTimeout(attach, 200);
      }
      observer.disconnect();
      nodes.forEach(node => observer.observe(node));
    };
    attach();
    return () => { window.clearTimeout(timer); observer.disconnect(); };
  }, [hasNews]);

  return (
    <Motion.nav
      aria-label="Хэсгүүд"
      className="sc-dock sc-glass"
      style={{ y: '-50%' }}
      initial={{ opacity: 0, x: -16, filter: 'blur(8px)' }}
      animate={{ opacity: 1, x: 0, filter: 'blur(0px)' }}
      transition={{ duration: 0.7, delay: 0.9, ease: [0.22, 1, 0.36, 1] }}
      onPointerMove={event => mouseY.set(event.clientY)}
      onPointerLeave={() => mouseY.set(Infinity)}
    >
      {items.map(item => (
        <DockItem key={item.id} item={item} mouseY={mouseY} active={active === item.id} onSelect={select} />
      ))}
    </Motion.nav>
  );
}
