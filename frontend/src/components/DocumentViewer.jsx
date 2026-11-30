import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, ExternalLink, FileWarning, Loader2, X } from 'lucide-react';

const FOCUSABLE = 'a[href],button:not([disabled]),[tabindex]:not([tabindex="-1"])';
const MAX_BYTES = 60 * 1024 * 1024;

let pdfjsPromise;
const loadPdfjs = () => {
  if (!pdfjsPromise) {
    pdfjsPromise = Promise.all([
      import('pdfjs-dist/build/pdf.mjs'),
      import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    ]).then(([lib, worker]) => {
      lib.GlobalWorkerOptions.workerSrc = worker.default;
      return lib;
    });
    pdfjsPromise.catch(() => { pdfjsPromise = null; });
  }
  return pdfjsPromise;
};

const sniff = bytes => {
  const head = String.fromCharCode(...bytes.slice(0, 8));
  if (head.startsWith('%PDF')) return { kind: 'pdf', mime: 'application/pdf', ext: 'pdf' };
  if (bytes[0] === 0x89 && head.slice(1, 4) === 'PNG') return { kind: 'image', mime: 'image/png', ext: 'png' };
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return { kind: 'image', mime: 'image/jpeg', ext: 'jpg' };
  if (head.startsWith('RIFF') && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP') return { kind: 'image', mime: 'image/webp', ext: 'webp' };
  return { kind: 'other', mime: 'application/octet-stream', ext: 'bin' };
};

function PdfPage({ pdf, pageNumber, width, ratio }) {
  const holder = useRef(null);
  const canvas = useRef(null);
  const [visible, setVisible] = useState(pageNumber === 1 || typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    const node = holder.current;
    if (!node || visible) return undefined;
    const observer = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) setVisible(true); }, { rootMargin: '600px 0px' });
    observer.observe(node);
    return () => observer.disconnect();
  }, [visible]);
  useEffect(() => {
    if (!visible || !width) return undefined;
    let task;
    let dead = false;
    pdf.getPage(pageNumber).then(page => {
      if (dead || !canvas.current) return;
      const base = page.getViewport({ scale: 1 });
      const scale = width / base.width;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const viewport = page.getViewport({ scale: scale * dpr });
      const el = canvas.current;
      el.width = Math.floor(viewport.width);
      el.height = Math.floor(viewport.height);
      el.style.width = `${Math.floor(viewport.width / dpr)}px`;
      el.style.height = `${Math.floor(viewport.height / dpr)}px`;
      task = page.render({ canvas: el, canvasContext: el.getContext('2d'), viewport });
      task.promise.catch(() => {});
    }).catch(() => {});
    return () => { dead = true; if (task) task.cancel(); };
  }, [pdf, pageNumber, visible, width]);
  return <div ref={holder} className="mx-auto mb-3 overflow-hidden rounded-md bg-white shadow-[0_10px_30px_-12px_rgb(var(--shadow-rgb)/0.55)]" style={{ width, minHeight: visible ? undefined : width * ratio }}>
    <canvas ref={canvas} aria-label={`${pageNumber}-р хуудас`} className="block" />
  </div>;
}

