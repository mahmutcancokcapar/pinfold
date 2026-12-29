export type Tool = 'select' | 'arrow' | 'rect' | 'circle' | 'pen' | 'highlighter' | 'blur' | 'text';

export interface Point {
  x: number;
  y: number;
}

export interface SelectionRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Annotation =
  | { type: 'arrow'; color: string; start: Point; end: Point }
  | { type: 'rect'; color: string; start: Point; end: Point }
  | { type: 'circle'; color: string; start: Point; end: Point }
  | { type: 'pen'; color: string; points: Point[] }
  | { type: 'highlighter'; color: string; points: Point[] }
  | { type: 'blur'; points: Point[] }
  | { type: 'text'; color: string; pos: Point; text: string; fontSize: number };

export type HandleId = 'start' | 'end' | 'nw' | 'ne' | 'sw' | 'se' | 'text-se';

export interface AnnotationHandle {
  id: HandleId;
  x: number;
  y: number;
  cursor: string;
}

const HANDLE_HIT_RADIUS = 9;

export function normalizeRect(a: Point, b: Point): SelectionRect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
}

export function measureTextBox(
  ctx: CanvasRenderingContext2D | null,
  text: string,
  fontSize: number,
): { w: number; h: number } {
  const h = Math.round(fontSize * 1.25);
  if (!ctx) {
    return { w: Math.max(24, text.length * fontSize * 0.6), h };
  }
  ctx.save();
  ctx.font = `600 ${Math.round(fontSize)}px "Plus Jakarta Sans", "Segoe UI", sans-serif`;
  const w = Math.max(24, ctx.measureText(text).width);
  ctx.restore();
  return { w, h };
}

