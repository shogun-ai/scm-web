import { useEffect, useId, useRef } from 'react';
import { LayoutGroup, motion as Motion, useAnimate, useReducedMotion } from 'motion/react';
import { Calculator, ChartNoAxesCombined, Phone } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { EASE_OUT } from './tokens';
import { AnimatedIcon } from './icons';
import './QuickActions.css';

const ACTIONS = [
  { id: 'calculator', label: 'Зээл', name: 'Зээлийн тооцоолуур', Icon: Calculator },
  { id: 'trust_calculator', label: 'Итгэлцэл', name: 'Итгэлцлийн тооцоолуур', Icon: ChartNoAxesCombined },
  { id: 'contact', label: 'Холбоо', name: 'Холбоо барих', Icon: Phone },
];

/** Mount outside PageTransition so the glass rail stays put between public routes. */
export default function QuickActions() {
  const { currentView, navigateTo, scrollToSection } = useAppContext();
  const reduced = useReducedMotion();
  const id = useId();
  const [scope, animate] = useAnimate();
  const lastView = useRef(currentView);

  // Small spring "hop" whenever the page changes, so the rail visibly travels with the user.
  useEffect(() => {
    if (lastView.current === currentView) return;
    lastView.current = currentView;
    if (reduced || !scope.current) return;
    animate(scope.current, { y: [0, -7, 0], scale: [1, 1.035, 1] }, { duration: 0.55, ease: EASE_OUT });
  }, [currentView, reduced, animate, scope]);

  if (['admin', 'login', 'shogun_studio'].includes(currentView)) return null;

  const select = action => {
    if (action === 'contact') scrollToSection('contact');
    else if (action !== currentView) navigateTo(action);
  };

  return (
    <LayoutGroup id={`quick-actions-${id}`}>
      <Motion.nav
        aria-label="Тооцоолуур ба холбоо барих"
        className="sc-quick-actions"
        initial={reduced ? false : { opacity: 0, x: 8 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.4, ease: EASE_OUT }}
      >
        <div ref={scope} className="sc-quick-actions__body">
          {ACTIONS.map(({ id: actionId, label, name, Icon }) => {
            const active = actionId === currentView;
            return (
              <Motion.button
                key={actionId}
                type="button"
                aria-label={name}
                aria-current={active ? 'page' : undefined}
                title={name}
                className={`sc-quick-actions__action${active ? ' is-active' : ''}`}
                onClick={() => select(actionId)}
                whileTap={reduced ? undefined : { scale: 0.96 }}
                transition={{ duration: 0.16 }}
              >
                {active && <Motion.span
                  layoutId="quick-active"
                  className="sc-quick-actions__active"
                  transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 360, damping: 32, mass: 0.7 }}
                  aria-hidden="true"
                />}
                <AnimatedIcon icon={Icon} motion="pop" size={22} stroke={1.65} className="sc-quick-actions__icon" />
                <span className="sc-quick-actions__label">{label}</span>
                <span className="sc-quick-actions__tooltip" aria-hidden="true">{name}</span>
              </Motion.button>
            );
          })}
        </div>
      </Motion.nav>
    </LayoutGroup>
  );
}
