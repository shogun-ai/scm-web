import { motion as Motion } from 'motion/react';
import { EASE_OUT } from '../design/tokens';
import PageHero from '../design/PageHero';

export default function PublicPageShell({ title, description, eyebrow = 'Мэдээлэл', onBack, crumbs, icon, children }) {
  return (
    <div className="sc-public-page min-h-screen pb-24">
      <PageHero eyebrow={eyebrow} title={title} description={description} onBack={onBack} crumbs={crumbs} icon={icon} />
      <Motion.div
        className="mx-auto max-w-6xl px-4 pt-8 md:px-6 md:pt-10"
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.8, delay: 0.35, ease: EASE_OUT }}
      >
        {children}
      </Motion.div>
    </div>
  );
}
