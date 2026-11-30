import { ChevronLeft } from 'lucide-react';
import { AnimatedIcon } from '../design/icons';
import { motion as Motion } from 'motion/react';

export default function BackButton({ onClick, currentView }) {
  if (currentView === 'home') return null;

  return (
    <Motion.button
      type="button"
      onClick={onClick}
      initial={{ opacity: 0, x: -12 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.5, delay: 0.2, ease: [0.22, 1, 0.36, 1] }}
      className="sc-glass group fixed left-3 top-[92px] z-40 flex min-h-11 items-center gap-1.5 rounded-full pl-3 pr-4 text-sm font-semibold text-[color:var(--ink)] transition-colors hover:bg-white md:left-6 md:top-24"
    >
      <AnimatedIcon icon={ChevronLeft} motion="step" dir="l" stroke={2.2} />
      Нүүр
    </Motion.button>
  );
}
