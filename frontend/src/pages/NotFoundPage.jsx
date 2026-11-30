import { useEffect } from 'react';
import { Helmet } from 'react-helmet-async';
import { motion as Motion } from 'motion/react';
import { Home } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { Magnetic } from '../design/Interactive';
import { EASE_OUT } from '../design/tokens';
import RollingNumber from '../design/RollingNumber';

const NotFoundPage = () => {
  const { navigateTo } = useAppContext();

  useEffect(() => { window.scrollTo(0, 0); }, []);

  return (
    <div className="sc-public-page relative flex min-h-screen flex-col items-center justify-center px-4 pb-16 pt-32 text-center md:px-6">
      <Helmet>
        <title>404 — Хуудас олдсонгүй | Solongo Capital</title>
        <meta name="description" content="Таны хайсан хуудас олдсонгүй." />
      </Helmet>

      <Motion.div className="sc-dark sc-dark-surface relative z-10 mx-auto flex w-full max-w-lg flex-col items-center overflow-hidden rounded-[34px] px-8 py-12"
        initial={{ opacity: 0, y: 24, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.8, ease: EASE_OUT }}>
        <div aria-hidden="true" className="sc-hero-art"><div className="sc-hero-art-pool sc-hero-art-pool-a" /><div className="sc-hero-art-grid" /></div>
        <p className="sc-ink-gradient text-8xl font-semibold leading-none tracking-[-0.05em]"><RollingNumber value="404" /></p>
        <span aria-hidden="true" className="my-6 h-1.5 w-1.5 rounded-full bg-[color:var(--accent-soft)] shadow-[0_0_0_6px_rgb(var(--accent-rgb)/0.3)]" />
        <h1 className="text-2xl font-semibold tracking-tight text-[color:var(--ink)] md:text-3xl">Хуудас олдсонгүй</h1>
        <p className="mt-4 text-sm leading-relaxed text-[color:var(--ink-3)] md:text-base">
          Таны хайсан хуудас байхгүй эсвэл нүүлгэгдсэн байна.<br />
          Нүүр хуудас руу буцаж үйлчилгээгээ үргэлжлүүлнэ үү.
        </p>
        <Magnetic strength={0.2} className="mt-8">
          <button type="button" onClick={() => navigateTo('home')} className="sc-btn sc-btn-ink">
            <Home size={17} strokeWidth={1.5} aria-hidden="true" />
            Нүүр хуудас руу буцах
          </button>
        </Magnetic>
      </Motion.div>
    </div>
  );
};

export default NotFoundPage;
