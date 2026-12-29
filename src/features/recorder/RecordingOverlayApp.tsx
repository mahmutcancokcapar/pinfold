import { useCallback, useEffect, useRef, useState } from 'react';

import { normalizeRect, type Annotation, type Point } from '@/features/screenshot/annotations';
import { pinfoldApi } from '@/shared/api/pinfold';
import type { RecordingStatusPayload } from '@/shared/types/note';

type LiveTool = 'laser' | 'arrow' | 'rect' | 'circle' | 'pen' | 'highlighter' | 'censor';

type LiveStroke =
  | { kind: 'arrow'; color: string; start: Point; end: Point }
  | { kind: 'rect'; color: string; start: Point; end: Point }
  | { kind: 'circle'; color: string; start: Point; end: Point }
  | { kind: 'censor'; points: Point[] }
  | { kind: 'pen'; color: string; points: Point[] }
  | { kind: 'highlighter'; color: string; points: Point[] }
  | { kind: 'text'; color: string; pos: Point; text: string; fontSize: number }
  | { kind: 'laser'; color: string; points: Point[]; finishedAt: number | null };

interface ClickRipple {
  x: number;
  y: number;
  button: 'left' | 'right';
  createdAt: number;
}

const RIPPLE_DURATION_MS = 440;
const LASER_FADE_MS = 2400;

function drawArrow(ctx: CanvasRenderingContext2D, start: Point, end: Point, color: string) {
  const headLen = 14;
  const angle = Math.atan2(end.y - start.y, end.x - start.x);
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 3;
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

let cachedMosaicPattern: CanvasPattern | null | undefined;

function getMosaicPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  if (cachedMosaicPattern !== undefined) return cachedMosaicPattern;
  const tile = document.createElement('canvas');
  tile.width = 16;
  tile.height = 16;
  const tctx = tile.getContext('2d');
  if (!tctx) return null;
  tctx.fillStyle = '#1d1b18';
  tctx.fillRect(0, 0, 16, 16);
  tctx.fillStyle = '#2d2a25';
  tctx.fillRect(0, 0, 8, 8);
  tctx.fillRect(8, 8, 8, 8);
  tctx.fillStyle = '#24211d';
  tctx.fillRect(8, 0, 8, 8);
  cachedMosaicPattern = ctx.createPattern(tile, 'repeat');
  return cachedMosaicPattern;
}

function drawStroke(ctx: CanvasRenderingContext2D, item: LiveStroke, now: number) {
  if (item.kind === 'arrow') {
    drawArrow(ctx, item.start, item.end, item.color);
  } else if (item.kind === 'rect') {
    const r = normalizeRect(item.start, item.end);
    ctx.save();
    ctx.strokeStyle = item.color;
    ctx.lineWidth = 3;
    ctx.strokeRect(r.x, r.y, r.w, r.h);
    ctx.restore();
  } else if (item.kind === 'circle') {
    const r = normalizeRect(item.start, item.end);
    if (r.w < 2 || r.h < 2) return;
    ctx.save();
    ctx.strokeStyle = item.color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  } else if (item.kind === 'censor') {
    if (item.points.length === 0) return;
    ctx.save();
    const pattern = getMosaicPattern(ctx);
    ctx.strokeStyle = pattern ?? '#1d1b18';
    ctx.fillStyle = pattern ?? '#1d1b18';
    ctx.lineWidth = 24;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (item.points.length === 1) {
      const p = item.points[0];
      if (p) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 12, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.beginPath();
      const first = item.points[0];
      if (first) {
        ctx.moveTo(first.x, first.y);
        for (let i = 1; i < item.points.length; i += 1) {
          const p = item.points[i];
          if (p) ctx.lineTo(p.x, p.y);
        }
      }
      ctx.stroke();
    }
    ctx.restore();
  } else if (item.kind === 'text') {
    ctx.save();
    ctx.font = `600 ${Math.round(item.fontSize)}px "Plus Jakarta Sans", "Segoe UI", sans-serif`;
    ctx.fillStyle = item.color;
    ctx.textBaseline = 'top';
    ctx.fillText(item.text, item.pos.x, item.pos.y);
    ctx.restore();
  } else if (item.kind === 'pen' || item.kind === 'highlighter' || item.kind === 'laser') {
    if (item.points.length < 2) return;
    let alpha = item.kind === 'highlighter' ? 0.36 : 1;
    if (item.kind === 'laser' && item.finishedAt !== null) {
      const age = now - item.finishedAt;
      alpha = Math.max(0, 1 - age / LASER_FADE_MS);
      if (alpha <= 0) return;
    }

    ctx.save();
    ctx.strokeStyle = item.color;
    ctx.lineWidth = item.kind === 'highlighter' ? 16 : item.kind === 'laser' ? 4.5 : 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = alpha;
    if (item.kind === 'laser') {
      ctx.shadowColor = item.color;
      ctx.shadowBlur = 10;
    }
    ctx.beginPath();
    const first = item.points[0];
    if (first) {
      ctx.moveTo(first.x, first.y);
      for (let i = 1; i < item.points.length; i += 1) {
        const p = item.points[i];
        if (p) ctx.lineTo(p.x, p.y);
      }
    }
    ctx.stroke();
    ctx.restore();
  }
}

