import { ArrowLeft } from 'lucide-react';
import { AnimatedIcon } from '../design/icons';
import { motion as Motion } from 'motion/react';
import { EASE_OUT } from '../design/tokens';

export default function PublicPageShell({ title, description, eyebrow = 'Мэдээлэл', onBack, children }) {
  return (
    <div className="sc-public-page min-h-screen pb-24">
      <header className="px-4 pb-8 pt-36 md:px-6 md:pt-40">
        <Motion.div
          className="mx-auto max-w-6xl"
          initial="hidden"
          animate="show"
          variants={{ hidden: {}, show: { transition: { staggerChildren: 0.08, delayChildren: 0.15 } } }}
        >
          {onBack && (
            <Motion.button variants={rise} type="button" onClick={onBack} className="sc-link mb-6 !min-h-11 text-[color:var(--ink-3)]">
              <AnimatedIcon icon={ArrowLeft} motion="nudge" dir="l" /> Нүүр хуудас
            </Motion.button>
          )}
          <Motion.p variants={rise} className="sc-kicker mb-5">{eyebrow}</Motion.p>
          <Motion.h1 variants={rise} className="sc-h2 sc-ink-gradient max-w-4xl pb-1">{title}</Motion.h1>
          {description && <Motion.p variants={rise} className="sc-lead mt-5 max-w-3xl text-base md:text-lg">{description}</Motion.p>}
        </Motion.div>
      </header>
      <Motion.div
        className="mx-auto max-w-6xl px-4 py-6 md:px-6"
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.8, delay: 0.35, ease: EASE_OUT }}
      >
        {children}
      </Motion.div>
    </div>
  );
}

const rise = {
  hidden: { opacity: 0, y: 16, filter: 'blur(8px)' },
  show: { opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: 0.7, ease: EASE_OUT }, transitionEnd: { filter: 'none' } },
};
