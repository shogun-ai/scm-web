import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Crop, Eye, EyeOff, Minus, Plus, RotateCcw, X } from 'lucide-react';
import Button from '../../ui/Button';
import {
  CARD_ASPECT, MAX_ZOOM, MIN_ZOOM, OUTPUT_LONG_SIDE, PAN_STEP, ZOOM_STEP,
  clampOffset, coverScale, cropRect, outputSize, zoomAt,
} from '../../../../utils/cropMath.mjs';

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';
const FRAME_CLASS = 'relative touch-none select-none overflow-hidden rounded-[28px] bg-black/60 outline-none ring-1 ring-white/20 focus-visible:ring-2 focus-visible:ring-[var(--hue)]';
const ORIGIN = { x: 0, y: 0 };
const EXPORT_ERROR = 'Зургийг экспортлох боломжгүй (серверээс уншихыг зөвшөөрөөгүй). Зургийг шинээр оруулж (Зураг товч) дахин тайрна уу.';
const LOAD_URL_ERROR = 'Одоогийн зургийг тайрах боломжгүй байна (серверээс уншихыг зөвшөөрөөгүй). Зургийг шинээр оруулж (Зураг товч) дахин тайрна уу.';

const dist = ([a, b]) => Math.hypot(a.x - b.x, a.y - b.y) || 1;
const toBlob = (canvas, type, quality) => new Promise((resolve, reject) => {
  try { canvas.toBlob(blob => resolve(blob), type, quality); } catch (error) { reject(error); }
});

function frameSize() {
  const vw = typeof window === 'undefined' ? 1024 : window.innerWidth;
  const vh = typeof window === 'undefined' ? 800 : window.innerHeight;
  const width = Math.max(150, Math.min(300, vw - 96, (vh - 330) * CARD_ASPECT));
  return { fw: Math.round(width), fh: Math.round(width / CARD_ASPECT) };
}

// Mirrors the public card: icon tile top-left, glass title panel along the bottom.
function CardHint({ title, large }) {
  return <div aria-hidden="true" className="pointer-events-none absolute inset-0" data-testid={large ? 'crop-hint' : undefined}>
    <span className="absolute rounded-[30%] border border-white/35 bg-white/20" style={large ? { left: 14, top: 14, width: 40, height: 40 } : { left: 6, top: 6, width: 18, height: 18 }} />
    <div className="absolute border border-white/25 bg-gradient-to-br from-white/20 to-white/[0.07] backdrop-blur-md" style={large ? { left: 12, right: 12, bottom: 12, padding: '14px 14px 12px', borderRadius: 20 } : { left: 5, right: 5, bottom: 5, padding: '7px 7px 6px', borderRadius: 9 }}>
      <p className={`truncate font-semibold text-white ${large ? 'text-[17px]' : 'text-[8px]'}`}>{title || 'Бүтээгдэхүүний нэр'}</p>
      <div className="mt-1 rounded-full bg-white/30" style={{ height: large ? 6 : 3, width: '70%' }} />
    </div>
  </div>;
}