function importInitialAnnotations(json: string | null | undefined): LiveStroke[] {
  if (!json) return [];
  try {
    const parsed = JSON.parse(json) as Annotation[];
    const result: LiveStroke[] = [];
    for (const ann of parsed) {
      if (ann.type === 'arrow') {
        result.push({ kind: 'arrow', color: ann.color, start: ann.start, end: ann.end });
      } else if (ann.type === 'rect') {
        result.push({ kind: 'rect', color: ann.color, start: ann.start, end: ann.end });
      } else if (ann.type === 'circle') {
        result.push({ kind: 'circle', color: ann.color, start: ann.start, end: ann.end });
      } else if (ann.type === 'blur') {
        result.push({ kind: 'censor', points: ann.points });
      } else if (ann.type === 'pen') {
        result.push({ kind: 'pen', color: ann.color, points: ann.points });
      } else if (ann.type === 'highlighter') {
        result.push({ kind: 'highlighter', color: ann.color, points: ann.points });
      } else if (ann.type === 'text') {
        result.push({
          kind: 'text',
          color: ann.color,
          pos: ann.pos,
          text: ann.text,
          fontSize: ann.fontSize,
        });
      }
    }
    return result;
  } catch {
    return [];
  }
}

export function RecordingOverlayApp() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const strokesRef = useRef<LiveStroke[]>([]);
  const draftRef = useRef<LiveStroke | null>(null);
  const ripplesRef = useRef<ClickRipple[]>([]);

  const [status, setStatus] = useState<RecordingStatusPayload | null>(null);
  const [tool, setTool] = useState<LiveTool>('laser');
  const [color, setColor] = useState<string>('#ef4444');

  useEffect(() => {
    let active = true;
    void pinfoldApi.getRecordingStatus().then((initial) => {
      if (!active || !initial) return;
      setStatus(initial);
      strokesRef.current = importInitialAnnotations(initial.initialAnnotationsJson);
    });

    const unlistenState = pinfoldApi.onRecordingState((next) => {
      if (!active) return;
      setStatus((prev) => ({
        ...next,
        initialAnnotationsJson: prev?.initialAnnotationsJson ?? next.initialAnnotationsJson,
      }));
    });

    const unlistenClick = pinfoldApi.onMouseClick((click) => {
      if (!active) return;
      const dpr = window.devicePixelRatio || 1;
      ripplesRef.current.push({
        x: click.x / dpr,
        y: click.y / dpr,
        button: click.button,
        createdAt: performance.now(),
      });
    });

    const unlistenCmd = pinfoldApi.onRecordingDrawCommand((cmd) => {
      if (!active) return;
      if (cmd.startsWith('tool:')) {
        setTool(cmd.slice(5) as LiveTool);
      } else if (cmd.startsWith('color:')) {
        setColor(cmd.slice(6));
      } else if (cmd === 'undo') {
        strokesRef.current = strokesRef.current.slice(0, -1);
      } else if (cmd === 'clear') {
        strokesRef.current = [];
        draftRef.current = null;
      }
    });

    return () => {
      active = false;
      void unlistenState.then((f) => f());
      void unlistenClick.then((f) => f());
      void unlistenCmd.then((f) => f());
    };
  }, []);

  useEffect(() => {
    let rafId = 0;

    const tick = (now: number) => {
      const canvas = canvasRef.current;
      if (canvas) {
        const dpr = window.devicePixelRatio || 1;
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        if (canvas.width !== Math.round(vw * dpr) || canvas.height !== Math.round(vh * dpr)) {
          canvas.width = Math.round(vw * dpr);
          canvas.height = Math.round(vh * dpr);
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);
          ctx.clearRect(0, 0, vw, vh);

          strokesRef.current = strokesRef.current.filter(
            (s) => s.kind !== 'laser' || s.finishedAt === null || now - s.finishedAt < LASER_FADE_MS,
          );

          for (const stroke of strokesRef.current) {
            drawStroke(ctx, stroke, now);
          }
          if (draftRef.current) {
            drawStroke(ctx, draftRef.current, now);
          }

          if (status?.showClicks) {
            ripplesRef.current = ripplesRef.current.filter(
              (r) => now - r.createdAt < RIPPLE_DURATION_MS,
            );
            for (const ripple of ripplesRef.current) {
              const t = Math.min(1, (now - ripple.createdAt) / RIPPLE_DURATION_MS);
              const radius = 6 + t * 28;
              const alpha = (1 - t) * 0.85;
              const ringColor = ripple.button === 'right' ? '59, 130, 246' : '245, 158, 11';

              ctx.save();
              ctx.beginPath();
              ctx.arc(ripple.x, ripple.y, radius, 0, Math.PI * 2);
              ctx.fillStyle = `rgba(${ringColor}, ${alpha * 0.25})`;
              ctx.fill();
              ctx.lineWidth = 2.5;
              ctx.strokeStyle = `rgba(${ringColor}, ${alpha})`;
              ctx.stroke();
              ctx.restore();
            }
          }

          ctx.restore();
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [status?.showClicks]);

  const handlePointerDown = useCallback(
    (event: React.PointerEvent<HTMLCanvasElement>) => {
      if (!status?.drawMode || event.button !== 0) return;
      const pt = { x: event.clientX, y: event.clientY };
      if (tool === 'laser') {
        draftRef.current = { kind: 'laser', color, points: [pt], finishedAt: null };
      } else if (tool === 'arrow') {
        draftRef.current = { kind: 'arrow', color, start: pt, end: pt };
      } else if (tool === 'rect') {
        draftRef.current = { kind: 'rect', color, start: pt, end: pt };
      } else if (tool === 'circle') {
        draftRef.current = { kind: 'circle', color, start: pt, end: pt };
      } else if (tool === 'censor') {
        draftRef.current = { kind: 'censor', points: [pt] };
      } else if (tool === 'pen') {
        draftRef.current = { kind: 'pen', color, points: [pt] };
      } else if (tool === 'highlighter') {
        draftRef.current = { kind: 'highlighter', color, points: [pt] };
      }
    },
    [color, status?.drawMode, tool],
  );

  const handlePointerMove = useCallback((event: React.PointerEvent<HTMLCanvasElement>) => {
    const draft = draftRef.current;
    if (!draft) return;
    const pt = { x: event.clientX, y: event.clientY };
    if (draft.kind === 'arrow' || draft.kind === 'rect' || draft.kind === 'circle') {
      draftRef.current = { ...draft, end: pt };
    } else if (
      draft.kind === 'pen' ||
      draft.kind === 'highlighter' ||
      draft.kind === 'laser' ||
      draft.kind === 'censor'
    ) {
      draft.points.push(pt);
    }
  }, []);

  const handlePointerUp = useCallback(() => {
    const draft = draftRef.current;
    if (!draft) return;
    if (draft.kind === 'laser') {
      strokesRef.current.push({ ...draft, finishedAt: performance.now() });
    } else {
      strokesRef.current.push(draft);
    }
    draftRef.current = null;
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!status?.drawMode) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        void pinfoldApi.setRecordingDrawMode(false);
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        strokesRef.current = strokesRef.current.slice(0, -1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [status?.drawMode]);

  const drawCursor = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10' viewBox='0 0 10 10'%3E%3Ccircle cx='5' cy='5' r='3' fill='${encodeURIComponent(color)}' stroke='%23ffffff' stroke-width='1.25'/%3E%3C/svg%3E") 5 5, default`;

  return (
    <div className="h-full w-full overflow-hidden bg-transparent select-none">
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onContextMenu={(e) => {
          if (status?.drawMode) {
            e.preventDefault();
            void pinfoldApi.setRecordingDrawMode(false);
          }
        }}
        className="block h-full w-full bg-transparent"
        style={{ cursor: status?.drawMode ? drawCursor : 'default' }}
      />
    </div>
  );
}
