import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowCounterClockwise,
  ArrowUpRight,
  ArrowsOut,
  Check,
  Copy,
  Crop,
  EyeSlash,
  Highlighter,
  PencilSimple,
  Square,
  TextT,
  X,
} from '@phosphor-icons/react';

import { pinfoldApi } from '@/shared/api/pinfold';

type Tool = 'arrow' | 'rect' | 'pen' | 'highlighter' | 'blur' | 'text';

interface Point {
  x: number;
  y: number;
}

interface SelectionRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

type Annotation =
  | { type: 'arrow'; color: string; start: Point; end: Point }
  | { type: 'rect'; color: string; start: Point; end: Point }
  | { type: 'pen'; color: string; points: Point[] }
  | { type: 'highlighter'; color: string; points: Point[] }
  | { type: 'blur'; start: Point; end: Point }
  | { type: 'text'; color: string; pos: Point; text: string };

const COLORS = [
  { hex: '#ef4444', label: 'Kırmızı' },
  { hex: '#f59e0b', label: 'Sarı' },
  { hex: '#22c55e', label: 'Yeşil' },
  { hex: '#3b82f6', label: 'Mavi' },
  { hex: '#18181b', label: 'Siyah' },
];

function normalizeRect(a: Point, b: Point): SelectionRect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
}