// Modal cropper for product card images. Aspect is locked to the public carousel card (1 : 1.36).
// source: { file?: File, url?: string }. onConfirm(file) uploads the crop and may throw; onOriginal(file) uploads uncropped.
export default function ImageCropModal({ source, productTitle, onCancel, onConfirm, onOriginal }) {
  const titleId = useId();
  const dialogRef = useRef(null);
  const frameRef = useRef(null);
  const imgRef = useRef(null);
  const pointers = useRef(new Map());
  const gesture = useRef(null);
  const { fw, fh } = useMemo(frameSize, []);
  const [src, setSrc] = useState('');
  const [nat, setNat] = useState(null);
  const [view, setView] = useState({ zoom: 1, offset: ORIGIN });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showHint, setShowHint] = useState(true);
  const [dragging, setDragging] = useState(false);

  // Blob URL for a chosen file; CORS-enabled request for an already uploaded URL.
  useEffect(() => {
    let objectUrl = '';
    let cancelled = false;
    const img = new Image();
    if (source.file) objectUrl = URL.createObjectURL(source.file); else img.crossOrigin = 'anonymous';
    const url = objectUrl || source.url;
    img.onload = () => { if (!cancelled) { setSrc(url); setNat({ iw: img.naturalWidth, ih: img.naturalHeight }); } };
    img.onerror = () => { if (!cancelled) setError(source.file ? 'Зургийг уншиж чадсангүй. Өөр файл сонгоно уу.' : LOAD_URL_ERROR); };
    img.src = url;
    return () => { cancelled = true; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [source]);

  const geo = useMemo(() => (nat ? { ...nat, fw, fh } : null), [nat, fw, fh]);
  const zoomTo = useCallback((next, anchor = ORIGIN) => { if (geo) setView(v => zoomAt({ ...geo, zoom: v.zoom, offset: v.offset }, next, anchor)); }, [geo]);
  const panBy = useCallback((dx, dy) => { if (geo) setView(v => ({ zoom: v.zoom, offset: clampOffset({ x: v.offset.x + dx, y: v.offset.y + dy }, { ...geo, zoom: v.zoom }) })); }, [geo]);
  const reset = () => setView({ zoom: 1, offset: ORIGIN });

  // Wheel zoom needs a non-passive listener to stop the page from scrolling.
  useEffect(() => {
    const el = frameRef.current;
    if (!el || !geo) return undefined;
    const onWheel = event => {
      event.preventDefault();
      const rect = el.getBoundingClientRect();
      const anchor = { x: event.clientX - rect.left - fw / 2, y: event.clientY - rect.top - fh / 2 };
      setView(v => zoomAt({ ...geo, zoom: v.zoom, offset: v.offset }, v.zoom * Math.exp(-event.deltaY * 0.0015), anchor));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [geo, fw, fh]);

  const onPointerDown = event => {
    if (!geo || busy) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    gesture.current = pointers.current.size === 2 ? { pinch: dist([...pointers.current.values()]), zoom: view.zoom } : null;
    setDragging(true);
  };
  const onPointerMove = event => {
    const prev = pointers.current.get(event.pointerId);
    if (!prev || !geo) return;
    const next = { x: event.clientX, y: event.clientY };
    pointers.current.set(event.pointerId, next);
    if (pointers.current.size >= 2 && gesture.current) {
      const pts = [...pointers.current.values()];
      const rect = frameRef.current.getBoundingClientRect();
      const anchor = { x: (pts[0].x + pts[1].x) / 2 - rect.left - fw / 2, y: (pts[0].y + pts[1].y) / 2 - rect.top - fh / 2 };
      const { pinch, zoom } = gesture.current;
      setView(v => zoomAt({ ...geo, zoom: v.zoom, offset: v.offset }, zoom * (dist(pts) / pinch), anchor));
    } else if (pointers.current.size === 1) {
      panBy(next.x - prev.x, next.y - prev.y);
    }
  };
  const onPointerUp = event => {
    pointers.current.delete(event.pointerId);
    gesture.current = null;
    if (pointers.current.size === 0) setDragging(false);
  };

  const onFrameKey = event => {
    const step = event.shiftKey ? PAN_STEP * 3 : PAN_STEP;
    const moves = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (moves[event.key]) { event.preventDefault(); panBy(...moves[event.key]); }
  };

  // Dialog-level keys: Esc cancels, +/- zoom, 0 resets, Tab is trapped inside the dialog.
  const onDialogKey = event => {
    if (event.key === 'Escape') { event.stopPropagation(); event.preventDefault(); if (!busy) onCancel(); return; }
    if (event.key === 'Tab') {
      const items = [...dialogRef.current.querySelectorAll(FOCUSABLE)];
      if (items.length === 0) { event.preventDefault(); return; }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || active === dialogRef.current)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && active === last) { event.preventDefault(); first.focus(); }
      return;
    }
    if (!geo || busy) return;
    if (event.key === '+' || event.key === '=') { event.preventDefault(); zoomTo(view.zoom + ZOOM_STEP); }
    else if (event.key === '-' || event.key === '_') { event.preventDefault(); zoomTo(view.zoom - ZOOM_STEP); }
    else if (event.key === '0') { event.preventDefault(); reset(); }
  };

  useEffect(() => {
    const previous = document.activeElement;
    dialogRef.current?.focus();
    return () => previous?.focus?.();
  }, []);
  useEffect(() => { if (nat) frameRef.current?.focus(); }, [nat]);

  const confirm = async () => {
    if (!geo || busy) return;
    setBusy(true);
    setError('');
    let file;
    try {
      const rect = cropRect({ ...geo, zoom: view.zoom, offset: view.offset });
      const { width, height } = outputSize(CARD_ASPECT, rect, OUTPUT_LONG_SIDE);
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, width, height);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(imgRef.current, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, width, height);
      let blob = await toBlob(canvas, 'image/webp', 0.85);
      if (!blob || blob.type !== 'image/webp') blob = await toBlob(canvas, 'image/jpeg', 0.85);
      if (!blob) throw new Error('empty');
      const base = (source.file?.name || 'product-card').replace(/\.[^.]+$/, '').replace(/[^\w.-]+/g, '_').slice(0, 60) || 'product-card';
      file = new File([blob], `${base}-card.${blob.type === 'image/jpeg' ? 'jpg' : 'webp'}`, { type: blob.type });
    } catch {
      setError(EXPORT_ERROR); // tainted canvas (no CORS) or encode failure
      setBusy(false);
      return;
    }
    try { await onConfirm(file); } catch { setError('Upload алдаа. Дахин оролдоно уу.'); setBusy(false); }
  };
  const original = async () => {
    setBusy(true);
    setError('');
    try { await onOriginal(source.file); } catch { setError('Upload алдаа. Дахин оролдоно уу.'); setBusy(false); }
  };

  const zoomPct = Math.round(view.zoom * 100);
  const layer = k => {
    if (!geo) return undefined;
    const scale = coverScale(geo.iw, geo.ih, fw, fh) * view.zoom * k;
    const w = geo.iw * scale;
    const h = geo.ih * scale;
    return { width: w, height: h, maxWidth: 'none', left: 0, top: 0, transform: `translate(${(fw / 2 + view.offset.x) * k - w / 2}px, ${(fh / 2 + view.offset.y) * k - h / 2}px)` };
  };
  const pw = 128;
  const pk = pw / fw;
  const stepBtn = 'grid h-10 w-10 shrink-0 place-items-center rounded-xl text-[#C5CEDC] ring-1 ring-white/10 hover:bg-white/[0.08] hover:text-white disabled:opacity-40';

  return createPortal(
    <div className="adm-drawer-overlay fixed inset-0 z-[70] grid place-items-center overflow-y-auto p-3 sm:p-4" style={{ '--hue': 'var(--sp-amber)' }}
      onMouseDown={event => { if (event.target === event.currentTarget && !busy) onCancel(); }}>
      <div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titleId} onKeyDown={onDialogKey}
        className="adm-drawer adm-modal w-full max-w-[720px] rounded-3xl p-4 outline-none sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 id={titleId} className="flex items-center gap-2 text-lg font-bold text-white"><Crop size={18} aria-hidden="true" />Зураг тайрах</h3>
            <p className="mt-1 text-sm text-[#C5CEDC]">Нийтийн сайтын карусел картын харьцаа 1 : 1.36. Чирж зөөж, томруулж тааруулна.</p>
          </div>
          <button type="button" onClick={onCancel} disabled={busy} aria-label="Хаах (Esc)" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-[#C5CEDC] hover:bg-white/[0.08] hover:text-white"><X size={18} aria-hidden="true" /></button>
        </div>

        <div className="mt-4 flex flex-col items-center gap-5 sm:flex-row sm:items-start sm:justify-center">
          <div ref={frameRef} data-testid="crop-frame" tabIndex={0} role="group"
            aria-label="Тайралтын талбар. Сумаар зөөх, + ба - товчоор томруулах, 0 дарж анхны байдалд оруулах"
            className={`${FRAME_CLASS} shrink-0 ${dragging ? 'cursor-grabbing' : 'cursor-grab'}`} style={{ width: fw, height: fh }}
            onKeyDown={onFrameKey} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
            {src && <img ref={imgRef} src={src} alt="" draggable="false" crossOrigin={source.file ? undefined : 'anonymous'} className="pointer-events-none absolute" style={layer(1)} />}
            {!src && !error && <p className="grid h-full place-items-center text-sm text-[#C5CEDC]">Ачаалж байна…</p>}
            {src && <span aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-[28px]" style={{ backgroundImage: 'linear-gradient(rgba(255,255,255,.18) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.18) 1px,transparent 1px)', backgroundSize: `${fw / 3}px ${fh / 3}px` }} />}
            {src && showHint && <CardHint title={productTitle} large />}
          </div>

          <div className="flex w-full max-w-[300px] flex-col gap-4 sm:w-[200px]">
            <div>
              <p className="adm-label mb-2">Картын урьдчилсан харагдац</p>
              <div className="relative overflow-hidden rounded-[18px] bg-black/60 ring-1 ring-white/20" style={{ width: pw, height: Math.round(fh * pk) }} data-testid="crop-preview" aria-hidden="true">
                {src && <img src={src} alt="" draggable="false" className="pointer-events-none absolute" style={layer(pk)} />}
                {src && <CardHint title={productTitle} />}
              </div>
            </div>
            <div>
              <div className="mb-2 flex items-baseline justify-between gap-2"><label htmlFor={`${titleId}-zoom`} className="adm-label">Томруулалт</label><span aria-hidden="true" data-testid="crop-zoom-pct" className="text-xs tabular-nums text-[#C5CEDC]">{zoomPct}%</span></div>
              <div className="flex items-center gap-2">
                <button type="button" aria-label="Жижигрүүлэх (-)" disabled={!geo || busy} onClick={() => zoomTo(view.zoom - ZOOM_STEP)} className={stepBtn}><Minus size={16} aria-hidden="true" /></button>
                <input id={`${titleId}-zoom`} type="range" min={MIN_ZOOM} max={MAX_ZOOM} step="0.01" value={view.zoom} disabled={!geo || busy}
                  onChange={event => zoomTo(Number(event.target.value))} aria-valuetext={`${zoomPct}%`} className="min-w-0 flex-1 accent-[var(--hue)]" />
                <button type="button" aria-label="Томруулах (+)" disabled={!geo || busy} onClick={() => zoomTo(view.zoom + ZOOM_STEP)} className={stepBtn}><Plus size={16} aria-hidden="true" /></button>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" icon={<RotateCcw size={15} aria-hidden="true" />} disabled={!geo || busy} onClick={reset}>Анхны</Button>
              <Button variant="secondary" icon={showHint ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />} aria-pressed={showHint} onClick={() => setShowHint(s => !s)}>Гарчгийн хавтан</Button>
            </div>
            <p className="text-xs leading-relaxed text-[var(--adm-ink-3)]">Товчлуур: сум - зөөх (Shift - хурдан), + / - - томруулах, 0 - анхны, Esc - болих.</p>
          </div>
        </div>

        <div aria-live="polite">{error && <p role="alert" className="adm-note adm-note--err mt-4">{error}</p>}</div>

        <div className="mt-5 flex flex-wrap justify-end gap-2">
          {source.file && <Button variant="secondary" disabled={busy} onClick={original} className="sm:mr-auto">Тайрахгүйгээр оруулах</Button>}
          <Button variant="secondary" disabled={busy} onClick={onCancel}>Болих</Button>
          <Button busy={busy} disabled={!geo || busy} onClick={confirm} icon={<Crop size={16} aria-hidden="true" />}>{busy ? 'Хадгалж байна...' : 'Тайрч оруулах'}</Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
