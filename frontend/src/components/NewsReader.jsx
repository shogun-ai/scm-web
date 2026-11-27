import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion as Motion, useReducedMotion } from 'motion/react';
import { X } from 'lucide-react';
import { EASE_OUT } from '../design/tokens';

/**
 * Internal article view for SCM's own posts (title, cover, date, full text).
 * Opens as a glass sheet over the current page — no new route, so routing stays unchanged.
 */
export default function NewsReader({ post, onClose }) {
  const closeRef = useRef(null);
  const reduced = useReducedMotion();
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);
  const paragraphs = String(post?.contentSnippet || '').split(/\n+/).map(part => part.trim()).filter(Boolean);

  useEffect(() => {
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    const onKey = event => {
      if (event.key === 'Escape') onCloseRef.current?.();
      if (event.key === 'Tab') { event.preventDefault(); closeRef.current?.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKey);
      previousFocus?.focus?.();
    };
  }, []);

  if (!post) return null;
  // Portal: the page shell is its own stacking context, so the sheet must live on <body> to sit above the nav.
  return createPortal(
    <Motion.div
      className="fixed inset-0 z-[300] overflow-y-auto overscroll-contain bg-[rgb(var(--ink-rgb)/0.4)] px-3 py-6 backdrop-blur-md md:py-12"
      role="dialog" aria-modal="true" aria-labelledby="news-reader-title"
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}
      onPointerDown={event => { if (event.target === event.currentTarget) onClose(); }}
    >
      <Motion.article
        className="sc-glass-strong relative mx-auto max-w-3xl overflow-hidden rounded-[32px]"
        initial={reduced ? { opacity: 0 } : { opacity: 0, y: 40, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={reduced ? { opacity: 0 } : { opacity: 0, y: 24, scale: 0.98 }}
        transition={{ duration: 0.55, ease: EASE_OUT }}
      >
        <button ref={closeRef} type="button" onClick={onClose} aria-label="Хаах" className="sc-icon-btn absolute right-4 top-4 z-10 bg-white/90"><X size={18} aria-hidden="true" /></button>
        {post.imageUrl && <img src={post.imageUrl} alt="" className="aspect-[16/8] w-full object-cover" />}
        <div className="p-6 md:p-10">
          <p className="sc-kicker mb-4">
            <time dateTime={post.pubDate || undefined}>{post.pubDate ? new Date(post.pubDate).toLocaleDateString('mn-MN') : 'Саяхан'}</time>
          </p>
          <h2 id="news-reader-title" className="text-3xl font-semibold leading-tight tracking-[-0.03em] text-[color:var(--ink)] md:text-4xl">{post.title}</h2>
          <div className="mt-6 space-y-5">
            {paragraphs.map((paragraph, index) => <p key={index} className="text-base leading-8 text-[color:var(--ink-2)]">{paragraph}</p>)}
          </div>
        </div>
      </Motion.article>
    </Motion.div>,
    document.body,
  );
}