export default function DocumentViewer({ url, title, onClose }) {
  const dialog = useRef(null);
  const body = useRef(null);
  const closeBtn = useRef(null);
  const onCloseRef = useRef(onClose);
  const [state, setState] = useState('loading');
  const [media, setMedia] = useState(null);
  const [pdf, setPdf] = useState(null);
  const [width, setWidth] = useState(0);
  const [ratio, setRatio] = useState(1.414);

  useEffect(() => { onCloseRef.current = onClose; });

  // Scroll lock, focus return, Esc and focus trap.
  useEffect(() => {
    const opener = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeBtn.current?.focus();
    const onKey = event => {
      if (event.key === 'Escape') { event.preventDefault(); onCloseRef.current(); return; }
      if (event.key !== 'Tab' || !dialog.current) return;
      const items = [...dialog.current.querySelectorAll(FOCUSABLE)];
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && (document.activeElement === first || !dialog.current.contains(document.activeElement))) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.body.style.overflow = previousOverflow;
      if (opener && typeof opener.focus === 'function') opener.focus();
    };
  }, []);

  // Fetch the file and render it in-page (the storage host forces Content-Disposition: attachment).
  useEffect(() => {
    const controller = new AbortController();
    let objectUrl = '';
    let task;
    (async () => {
      try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) throw new Error('http');
        const buffer = await response.arrayBuffer();
        if (buffer.byteLength > MAX_BYTES) throw new Error('size');
        const type = sniff(new Uint8Array(buffer, 0, Math.min(16, buffer.byteLength)));
        const blob = new Blob([buffer], { type: type.mime });
        objectUrl = URL.createObjectURL(blob);
        setMedia({ ...type, objectUrl });
        if (type.kind === 'pdf') {
          const lib = await loadPdfjs();
          if (controller.signal.aborted) return;
          task = lib.getDocument({ data: new Uint8Array(buffer.slice(0)) });
          const doc = await task.promise;
          if (controller.signal.aborted) return;
          const first = await doc.getPage(1);
          const view = first.getViewport({ scale: 1 });
          setRatio(view.height / view.width);
          setPdf(doc);
        }
        setState('ready');
      } catch (err) {
        if (err?.name !== 'AbortError' && !controller.signal.aborted) setState('error');
      }
    })();
    return () => {
      controller.abort();
      if (task) task.destroy().catch(() => {});
      if (objectUrl) setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
    };
  }, [url]);

  const measure = useCallback(node => {
    body.current = node;
    if (node) setWidth(Math.max(240, Math.min(980, node.clientWidth - 24)));
  }, []);
  useEffect(() => {
    const onResize = () => { if (body.current) setWidth(Math.max(240, Math.min(980, body.current.clientWidth - 24))); };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const safeName = `${(title || 'document').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 120) || 'document'}.${media?.ext || 'pdf'}`;
  const btn = 'inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 text-sm font-semibold text-white backdrop-blur transition hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white';

  return createPortal(
    <div ref={dialog} role="dialog" aria-modal="true" aria-label={title || 'Баримт бичиг харах'} className="fixed inset-0 z-[2147483000] flex flex-col" style={{ background: 'rgb(var(--surface-dark-rgb) / 0.97)', backdropFilter: 'blur(8px)' }}>
      <div className="flex flex-wrap items-center gap-2 border-b border-white/10 px-3 py-2 text-white md:px-6" style={{ paddingTop: 'max(0.5rem, env(safe-area-inset-top))' }}>
        <h2 className="min-w-0 flex-1 truncate text-sm font-semibold md:text-base">{title || 'Баримт бичиг'}</h2>
        {media && <a href={media.objectUrl} download={safeName} className={btn}><Download size={16} aria-hidden="true" /> Татах</a>}
        <a href={url} target="_blank" rel="noopener noreferrer" className={`${btn} hidden sm:inline-flex`}><ExternalLink size={16} aria-hidden="true" /> Шинэ цонх</a>
        <button ref={closeBtn} type="button" onClick={onClose} className={btn}><X size={18} aria-hidden="true" /> Хаах</button>
      </div>
      <div ref={measure} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4" style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
        {state === 'loading' && <p role="status" className="flex items-center justify-center gap-2 py-24 text-white/80"><Loader2 size={20} className="animate-spin" aria-hidden="true" /> Баримт ачаалж байна...</p>}
        {state === 'error' && <div role="alert" className="mx-auto max-w-md py-20 text-center text-white"><FileWarning size={36} className="mx-auto mb-3 opacity-80" aria-hidden="true" /><p className="font-semibold">Баримтыг энд харуулж чадсангүй.</p><p className="mt-1 text-sm text-white/70">Шинэ цонхонд нээх эсвэл татаж аван үзнэ үү.</p><a href={url} target="_blank" rel="noopener noreferrer" className={`${btn} mt-5`}><ExternalLink size={16} aria-hidden="true" /> Шинэ цонхонд нээх</a></div>}
        {state === 'ready' && media?.kind === 'pdf' && pdf && width > 0 && Array.from({ length: pdf.numPages }, (_, i) => <PdfPage key={i + 1} pdf={pdf} pageNumber={i + 1} width={width} ratio={ratio} />)}
        {state === 'ready' && media?.kind === 'image' && <img src={media.objectUrl} alt={title || 'Баримт'} className="mx-auto max-h-full max-w-full rounded-md bg-white" />}
        {state === 'ready' && media?.kind === 'other' && <div className="mx-auto max-w-md py-20 text-center text-white"><FileWarning size={36} className="mx-auto mb-3 opacity-80" aria-hidden="true" /><p className="font-semibold">Энэ төрлийн файлыг урьдчилан харах боломжгүй.</p><p className="mt-1 text-sm text-white/70">Дээрх «Татах» товчоор татаж авна уу.</p></div>}
      </div>
    </div>,
    document.body,
  );
}