function pointToSegmentDistance(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export function getAnnotationHandles(
  ann: Annotation,
  ctx: CanvasRenderingContext2D | null,
): AnnotationHandle[] {
  if (ann.type === 'arrow') {
    return [
      { id: 'start', x: ann.start.x, y: ann.start.y, cursor: 'grab' },
      { id: 'end', x: ann.end.x, y: ann.end.y, cursor: 'grab' },
    ];
  }
  if (ann.type === 'rect' || ann.type === 'circle') {
    const r = normalizeRect(ann.start, ann.end);
    return [
      { id: 'nw', x: r.x, y: r.y, cursor: 'nwse-resize' },
      { id: 'ne', x: r.x + r.w, y: r.y, cursor: 'nesw-resize' },
      { id: 'sw', x: r.x, y: r.y + r.h, cursor: 'nesw-resize' },
      { id: 'se', x: r.x + r.w, y: r.y + r.h, cursor: 'nwse-resize' },
    ];
  }
  if (ann.type === 'text') {
    const box = measureTextBox(ctx, ann.text, ann.fontSize);
    return [
      {
        id: 'text-se',
        x: ann.pos.x + box.w + 6,
        y: ann.pos.y + box.h + 4,
        cursor: 'nwse-resize',
      },
    ];
  }
  return [];
}

export function hitTestHandle(
  pt: Point,
  ann: Annotation,
  ctx: CanvasRenderingContext2D | null,
): AnnotationHandle | null {
  for (const handle of getAnnotationHandles(ann, ctx)) {
    if (Math.hypot(pt.x - handle.x, pt.y - handle.y) <= HANDLE_HIT_RADIUS) {
      return handle;
    }
  }
  return null;
}

export function hitTestAnnotation(
  pt: Point,
  ann: Annotation,
  ctx: CanvasRenderingContext2D | null,
): boolean {
  if (ann.type === 'arrow') {
    return pointToSegmentDistance(pt, ann.start, ann.end) <= 10;
  }
  if (ann.type === 'rect' || ann.type === 'circle') {
    const r = normalizeRect(ann.start, ann.end);
    const pad = 8;
    const inOuter =
      pt.x >= r.x - pad &&
      pt.x <= r.x + r.w + pad &&
      pt.y >= r.y - pad &&
      pt.y <= r.y + r.h + pad;
    if (!inOuter) return false;
    if (r.w < 24 || r.h < 24) return true;
    const inInner =
      pt.x > r.x + pad &&
      pt.x < r.x + r.w - pad &&
      pt.y > r.y + pad &&
      pt.y < r.y + r.h - pad;
    return !inInner;
  }
  if (ann.type === 'text') {
    const box = measureTextBox(ctx, ann.text, ann.fontSize);
    return (
      pt.x >= ann.pos.x - 6 &&
      pt.x <= ann.pos.x + box.w + 6 &&
      pt.y >= ann.pos.y - 4 &&
      pt.y <= ann.pos.y + box.h + 4
    );
  }
  const threshold = ann.type === 'blur' ? 14 : ann.type === 'highlighter' ? 12 : 8;
  if (ann.points.length === 1) {
    const p = ann.points[0];
    return Boolean(p && Math.hypot(pt.x - p.x, pt.y - p.y) <= threshold);
  }
  for (let i = 1; i < ann.points.length; i += 1) {
    const a = ann.points[i - 1];
    const b = ann.points[i];
    if (a && b && pointToSegmentDistance(pt, a, b) <= threshold) {
      return true;
    }
  }
  return false;
}

export function translateAnnotation(ann: Annotation, dx: number, dy: number): Annotation {
  if (ann.type === 'arrow' || ann.type === 'rect' || ann.type === 'circle') {
    return {
      ...ann,
      start: { x: ann.start.x + dx, y: ann.start.y + dy },
      end: { x: ann.end.x + dx, y: ann.end.y + dy },
    };
  }
  if (ann.type === 'text') {
    return {
      ...ann,
      pos: { x: ann.pos.x + dx, y: ann.pos.y + dy },
    };
  }
  return {
    ...ann,
    points: ann.points.map((p) => ({ x: p.x + dx, y: p.y + dy })),
  };
}

export function resizeAnnotation(
  origin: Annotation,
  handle: HandleId,
  pt: Point,
  originPt: Point,
): Annotation {
  if (origin.type === 'arrow') {
    return handle === 'start' ? { ...origin, start: pt } : { ...origin, end: pt };
  }
  if (origin.type === 'rect' || origin.type === 'circle') {
    const r = normalizeRect(origin.start, origin.end);
    const left = r.x;
    const right = r.x + r.w;
    const top = r.y;
    const bottom = r.y + r.h;

    if (handle === 'nw') {
      return { ...origin, start: pt, end: { x: right, y: bottom } };
    }
    if (handle === 'ne') {
      return { ...origin, start: { x: left, y: pt.y }, end: { x: pt.x, y: bottom } };
    }
    if (handle === 'sw') {
      return { ...origin, start: { x: pt.x, y: top }, end: { x: right, y: pt.y } };
    }
    return { ...origin, start: { x: left, y: top }, end: pt };
  }
  if (origin.type === 'text' && handle === 'text-se') {
    const delta = Math.max(pt.x - originPt.x, pt.y - originPt.y);
    const nextSize = Math.round(Math.max(10, Math.min(96, origin.fontSize + delta * 0.35)));
    return { ...origin, fontSize: nextSize };
  }
  return origin;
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

function drawPixelatedBlurStroke(
  ctx: CanvasRenderingContext2D,
  sourceImg: HTMLImageElement,
  points: Point[],
  scale: number,
  imgScaleX: number,
  imgScaleY: number,
  offsetX: number,
  offsetY: number,
) {
  if (points.length === 0) return;

  const brushWidth = 24 * scale;
  const radius = brushWidth / 2;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }

  const minBoxX = Math.ceil(-offsetX);
  const minBoxY = Math.ceil(-offsetY);
  const maxBoxX = Math.floor(sourceImg.naturalWidth / imgScaleX - offsetX);
  const maxBoxY = Math.floor(sourceImg.naturalHeight / imgScaleY - offsetY);

  const boxX = Math.max(minBoxX, Math.floor(minX - radius - 2));
  const boxY = Math.max(minBoxY, Math.floor(minY - radius - 2));
  const boxRight = Math.min(maxBoxX, Math.ceil(maxX + radius + 2));
  const boxBottom = Math.min(maxBoxY, Math.ceil(maxY + radius + 2));
  const boxW = boxRight - boxX;
  const boxH = boxBottom - boxY;
  if (boxW < 2 || boxH < 2) return;

  const blockSize = Math.max(8, Math.round(12 * ((imgScaleX + imgScaleY) / 2)));
  const sx = (boxX + offsetX) * imgScaleX;
  const sy = (boxY + offsetY) * imgScaleY;
  const sw = boxW * imgScaleX;
  const sh = boxH * imgScaleY;

  const tinyW = Math.max(1, Math.round(sw / blockSize));
  const tinyH = Math.max(1, Math.round(sh / blockSize));
  const tiny = document.createElement('canvas');
  tiny.width = tinyW;
  tiny.height = tinyH;
  const tctx = tiny.getContext('2d');
  if (!tctx) return;
  tctx.drawImage(sourceImg, sx, sy, sw, sh, 0, 0, tinyW, tinyH);

  const mask = document.createElement('canvas');
  mask.width = boxW;
  mask.height = boxH;
  const mctx = mask.getContext('2d');
  if (!mctx) return;

  mctx.fillStyle = '#000000';
  mctx.strokeStyle = '#000000';
  mctx.lineWidth = brushWidth;
  mctx.lineCap = 'round';
  mctx.lineJoin = 'round';

  if (points.length === 1) {
    const p = points[0];
    if (p) {
      mctx.beginPath();
      mctx.arc(p.x - boxX, p.y - boxY, radius, 0, Math.PI * 2);
      mctx.fill();
    }
  } else {
    mctx.beginPath();
    const first = points[0];
    if (first) {
      mctx.moveTo(first.x - boxX, first.y - boxY);
      for (let i = 1; i < points.length; i += 1) {
        const pt = points[i];
        if (pt) mctx.lineTo(pt.x - boxX, pt.y - boxY);
      }
    }
    mctx.stroke();
  }

  mctx.globalCompositeOperation = 'source-in';
  mctx.imageSmoothingEnabled = false;
  mctx.drawImage(tiny, 0, 0, tinyW, tinyH, 0, 0, boxW, boxH);

  ctx.save();
  ctx.drawImage(mask, boxX, boxY);
  ctx.restore();
}

export function renderAnnotation(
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
  } else if (ann.type === 'circle') {
    const r = normalizeRect(ann.start, ann.end);
    if (r.w < 2 || r.h < 2) return;
    ctx.save();
    ctx.strokeStyle = ann.color;
    ctx.lineWidth = 3 * scale;
    ctx.beginPath();
    ctx.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2, 0, 0, Math.PI * 2);
    ctx.stroke();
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
    drawPixelatedBlurStroke(
      ctx,
      sourceImg,
      ann.points,
      scale,
      imgScaleX,
      imgScaleY,
      offsetX,
      offsetY,
    );
  } else if (ann.type === 'text') {
    ctx.save();
    ctx.font = `600 ${Math.round(ann.fontSize * scale)}px "Plus Jakarta Sans", "Segoe UI", sans-serif`;
    ctx.fillStyle = ann.color;
    ctx.textBaseline = 'top';
    ctx.fillText(ann.text, ann.pos.x, ann.pos.y);
    ctx.restore();
  }
}

export function renderSelectionOverlay(ctx: CanvasRenderingContext2D, ann: Annotation) {
  ctx.save();

  if (ann.type === 'text') {
    const box = measureTextBox(ctx, ann.text, ann.fontSize);
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 3]);
    ctx.strokeRect(ann.pos.x - 6, ann.pos.y - 4, box.w + 12, box.h + 8);
    ctx.setLineDash([]);
  } else if (ann.type === 'rect' || ann.type === 'circle') {
    const r = normalizeRect(ann.start, ann.end);
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.85)';
    ctx.lineWidth = 1.25;
    ctx.setLineDash([4, 3]);
    ctx.strokeRect(r.x - 2, r.y - 2, r.w + 4, r.h + 4);
    ctx.setLineDash([]);
  }

  for (const handle of getAnnotationHandles(ann, ctx)) {
    ctx.beginPath();
    ctx.arc(handle.x, handle.y, 5, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#f59e0b';
    ctx.stroke();
  }

  ctx.restore();
}
