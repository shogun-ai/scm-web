import { motion as Motion } from 'motion/react';
import { ArrowLeft } from 'lucide-react';
import { AnimatedIcon } from './icons';
import { EASE_OUT } from './tokens';

const rise = {
  hidden: { opacity: 0, y: 16, filter: 'blur(8px)' },
  show: { opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: 0.7, ease: EASE_OUT }, transitionEnd: { filter: 'none' } },
};

/**
 * Sub-page header band: a framed dark surface in the active theme (same art as the home hero),
 * so every page opens on the theme colour. Content inside is .sc-dark (tokens flip to light-on-dark).
 *
 * crumbs: [{ label, onClick? }] — last item is the current page.
 */
export default function PageHero({ eyebrow, title, description, icon: Icon, onBack, backLabel = 'Нүүр хуудас', backDisabled = false, crumbs, children, width = 'max-w-6xl' }) {
  return (
    <header className="sc-page-hero sc-dark">
      <div className="sc-page-hero-frame">
        <div aria-hidden="true" className="sc-hero-art">
          <div className="sc-hero-art-pool sc-hero-art-pool-a" />
          <div className="sc-hero-art-pool sc-hero-art-pool-b" />
          <div className="sc-hero-art-grid" />
        </div>
        <Motion.div
          className={`relative mx-auto ${width} px-5 md:px-8`}
          initial="hidden"
          animate="show"
          variants={{ hidden: {}, show: { transition: { staggerChildren: 0.08, delayChildren: 0.12 } } }}
        >
          {crumbs?.length ? (
            <Motion.nav variants={rise} aria-label="Байршил" className="mb-5">
              <ol className="sc-crumbs">
                {crumbs.map((crumb, index) => {
                  const last = index === crumbs.length - 1;
                  return (
                    <li key={`${crumb.label}-${index}`} className="flex items-center gap-1.5">
                      {last
                        ? <span aria-current="page">{crumb.label}</span>
                        : <><button type="button" onClick={crumb.onClick}>{crumb.label}</button><span aria-hidden="true" className="sc-crumb-sep">/</span></>}
                    </li>
                  );
                })}
              </ol>
            </Motion.nav>
          ) : onBack ? (
            <Motion.button variants={rise} type="button" onClick={onBack} disabled={backDisabled} className="sc-link mb-5 !flex !min-h-11 w-fit text-[color:var(--ink-3)] hover:!text-white disabled:opacity-50">
              <AnimatedIcon icon={ArrowLeft} motion="nudge" dir="l" /> {backLabel}
            </Motion.button>
          ) : null}
          {eyebrow && <Motion.p variants={rise} className="sc-kicker mb-5">{eyebrow}</Motion.p>}
          <Motion.h1 variants={rise} className="sc-page-hero-title sc-ink-gradient flex max-w-4xl flex-wrap items-center gap-x-4 gap-y-3 pb-1">
            {Icon && <span aria-hidden="true" className="sc-tile grid h-14 w-14 shrink-0 place-items-center rounded-[17px]"><AnimatedIcon icon={Icon} size="xl" stroke="tile" draw="inview" drawDelay={300} /></span>}
            <span className="min-w-0">{title}</span>
          </Motion.h1>
          {description && <Motion.p variants={rise} className="sc-lead mt-5 max-w-2xl text-base md:text-lg">{description}</Motion.p>}
          {children && <Motion.div variants={rise} className="mt-7">{children}</Motion.div>}
        </Motion.div>
      </div>
    </header>
  );
}