function drawArrow(
  ctx: CanvasRenderingContext2D,
  start: Point,
  end: Point,
  color: string,
  scale: number,
) {
  const headLen = 14 * scale;
  const angle = Math.atan2(end.y - start.y, end.x - start.x);
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 3 * scale;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(start.x, start.y);
  ctx.lineTo(end.x, end.y);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(end.x, end.y);
  ctx.lineTo(
    end.x - headLen * Math.cos(angle - Math.PI / 6),
    end.y - headLen * Math.sin(angle - Math.PI / 6),
  );
  ctx.lineTo(
    end.x - headLen * Math.cos(angle + Math.PI / 6),
    end.y - headLen * Math.sin(angle + Math.PI / 6),
  );
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawPixelatedBlur(
  ctx: CanvasRenderingContext2D,
  sourceImg: HTMLImageElement,
  start: Point,
  end: Point,
  imgScaleX: number,
  imgScaleY: number,
  offsetX: number,
  offsetY: number,
) {
  const rect = normalizeRect(start, end);
  if (rect.w < 4 || rect.h < 4) return;

  const blockSize = Math.max(8, Math.round(12 * ((imgScaleX + imgScaleY) / 2)));
  const sx = (rect.x + offsetX) * imgScaleX;
  const sy = (rect.y + offsetY) * imgScaleY;
  const sw = rect.w * imgScaleX;
  const sh = rect.h * imgScaleY;

  const tinyW = Math.max(1, Math.round(sw / blockSize));
  const tinyH = Math.max(1, Math.round(sh / blockSize));
  const temp = document.createElement('canvas');
  temp.width = tinyW;
  temp.height = tinyH;
  const tctx = temp.getContext('2d');
  if (!tctx) return;

  tctx.drawImage(sourceImg, sx, sy, sw, sh, 0, 0, tinyW, tinyH);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(temp, 0, 0, tinyW, tinyH, rect.x, rect.y, rect.w, rect.h);
  ctx.restore();
}

function renderAnnotation(
  ctx: CanvasRenderingContext2D,
  ann: Annotation,
  sourceImg: HTMLImageElement,
  scale: number,
  imgScaleX: number,
  imgScaleY: number,
  offsetX: number,
  offsetY: number,
) {
  if (ann.type === 'arrow') {
    drawArrow(ctx, ann.start, ann.end, ann.color, scale);
  } else if (ann.type === 'rect') {
    const r = normalizeRect(ann.start, ann.end);
    ctx.save();
    ctx.strokeStyle = ann.color;
    ctx.lineWidth = 3 * scale;
    ctx.strokeRect(r.x, r.y, r.w, r.h);
    ctx.restore();
  } else if (ann.type === 'pen' || ann.type === 'highlighter') {
    if (ann.points.length < 2) return;
    ctx.save();
    ctx.strokeStyle = ann.color;
    ctx.lineWidth = (ann.type === 'highlighter' ? 16 : 3) * scale;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (ann.type === 'highlighter') {
      ctx.globalAlpha = 0.36;
    }
    ctx.beginPath();
    const first = ann.points[0];
    if (first) {
      ctx.moveTo(first.x, first.y);
      for (let i = 1; i < ann.points.length; i += 1) {
        const pt = ann.points[i];
        if (pt) ctx.lineTo(pt.x, pt.y);
      }
    }
    ctx.stroke();
    ctx.restore();
  } else if (ann.type === 'blur') {
    drawPixelatedBlur(ctx, sourceImg, ann.start, ann.end, imgScaleX, imgScaleY, offsetX, offsetY);
  } else if (ann.type === 'text') {
    ctx.save();
    ctx.font = `600 ${Math.round(18 * scale)}px Inter, "Segoe UI", sans-serif`;
    ctx.fillStyle = ann.color;
    ctx.textBaseline = 'top';
    ctx.fillText(ann.text, ann.pos.x, ann.pos.y);
    ctx.restore();
  }
}

export function ScreenshotOverlayApp() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const textInputRef = useRef<HTMLInputElement | null>(null);
  const textOpenedAtRef = useRef<number>(0);

  const [ready, setReady] = useState(false);
  const [selection, setSelection] = useState<SelectionRect | null>(null);
  const [dragStart, setDragStart] = useState<Point | null>(null);
  const [phase, setPhase] = useState<'selecting' | 'annotating'>('selecting');
  const [tool, setTool] = useState<Tool>('arrow');
  const [color, setColor] = useState<string>('#ef4444');
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [draftAnnotation, setDraftAnnotation] = useState<Annotation | null>(null);
  const [textInputPos, setTextInputPos] = useState<Point | null>(null);
  const [textDraft, setTextDraft] = useState('');
  const [committing, setCommitting] = useState(false);

  useEffect(() => {
    let active = true;
    pinfoldApi.getPendingScreenshot().then((payload) => {
      if (!active) return;
      if (!payload) {
        void pinfoldApi.cancelScreenshotOverlay();
        return;
      }
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (!active) return;
        imageRef.current = img;
        setReady(true);
      };
      img.src = payload.imageUrl;
    });
    return () => {
      active = false;
    };
  }, []);

  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    const img = imageRef.current;
    if (!canvas || !img) return;

    const dpr = window.devicePixelRatio || 1;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (canvas.width !== Math.round(vw * dpr) || canvas.height !== Math.round(vh * dpr)) {
      canvas.width = Math.round(vw * dpr);
      canvas.height = Math.round(vh * dpr);
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.drawImage(img, 0, 0, vw, vh);

    const imgScaleX = img.naturalWidth / vw;
    const imgScaleY = img.naturalHeight / vh;

    ctx.fillStyle = 'rgba(14, 13, 11, 0.48)';
    ctx.fillRect(0, 0, vw, vh);

    if (selection && selection.w > 2 && selection.h > 2) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(selection.x, selection.y, selection.w, selection.h);
      ctx.clip();
      ctx.drawImage(img, 0, 0, vw, vh);

      for (const ann of annotations) {
        renderAnnotation(ctx, ann, img, 1, imgScaleX, imgScaleY, 0, 0);
      }
      if (draftAnnotation) {
        renderAnnotation(ctx, draftAnnotation, img, 1, imgScaleX, imgScaleY, 0, 0);
      }
      ctx.restore();

      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2;
      ctx.strokeRect(selection.x, selection.y, selection.w, selection.h);
    }

    ctx.restore();
  }, [annotations, draftAnnotation, selection]);

  useEffect(() => {
    if (ready) {
      redraw();
    }
  }, [ready, redraw]);

  const renderCroppedPngBytes = useCallback(async (): Promise<number[] | null> => {
    const img = imageRef.current;
    if (!img || !selection || selection.w < 4 || selection.h < 4) return null;

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const scaleX = img.naturalWidth / vw;
    const scaleY = img.naturalHeight / vh;

    const outW = Math.max(1, Math.round(selection.w * scaleX));
    const outH = Math.max(1, Math.round(selection.h * scaleY));
    const offscreen = document.createElement('canvas');
    offscreen.width = outW;
    offscreen.height = outH;
    const ctx = offscreen.getContext('2d');
    if (!ctx) return null;

    ctx.drawImage(
      img,
      selection.x * scaleX,
      selection.y * scaleY,
      outW,
      outH,
      0,
      0,
      outW,
      outH,
    );

    const mapPt = (p: Point): Point => ({
      x: (p.x - selection.x) * scaleX,
      y: (p.y - selection.y) * scaleY,
    });

    const strokeScale = (scaleX + scaleY) / 2;
    for (const ann of annotations) {
      const mapped: Annotation =
        ann.type === 'arrow' || ann.type === 'rect'
          ? { ...ann, start: mapPt(ann.start), end: mapPt(ann.end) }
          : ann.type === 'pen' || ann.type === 'highlighter'
            ? { ...ann, points: ann.points.map(mapPt) }
            : ann.type === 'blur'
              ? { type: 'blur', start: mapPt(ann.start), end: mapPt(ann.end) }
              : { ...ann, pos: mapPt(ann.pos) };

      renderAnnotation(
        ctx,
        mapped,
        img,
        strokeScale,
        1,
        1,
        selection.x * scaleX,
        selection.y * scaleY,
      );
    }

    const blob = await new Promise<Blob | null>((resolve) =>
      offscreen.toBlob(resolve, 'image/png'),
    );
    if (!blob) return null;
    const buf = await blob.arrayBuffer();
    return Array.from(new Uint8Array(buf));
  }, [annotations, selection]);

  const handleCopyOnly = useCallback(async () => {
    if (committing) return;
    setCommitting(true);
    try {
      const bytes = await renderCroppedPngBytes();
      if (!bytes) return;
      await pinfoldApi.copyScreenshotToClipboard(bytes);
    } finally {
      setCommitting(false);
    }
  }, [committing, renderCroppedPngBytes]);

  const handleCommit = useCallback(async () => {
    if (committing) return;
    setCommitting(true);
    try {
      const bytes = await renderCroppedPngBytes();
      if (!bytes) return;
      await pinfoldApi.commitScreenshotNote(bytes);
    } finally {
      setCommitting(false);
    }
  }, [committing, renderCroppedPngBytes]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (textInputPos) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        void pinfoldApi.cancelScreenshotOverlay();
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        setAnnotations((prev) => prev.slice(0, -1));
      } else if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === 'c' &&
        phase === 'annotating' &&
        selection
      ) {
        event.preventDefault();
        void handleCopyOnly();
      } else if (event.key === 'Enter' && phase === 'annotating' && selection) {
        event.preventDefault();
        void handleCommit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleCommit, handleCopyOnly, phase, selection, textInputPos]);

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0 || textInputPos) return;
    const pt = { x: event.clientX, y: event.clientY };

    if (phase === 'selecting') {
      setDragStart(pt);
      setSelection({ x: pt.x, y: pt.y, w: 0, h: 0 });
      return;
    }

    if (!selection) return;
    if (
      pt.x < selection.x ||
      pt.x > selection.x + selection.w ||
      pt.y < selection.y ||
      pt.y > selection.y + selection.h
    ) {
      return;
    }

    if (tool === 'text') {
      event.preventDefault();
      textOpenedAtRef.current = Date.now();
      setTextInputPos(pt);
      setTextDraft('');
      return;
    }

    if (tool === 'arrow') {
      setDraftAnnotation({ type: 'arrow', color, start: pt, end: pt });
    } else if (tool === 'rect') {
      setDraftAnnotation({ type: 'rect', color, start: pt, end: pt });
    } else if (tool === 'pen') {
      setDraftAnnotation({ type: 'pen', color, points: [pt] });
    } else if (tool === 'highlighter') {
      setDraftAnnotation({ type: 'highlighter', color, points: [pt] });
    } else if (tool === 'blur') {
      setDraftAnnotation({ type: 'blur', start: pt, end: pt });
    }
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = { x: event.clientX, y: event.clientY };

    if (phase === 'selecting' && dragStart) {
      setSelection(normalizeRect(dragStart, pt));
      return;
    }

    if (!draftAnnotation) return;
    if (draftAnnotation.type === 'arrow' || draftAnnotation.type === 'rect' || draftAnnotation.type === 'blur') {
      setDraftAnnotation({ ...draftAnnotation, end: pt });
    } else if (draftAnnotation.type === 'pen' || draftAnnotation.type === 'highlighter') {
      setDraftAnnotation({ ...draftAnnotation, points: [...draftAnnotation.points, pt] });
    }
  };

  const handlePointerUp = () => {
    if (phase === 'selecting' && dragStart) {
      setDragStart(null);
      if (selection && selection.w >= 12 && selection.h >= 12) {
        setPhase('annotating');
      } else {
        setSelection(null);
      }
      return;
    }

    if (draftAnnotation) {
      setAnnotations((prev) => [...prev, draftAnnotation]);
      setDraftAnnotation(null);
    }
  };

  const commitTextAnnotation = () => {
    if (textInputPos && textDraft.trim()) {
      setAnnotations((prev) => [
        ...prev,
        { type: 'text', color, pos: textInputPos, text: textDraft.trim() },
      ]);
    }
    setTextInputPos(null);
    setTextDraft('');
  };

  useEffect(() => {
    if (!textInputPos) return;
    const timer = window.setTimeout(() => {
      textInputRef.current?.focus();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [textInputPos]);

  const handleSelectFullScreen = () => {
    setSelection({ x: 0, y: 0, w: window.innerWidth, h: window.innerHeight });
    setPhase('annotating');
  };

  const handleReselect = () => {
    setSelection(null);
    setAnnotations([]);
    setDraftAnnotation(null);
    setTextInputPos(null);
    setPhase('selecting');
  };

  const toolbarTop = selection
    ? selection.y + selection.h + 56 < window.innerHeight
      ? selection.y + selection.h + 10
      : Math.max(12, selection.y - 54)
    : 16;
  const toolbarLeft = selection
    ? Math.min(Math.max(12, selection.x), Math.max(12, window.innerWidth - 780))
    : 16;

  const toolButtons: { id: Tool; label: string; icon: typeof PencilSimple }[] = [
    { id: 'arrow', label: 'Ok', icon: ArrowUpRight },
    { id: 'rect', label: 'Dikdörtgen', icon: Square },
    { id: 'pen', label: 'Kalem', icon: PencilSimple },
    { id: 'highlighter', label: 'Vurgulayıcı', icon: Highlighter },
    { id: 'text', label: 'Metin', icon: TextT },
    { id: 'blur', label: 'Sansür / Bulanıklaştır', icon: EyeSlash },
  ];

  return (
    <div className="relative h-full w-full overflow-hidden select-none">
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        className="block h-full w-full"
        style={{ cursor: phase === 'selecting' ? 'crosshair' : tool === 'text' ? 'text' : 'crosshair' }}
      />

      {phase === 'selecting' && !dragStart && (
        <div
          className="fixed top-4 left-1/2 flex -translate-x-1/2 items-center gap-3 rounded-md border px-4 py-2 text-xs font-medium"
          style={{
            backgroundColor: 'rgba(28, 26, 23, 0.92)',
            borderColor: 'rgba(255, 255, 255, 0.14)',
            color: '#f5f2eb',
            boxShadow: '0 12px 32px rgba(0,0,0,0.45)',
          }}
        >
          <span>Bölge seçmek için sürükle</span>
          <button
            type="button"
            onClick={handleSelectFullScreen}
            className="inline-flex items-center gap-1 rounded-md bg-amber-500/20 px-2.5 py-1 text-amber-300 transition-colors hover:bg-amber-500/30"
          >
            <ArrowsOut size={13.5} />
            <span>Tam Ekran</span>
          </button>
          <button
            type="button"
            onClick={() => void pinfoldApi.cancelScreenshotOverlay()}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-neutral-300 hover:bg-white/10"
          >
            <X size={13} />
            <span>İptal (Esc)</span>
          </button>
        </div>
      )}

      {selection && selection.w > 12 && selection.h > 12 && (
        <div
          className="pointer-events-none fixed rounded-md px-2 py-0.5 font-mono text-[11px] font-semibold"
          style={{
            left: Math.max(8, selection.x),
            top: Math.max(8, selection.y - 26),
            backgroundColor: 'rgba(24, 22, 19, 0.88)',
            color: '#fcd34d',
          }}
        >
          {Math.round(selection.w)} × {Math.round(selection.h)}
        </div>
      )}

      {textInputPos && (
        <input
          ref={textInputRef}
          type="text"
          value={textDraft}
          onPointerDown={(e) => e.stopPropagation()}
          onChange={(e) => setTextDraft(e.target.value)}
          onBlur={() => {
            if (Date.now() - textOpenedAtRef.current < 150) {
              textInputRef.current?.focus();
              return;
            }
            commitTextAnnotation();
          }}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') {
              e.preventDefault();
              commitTextAnnotation();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              setTextInputPos(null);
              setTextDraft('');
            }
          }}
          placeholder="Yaz ve Enter'a bas…"
          className="fixed z-30 min-w-40 rounded-md border bg-black/70 px-2.5 py-1 text-base font-semibold outline-none select-text placeholder:text-white/50"
          style={{
            left: textInputPos.x,
            top: textInputPos.y,
            color,
            borderColor: color,
          }}
        />
      )}

      {phase === 'annotating' && selection && (
        <div
          className="fixed z-20 flex flex-wrap items-center gap-1.5 rounded-md border px-2.5 py-1.5"
          style={{
            top: toolbarTop,
            left: toolbarLeft,
            backgroundColor: 'rgba(28, 26, 23, 0.94)',
            borderColor: 'rgba(255, 255, 255, 0.14)',
            color: '#f5f2eb',
            boxShadow: '0 12px 32px rgba(0,0,0,0.48)',
          }}
        >
          {toolButtons.map((item) => {
            const Icon = item.icon;
            const active = tool === item.id;
            return (
              <button
                key={item.id}
                type="button"
                title={item.label}
                onClick={() => setTool(item.id)}
                className="flex h-8 w-8 items-center justify-center rounded-md transition-colors"
                style={{
                  backgroundColor: active ? 'rgba(245, 158, 11, 0.25)' : 'transparent',
                  color: active ? '#fcd34d' : '#d6d3cd',
                }}
              >
                <Icon size={15} />
              </button>
            );
          })}

          <div className="mx-1 h-5 w-px bg-white/15" />

          <div className="flex items-center gap-1.5 px-1">
            {COLORS.map((c) => (
              <button
                key={c.hex}
                type="button"
                title={c.label}
                onClick={() => setColor(c.hex)}
                className="h-4 w-4 rounded-full transition-transform hover:scale-115"
                style={{
                  backgroundColor: c.hex,
                  boxShadow: color === c.hex ? '0 0 0 2px #1c1a17, 0 0 0 3.5px #f5f2eb' : 'none',
                }}
              />
            ))}
          </div>

          <div className="mx-1 h-5 w-px bg-white/15" />

          <button
            type="button"
            title="Geri Al (Ctrl+Z)"
            disabled={annotations.length === 0}
            onClick={() => setAnnotations((prev) => prev.slice(0, -1))}
            className="flex h-8 w-8 items-center justify-center rounded-md text-neutral-300 hover:bg-white/10 disabled:opacity-35"
          >
            <ArrowCounterClockwise size={15.5} />
          </button>

          <button
            type="button"
            title="Bölgeyi Yeniden Seç"
            onClick={handleReselect}
            className="flex h-8 w-8 items-center justify-center rounded-md text-neutral-300 hover:bg-white/10"
          >
            <Crop size={15} />
          </button>

          <button
            type="button"
            title="İptal (Esc)"
            onClick={() => void pinfoldApi.cancelScreenshotOverlay()}
            className="flex h-8 w-8 items-center justify-center rounded-md text-neutral-300 hover:bg-white/10"
          >
            <X size={15} />
          </button>

          <button
            type="button"
            title="Panoya Kopyala (Ctrl+C)"
            disabled={committing}
            onClick={() => void handleCopyOnly()}
            className="ml-1 inline-flex h-8 items-center gap-1.5 rounded-md border border-white/15 bg-white/10 px-2.5 text-xs font-medium text-neutral-100 transition-colors hover:bg-white/18 disabled:opacity-50"
          >
            <Copy size={14} />
            <span>Panoya Kopyala</span>
          </button>

          <button
            type="button"
            title="Panoya Kopyala ve Nota Kaydet (Enter)"
            disabled={committing}
            onClick={() => void handleCommit()}
            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-amber-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-amber-500 disabled:opacity-50"
          >
            <Check size={14} />
            <span>{committing ? 'Kaydediliyor…' : 'Panoya Kopyala ve Nota Kaydet'}</span>
          </button>
        </div>
      )}
    </div>
  );
}
