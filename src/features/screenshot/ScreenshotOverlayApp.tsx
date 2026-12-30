import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowCounterClockwise,
  ArrowUpRight,
  ArrowsOut,
  Camera,
  Check,
  Circle,
  Copy,
  Crop,
  Cursor,
  CursorClick,
  Eyedropper,
  EyeSlash,
  Highlighter,
  Microphone,
  MicrophoneSlash,
  NotePencil,
  PencilSimple,
  Record,
  Scan,
  SpeakerHigh,
  SpeakerSlash,
  Square,
  Target,
  TextT,
  Trash,
  VideoCamera,
  X,
} from '@phosphor-icons/react';

import {
  hitTestAnnotation,
  hitTestHandle,
  normalizeRect,
  renderAnnotation,
  renderSelectionOverlay,
  resizeAnnotation,
  translateAnnotation,
  type Annotation,
  type HandleId,
  type Point,
  type SelectionRect,
  type Tool,
} from '@/features/screenshot/annotations';
import { pinfoldApi } from '@/shared/api/pinfold';

const COLORS = [
  { hex: '#ef4444', label: 'Kırmızı' },
  { hex: '#f59e0b', label: 'Sarı' },
  { hex: '#22c55e', label: 'Yeşil' },
  { hex: '#3b82f6', label: 'Mavi' },
  { hex: '#18181b', label: 'Siyah' },
];

type Interaction =
  | { mode: 'move'; index: number; originPt: Point; originAnn: Annotation }
  | { mode: 'resize'; index: number; handle: HandleId; originPt: Point; originAnn: Annotation };

interface PickedColor {
  x: number;
  y: number;
  hex: string;
  rgb: string;
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => n.toString(16).padStart(2, '0').toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function ScreenshotOverlayApp() {
  const initialEyedropper =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('mode') === 'eyedropper';

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const sourceCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const textInputRef = useRef<HTMLInputElement | null>(null);
  const textOpenedAtRef = useRef<number>(0);

  const [ready, setReady] = useState(false);
  const [eyedropperActive, setEyedropperActive] = useState(initialEyedropper);
  const [pickedColor, setPickedColor] = useState<PickedColor | null>(null);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrText, setOcrText] = useState<string | null>(null);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [selection, setSelection] = useState<SelectionRect | null>(null);
  const [dragStart, setDragStart] = useState<Point | null>(null);
  const [phase, setPhase] = useState<'selecting' | 'annotating'>('selecting');
  const [tool, setTool] = useState<Tool>('arrow');
  const [color, setColor] = useState<string>('#ef4444');
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [draftAnnotation, setDraftAnnotation] = useState<Annotation | null>(null);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [interaction, setInteraction] = useState<Interaction | null>(null);
  const [hoverCursor, setHoverCursor] = useState<string | null>(null);
  const [textInputPos, setTextInputPos] = useState<Point | null>(null);
  const [editingTextIndex, setEditingTextIndex] = useState<number | null>(null);
  const [textDraft, setTextDraft] = useState('');
  const [textFontSize, setTextFontSize] = useState(18);
  const [committing, setCommitting] = useState(false);
  const [captureMode, setCaptureMode] = useState<'photo' | 'video'>('photo');
  const [showCursor, setShowCursor] = useState(true);
  const [showClicks, setShowClicks] = useState(true);
  const [recordMic, setRecordMic] = useState(false);
  const [recordSystemAudio, setRecordSystemAudio] = useState(true);
  const [fps, setFps] = useState<30 | 60>(30);
  const [countdown, setCountdown] = useState<number | null>(null);
  const countdownTimerRef = useRef<number | null>(null);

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
        const off = document.createElement('canvas');
        off.width = img.naturalWidth;
        off.height = img.naturalHeight;
        const octx = off.getContext('2d', { willReadFrequently: true });
        if (octx) {
          octx.drawImage(img, 0, 0);
          sourceCanvasRef.current = off;
        }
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

    if (eyedropperActive) {
      if (pickedColor && sourceCanvasRef.current) {
        const scaleX = img.naturalWidth / vw;
        const scaleY = img.naturalHeight / vh;
        const srcX = Math.max(0, Math.min(img.naturalWidth - 1, Math.round(pickedColor.x * scaleX)));
        const srcY = Math.max(0, Math.min(img.naturalHeight - 1, Math.round(pickedColor.y * scaleY)));

        const loupeSize = 110;
        const gridCells = 11;
        const half = Math.floor(gridCells / 2);
        const offsetX = pickedColor.x + 22 + loupeSize > vw ? -loupeSize - 22 : 22;
        const offsetY = pickedColor.y + 22 + loupeSize + 44 > vh ? -loupeSize - 58 : 22;
        const lx = pickedColor.x + offsetX;
        const ly = pickedColor.y + offsetY;

        ctx.save();
        ctx.fillStyle = '#181613';
        ctx.fillRect(lx - 2, ly - 2, loupeSize + 4, loupeSize + 4);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(
          sourceCanvasRef.current,
          srcX - half,
          srcY - half,
          gridCells,
          gridCells,
          lx,
          ly,
          loupeSize,
          loupeSize,
        );

        const cellSize = loupeSize / gridCells;
        ctx.strokeStyle = 'rgba(255,255,255,0.16)';
        ctx.lineWidth = 0.5;
        for (let i = 1; i < gridCells; i += 1) {
          ctx.beginPath();
          ctx.moveTo(lx + i * cellSize, ly);
          ctx.lineTo(lx + i * cellSize, ly + loupeSize);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(lx, ly + i * cellSize);
          ctx.lineTo(lx + loupeSize, ly + i * cellSize);
          ctx.stroke();
        }

        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 2;
        ctx.strokeRect(lx + half * cellSize, ly + half * cellSize, cellSize, cellSize);
        ctx.strokeStyle = 'rgba(255,255,255,0.35)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(lx, ly, loupeSize, loupeSize);

        ctx.fillStyle = 'rgba(24, 22, 19, 0.94)';
        ctx.fillRect(lx - 2, ly + loupeSize + 4, loupeSize + 4, 38);
        ctx.fillStyle = pickedColor.hex;
        ctx.fillRect(lx + 4, ly + loupeSize + 10, 18, 18);
        ctx.strokeStyle = 'rgba(255,255,255,0.35)';
        ctx.lineWidth = 1;
        ctx.strokeRect(lx + 4, ly + loupeSize + 10, 18, 18);

        ctx.fillStyle = '#f5f2eb';
        ctx.font = '600 11.5px "JetBrains Mono", monospace';
        ctx.textBaseline = 'top';
        ctx.fillText(pickedColor.hex, lx + 28, ly + loupeSize + 10);
        ctx.fillStyle = '#a8a29e';
        ctx.font = '500 9.5px "JetBrains Mono", monospace';
        ctx.fillText(pickedColor.rgb, lx + 28, ly + loupeSize + 24);
        ctx.restore();
      }
      ctx.restore();
      return;
    }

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

      for (let i = 0; i < annotations.length; i += 1) {
        if (i === editingTextIndex) continue;
        const ann = annotations[i];
        if (ann) {
          renderAnnotation(ctx, ann, img, 1, imgScaleX, imgScaleY, 0, 0);
        }
      }
      if (draftAnnotation) {
        renderAnnotation(ctx, draftAnnotation, img, 1, imgScaleX, imgScaleY, 0, 0);
      }
      ctx.restore();

      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2;
      ctx.strokeRect(selection.x, selection.y, selection.w, selection.h);

      if (selectedIndex !== null && selectedIndex !== editingTextIndex) {
        const selectedAnn = annotations[selectedIndex];
        if (selectedAnn) {
          renderSelectionOverlay(ctx, selectedAnn);
        }
      }
    }

    ctx.restore();
  }, [annotations, draftAnnotation, editingTextIndex, eyedropperActive, pickedColor, selectedIndex, selection]);

  useEffect(() => {
    if (ready) {
      redraw();
    }
  }, [ready, redraw]);

  const renderCroppedPngBytes = useCallback(async (includeAnnotations = true): Promise<number[] | null> => {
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

    if (includeAnnotations) {
      const mapPt = (p: Point): Point => ({
        x: (p.x - selection.x) * scaleX,
        y: (p.y - selection.y) * scaleY,
      });

      const strokeScale = (scaleX + scaleY) / 2;
      for (const ann of annotations) {
        const mapped: Annotation =
          ann.type === 'arrow' || ann.type === 'rect' || ann.type === 'circle'
            ? { ...ann, start: mapPt(ann.start), end: mapPt(ann.end) }
            : ann.type === 'pen' || ann.type === 'highlighter' || ann.type === 'blur'
              ? { ...ann, points: ann.points.map(mapPt) }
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

  const renderOcrPngBytes = useCallback(async (): Promise<number[] | null> => {
    const img = imageRef.current;
    if (!img || !selection || selection.w < 4 || selection.h < 4) return null;

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const scaleX = img.naturalWidth / vw;
    const scaleY = img.naturalHeight / vh;

    const srcW = Math.max(1, Math.round(selection.w * scaleX));
    const srcH = Math.max(1, Math.round(selection.h * scaleY));

    const maxDim = Math.max(srcW, srcH);
    const upscale = maxDim < 600 ? 3 : maxDim < 1100 ? 2 : 1;
    const scaledW = Math.min(2400, srcW * upscale);
    const scaledH = Math.min(2400, srcH * upscale);
    const pad = 32;

    const probe = document.createElement('canvas');
    probe.width = srcW;
    probe.height = srcH;
    const pctx = probe.getContext('2d', { willReadFrequently: true });
    if (!pctx) return null;
    pctx.drawImage(img, selection.x * scaleX, selection.y * scaleY, srcW, srcH, 0, 0, srcW, srcH);
    const probeData = pctx.getImageData(0, 0, srcW, srcH).data;
    let lumSum = 0;
    const pixelCount = srcW * srcH;
    for (let i = 0; i < probeData.length; i += 4) {
      lumSum +=
        0.299 * (probeData[i] ?? 0) +
        0.587 * (probeData[i + 1] ?? 0) +
        0.114 * (probeData[i + 2] ?? 0);
    }
    const isDarkBg = lumSum / Math.max(1, pixelCount) < 128;

    const offscreen = document.createElement('canvas');
    offscreen.width = scaledW + pad * 2;
    offscreen.height = scaledH + pad * 2;
    const ctx = offscreen.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, offscreen.width, offscreen.height);

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      img,
      selection.x * scaleX,
      selection.y * scaleY,
      srcW,
      srcH,
      pad,
      pad,
      scaledW,
      scaledH,
    );

    const imgData = ctx.getImageData(pad, pad, scaledW, scaledH);
    const data = imgData.data;
    let minL = 255;
    let maxL = 0;
    const lumArr = new Uint8Array(scaledW * scaledH);
    for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
      let l = Math.round(
        0.299 * (data[i] ?? 0) + 0.587 * (data[i + 1] ?? 0) + 0.114 * (data[i + 2] ?? 0),
      );
      if (isDarkBg) l = 255 - l;
      lumArr[p] = l;
      if (l < minL) minL = l;
      if (l > maxL) maxL = l;
    }

    const range = Math.max(1, maxL - minL);
    for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
      const val = lumArr[p] ?? 255;
      const stretched = range > 20 ? Math.round(((val - minL) * 255) / range) : val;
      data[i] = stretched;
      data[i + 1] = stretched;
      data[i + 2] = stretched;
      data[i + 3] = 255;
    }
    ctx.putImageData(imgData, pad, pad);

    const blob = await new Promise<Blob | null>((resolve) =>
      offscreen.toBlob(resolve, 'image/png'),
    );
    if (!blob) return null;
    const buf = await blob.arrayBuffer();
    return Array.from(new Uint8Array(buf));
  }, [selection]);

  const handleExtractOcr = useCallback(async () => {
    if (ocrLoading || committing) return;
    setOcrLoading(true);
    setOcrError(null);
    try {
      const bytes = await renderOcrPngBytes();
      if (!bytes) return;
      const text = await pinfoldApi.extractTextFromPng(bytes);
      setOcrText(text);
      if (!text.trim()) {
        setOcrError('Seçilen bölgede okunabilir metin bulunamadı.');
      }
    } catch (err: unknown) {
      setOcrText('');
      setOcrError(String(err));
    } finally {
      setOcrLoading(false);
    }
  }, [committing, ocrLoading, renderOcrPngBytes]);

  const beginVideoCountdown = useCallback(() => {
    if (!selection || selection.w < 32 || selection.h < 32 || countdown !== null) return;
    setSelectedIndex(null);
    setCountdown(3);
  }, [countdown, selection]);

  useEffect(() => {
    if (countdown === null) return;
    if (countdown === 0) {
      setCountdown(null);
      const img = imageRef.current;
      if (!img || !selection) return;
      const scaleX = img.naturalWidth / window.innerWidth;
      const scaleY = img.naturalHeight / window.innerHeight;
      const physX = Math.max(0, Math.round(selection.x * scaleX));
      const physY = Math.max(0, Math.round(selection.y * scaleY));
      const physW = Math.max(64, Math.round(selection.w * scaleX)) & ~1;
      const physH = Math.max(64, Math.round(selection.h * scaleY)) & ~1;

      void pinfoldApi.startScreenRecording({
        x: physX,
        y: physY,
        width: physW,
        height: physH,
        fps,
        showCursor,
        showClicks,
        recordMic,
        recordSystemAudio,
        initialAnnotationsJson: annotations.length > 0 ? JSON.stringify(annotations) : null,
      });
      return;
    }

    countdownTimerRef.current = window.setTimeout(() => {
      setCountdown((prev) => (prev !== null ? prev - 1 : null));
    }, 850);
    return () => {
      if (countdownTimerRef.current !== null) {
        window.clearTimeout(countdownTimerRef.current);
      }
    };
  }, [annotations, countdown, fps, recordMic, recordSystemAudio, selection, showClicks, showCursor]);

  const handleDeleteSelected = useCallback(() => {
    if (selectedIndex === null) return;
    setAnnotations((prev) => prev.filter((_, idx) => idx !== selectedIndex));
    setSelectedIndex(null);
  }, [selectedIndex]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (textInputPos) return;
      if (ocrText !== null) {
        if (event.key === 'Escape') {
          event.preventDefault();
          setOcrText(null);
          setOcrError(null);
        }
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        if (eyedropperActive && !initialEyedropper) {
          setEyedropperActive(false);
          setPickedColor(null);
        } else if (countdown !== null) {
          setCountdown(null);
        } else if (selectedIndex !== null) {
          setSelectedIndex(null);
        } else {
          void pinfoldApi.cancelScreenshotOverlay();
        }
      } else if ((event.key === 'Delete' || event.key === 'Backspace') && selectedIndex !== null) {
        event.preventDefault();
        handleDeleteSelected();
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        setAnnotations((prev) => prev.slice(0, -1));
        setSelectedIndex(null);
      } else if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === 'c' &&
        phase === 'annotating' &&
        captureMode === 'photo' &&
        selection
      ) {
        event.preventDefault();
        void handleCopyOnly();
      } else if (event.key === 'Enter' && phase === 'annotating' && selection) {
        event.preventDefault();
        if (captureMode === 'video') {
          beginVideoCountdown();
        } else {
          void handleCommit();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [beginVideoCountdown, captureMode, countdown, eyedropperActive, handleCommit, handleCopyOnly, handleDeleteSelected, initialEyedropper, ocrText, phase, selectedIndex, selection, textInputPos]);

  const findTopAnnotationAt = useCallback(
    (pt: Point): number | null => {
      const ctx = canvasRef.current?.getContext('2d') ?? null;
      for (let i = annotations.length - 1; i >= 0; i -= 1) {
        const ann = annotations[i];
        if (ann && hitTestAnnotation(pt, ann, ctx)) {
          return i;
        }
      }
      return null;
    },
    [annotations],
  );

  const sampleColorAt = useCallback((clientX: number, clientY: number): PickedColor | null => {
    const img = imageRef.current;
    const off = sourceCanvasRef.current;
    if (!img || !off) return null;
    const scaleX = img.naturalWidth / window.innerWidth;
    const scaleY = img.naturalHeight / window.innerHeight;
    const sx = Math.max(0, Math.min(img.naturalWidth - 1, Math.round(clientX * scaleX)));
    const sy = Math.max(0, Math.min(img.naturalHeight - 1, Math.round(clientY * scaleY)));
    const octx = off.getContext('2d', { willReadFrequently: true });
    if (!octx) return null;
    const data = octx.getImageData(sx, sy, 1, 1).data;
    const r = data[0] ?? 0;
    const g = data[1] ?? 0;
    const b = data[2] ?? 0;
    return {
      x: clientX,
      y: clientY,
      hex: rgbToHex(r, g, b),
      rgb: `rgb(${r}, ${g}, ${b})`,
    };
  }, []);

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0 || textInputPos || ocrText !== null) return;
    const pt = { x: event.clientX, y: event.clientY };

    if (eyedropperActive) {
      const sample = sampleColorAt(pt.x, pt.y);
      if (sample) {
        const value = event.shiftKey ? sample.rgb : sample.hex;
        void pinfoldApi.copyTextAndCloseOverlay(value);
      }
      return;
    }

    if (phase === 'selecting') {
      setDragStart(pt);
      setSelection({ x: pt.x, y: pt.y, w: 0, h: 0 });
      return;
    }

    if (!selection) return;

    const ctx = canvasRef.current?.getContext('2d') ?? null;
    if (selectedIndex !== null) {
      const selectedAnn = annotations[selectedIndex];
      if (selectedAnn) {
        const handle = hitTestHandle(pt, selectedAnn, ctx);
        if (handle) {
          event.preventDefault();
          setInteraction({
            mode: 'resize',
            index: selectedIndex,
            handle: handle.id,
            originPt: pt,
            originAnn: selectedAnn,
          });
          return;
        }
        if (
          tool !== 'pen' &&
          tool !== 'highlighter' &&
          tool !== 'blur' &&
          hitTestAnnotation(pt, selectedAnn, ctx)
        ) {
          event.preventDefault();
          setInteraction({
            mode: 'move',
            index: selectedIndex,
            originPt: pt,
            originAnn: selectedAnn,
          });
          return;
        }
      }
    }

    if (tool === 'select') {
      const hitIdx = findTopAnnotationAt(pt);
      setSelectedIndex(hitIdx);
      if (hitIdx !== null) {
        const hitAnn = annotations[hitIdx];
        if (hitAnn) {
          event.preventDefault();
          setInteraction({
            mode: 'move',
            index: hitIdx,
            originPt: pt,
            originAnn: hitAnn,
          });
        }
      }
      return;
    }

    if (
      pt.x < selection.x ||
      pt.x > selection.x + selection.w ||
      pt.y < selection.y ||
      pt.y > selection.y + selection.h
    ) {
      return;
    }

    setSelectedIndex(null);

    if (tool === 'text') {
      event.preventDefault();
      textOpenedAtRef.current = Date.now();
      setEditingTextIndex(null);
      setTextFontSize(18);
      setTextInputPos(pt);
      setTextDraft('');
      return;
    }

    if (tool === 'arrow') {
      setDraftAnnotation({ type: 'arrow', color, start: pt, end: pt });
    } else if (tool === 'rect') {
      setDraftAnnotation({ type: 'rect', color, start: pt, end: pt });
    } else if (tool === 'circle') {
      setDraftAnnotation({ type: 'circle', color, start: pt, end: pt });
    } else if (tool === 'pen') {
      setDraftAnnotation({ type: 'pen', color, points: [pt] });
    } else if (tool === 'highlighter') {
      setDraftAnnotation({ type: 'highlighter', color, points: [pt] });
    } else if (tool === 'blur') {
      setDraftAnnotation({ type: 'blur', points: [pt] });
    }
  };

  const handleDoubleClick = (event: React.MouseEvent<HTMLCanvasElement>) => {
    if (phase !== 'annotating' || textInputPos) return;
    const pt = { x: event.clientX, y: event.clientY };
    const hitIdx = findTopAnnotationAt(pt);
    if (hitIdx === null) return;
    const ann = annotations[hitIdx];
    if (ann && ann.type === 'text') {
      textOpenedAtRef.current = Date.now();
      setEditingTextIndex(hitIdx);
      setSelectedIndex(hitIdx);
      setColor(ann.color);
      setTextFontSize(ann.fontSize);
      setTextInputPos(ann.pos);
      setTextDraft(ann.text);
    }
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = { x: event.clientX, y: event.clientY };

    if (eyedropperActive) {
      setPickedColor(sampleColorAt(pt.x, pt.y));
      return;
    }

    if (phase === 'selecting' && dragStart) {
      setSelection(normalizeRect(dragStart, pt));
      return;
    }

    if (interaction) {
      setAnnotations((prev) =>
        prev.map((ann, idx) => {
          if (idx !== interaction.index) return ann;
          if (interaction.mode === 'move') {
            return translateAnnotation(
              interaction.originAnn,
              pt.x - interaction.originPt.x,
              pt.y - interaction.originPt.y,
            );
          }
          return resizeAnnotation(
            interaction.originAnn,
            interaction.handle,
            pt,
            interaction.originPt,
          );
        }),
      );
      return;
    }

    if (draftAnnotation) {
      if (
        draftAnnotation.type === 'arrow' ||
        draftAnnotation.type === 'rect' ||
        draftAnnotation.type === 'circle'
      ) {
        setDraftAnnotation({ ...draftAnnotation, end: pt });
      } else if (
        draftAnnotation.type === 'pen' ||
        draftAnnotation.type === 'highlighter' ||
        draftAnnotation.type === 'blur'
      ) {
        setDraftAnnotation({ ...draftAnnotation, points: [...draftAnnotation.points, pt] });
      }
      return;
    }

    if (phase === 'annotating') {
      const ctx = canvasRef.current?.getContext('2d') ?? null;
      if (selectedIndex !== null) {
        const selectedAnn = annotations[selectedIndex];
        if (selectedAnn) {
          const handle = hitTestHandle(pt, selectedAnn, ctx);
          if (handle) {
            setHoverCursor(handle.cursor);
            return;
          }
          if (
            tool !== 'pen' &&
            tool !== 'highlighter' &&
            tool !== 'blur' &&
            hitTestAnnotation(pt, selectedAnn, ctx)
          ) {
            setHoverCursor('move');
            return;
          }
        }
      }
      if (tool === 'select') {
        const hitIdx = findTopAnnotationAt(pt);
        setHoverCursor(hitIdx !== null ? 'move' : 'default');
      } else {
        setHoverCursor(null);
      }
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

    if (interaction) {
      setInteraction(null);
      return;
    }

    if (draftAnnotation) {
      const isTinyDrag =
        (draftAnnotation.type === 'arrow' ||
          draftAnnotation.type === 'rect' ||
          draftAnnotation.type === 'circle') &&
        Math.hypot(
          draftAnnotation.end.x - draftAnnotation.start.x,
          draftAnnotation.end.y - draftAnnotation.start.y,
        ) < 6;
      if (!isTinyDrag) {
        setAnnotations((prev) => {
          const next = [...prev, draftAnnotation];
          if (
            draftAnnotation.type === 'arrow' ||
            draftAnnotation.type === 'rect' ||
            draftAnnotation.type === 'circle'
          ) {
            setSelectedIndex(next.length - 1);
          }
          return next;
        });
      }
      setDraftAnnotation(null);
    }
  };

  const commitTextAnnotation = () => {
    const trimmed = textDraft.trim();
    if (editingTextIndex !== null) {
      if (trimmed) {
        setAnnotations((prev) =>
          prev.map((ann, idx) =>
            idx === editingTextIndex && ann.type === 'text'
              ? { ...ann, text: trimmed, color, fontSize: textFontSize }
              : ann,
          ),
        );
        setSelectedIndex(editingTextIndex);
      } else {
        setAnnotations((prev) => prev.filter((_, idx) => idx !== editingTextIndex));
        setSelectedIndex(null);
      }
      setEditingTextIndex(null);
    } else if (textInputPos && trimmed) {
      setAnnotations((prev) => {
        const next: Annotation[] = [
          ...prev,
          { type: 'text', color, pos: textInputPos, text: trimmed, fontSize: textFontSize },
        ];
        setSelectedIndex(next.length - 1);
        return next;
      });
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

  const handleSelectColor = (hex: string) => {
    setColor(hex);
    if (selectedIndex !== null) {
      setAnnotations((prev) =>
        prev.map((ann, idx) =>
          idx === selectedIndex && ann.type !== 'blur' ? { ...ann, color: hex } : ann,
        ),
      );
    }
  };

  const handleSelectFullScreen = () => {
    setSelection({ x: 0, y: 0, w: window.innerWidth, h: window.innerHeight });
    setPhase('annotating');
  };

  const handleReselect = () => {
    setSelection(null);
    setAnnotations([]);
    setDraftAnnotation(null);
    setSelectedIndex(null);
    setTextInputPos(null);
    setEditingTextIndex(null);
    setPhase('selecting');
  };

  const toolbarTop = selection
    ? selection.y + selection.h + 56 < window.innerHeight
      ? selection.y + selection.h + 10
      : Math.max(12, selection.y - 54)
    : 16;
  const toolbarLeft = selection
    ? Math.min(Math.max(12, selection.x), Math.max(12, window.innerWidth - 820))
    : 16;

  const toolButtons: { id: Tool; label: string; icon: typeof PencilSimple }[] = [
    { id: 'select', label: 'Seç / Taşı / Boyutlandır', icon: Cursor },
    { id: 'arrow', label: 'Ok', icon: ArrowUpRight },
    { id: 'rect', label: 'Dikdörtgen', icon: Square },
    { id: 'circle', label: 'Çember', icon: Circle },
    { id: 'pen', label: 'Kalem', icon: PencilSimple },
    { id: 'highlighter', label: 'Vurgulayıcı', icon: Highlighter },
    { id: 'text', label: 'Metin', icon: TextT },
    { id: 'blur', label: 'Sansür / Bulanıklaştır', icon: EyeSlash },
  ];

  const canvasCursor = eyedropperActive
    ? 'crosshair'
    : phase === 'selecting'
      ? 'crosshair'
      : hoverCursor ?? (tool === 'text' ? 'text' : tool === 'select' ? 'default' : 'crosshair');

  return (
    <div className="relative h-full w-full overflow-hidden select-none">
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onDoubleClick={handleDoubleClick}
        className="block h-full w-full"
        style={{ cursor: canvasCursor }}
      />

      {eyedropperActive && (
        <div
          className="fixed top-4 left-1/2 flex -translate-x-1/2 items-center gap-3 rounded-md border px-4 py-2 text-xs font-medium"
          style={{
            backgroundColor: 'rgba(28, 26, 23, 0.94)',
            borderColor: 'rgba(255, 255, 255, 0.14)',
            color: '#f5f2eb',
            boxShadow: '0 12px 32px rgba(0,0,0,0.45)',
          }}
        >
          <Eyedropper size={14} style={{ color: '#fcd34d' }} />
          <span>Sol tık: HEX kopyala · Shift+Tıkla: RGB kopyala</span>
          <button
            type="button"
            onClick={() => {
              if (initialEyedropper) {
                void pinfoldApi.cancelScreenshotOverlay();
              } else {
                setEyedropperActive(false);
                setPickedColor(null);
              }
            }}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-neutral-300 hover:bg-white/10"
          >
            <X size={13} />
            <span>Kapat (Esc)</span>
          </button>
        </div>
      )}

      {!eyedropperActive && phase === 'selecting' && !dragStart && (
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
            onClick={() => setEyedropperActive(true)}
            className="inline-flex items-center gap-1 rounded-md bg-white/10 px-2.5 py-1 text-neutral-100 transition-colors hover:bg-white/18"
          >
            <Eyedropper size={13.5} />
            <span>Renk Al</span>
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
              setEditingTextIndex(null);
              setTextDraft('');
            }
          }}
          placeholder="Yaz ve Enter'a bas…"
          className="fixed z-30 min-w-40 rounded-md border bg-black/70 px-2.5 py-1 font-semibold outline-none select-text placeholder:text-white/50"
          style={{
            left: textInputPos.x,
            top: textInputPos.y,
            fontSize: `${textFontSize}px`,
            color,
            borderColor: color,
          }}
        />
      )}

      {countdown !== null && countdown > 0 && selection && (
        <div
          className="pointer-events-none fixed z-40 flex items-center justify-center"
          style={{
            left: selection.x,
            top: selection.y,
            width: selection.w,
            height: selection.h,
          }}
        >
          <div
            className="flex h-20 w-20 items-center justify-center rounded-full border-2 border-amber-400 text-4xl font-bold text-white"
            style={{
              backgroundColor: 'rgba(20, 18, 15, 0.84)',
              boxShadow: '0 12px 36px rgba(0,0,0,0.55)',
            }}
          >
            {countdown}
          </div>
        </div>
      )}

      {phase === 'annotating' && selection && countdown === null && (
        <div
          className="fixed z-20 flex flex-col gap-1.5 rounded-md border px-2.5 py-1.5"
          style={{
            top: toolbarTop,
            left: toolbarLeft,
            backgroundColor: 'rgba(28, 26, 23, 0.94)',
            borderColor: 'rgba(255, 255, 255, 0.14)',
            color: '#f5f2eb',
            boxShadow: '0 12px 32px rgba(0,0,0,0.48)',
          }}
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="flex items-center rounded-md border border-white/12 bg-black/30 p-0.5">
              <button
                type="button"
                onClick={() => setCaptureMode('photo')}
                className="inline-flex h-7 items-center gap-1 rounded-[4px] px-2 text-[11px] font-semibold transition-colors"
                style={{
                  backgroundColor:
                    captureMode === 'photo' ? 'rgba(245, 158, 11, 0.25)' : 'transparent',
                  color: captureMode === 'photo' ? '#fcd34d' : '#a8a29e',
                }}
              >
                <Camera size={13.5} />
                <span>Fotoğraf</span>
              </button>
              <button
                type="button"
                onClick={() => setCaptureMode('video')}
                className="inline-flex h-7 items-center gap-1 rounded-[4px] px-2 text-[11px] font-semibold transition-colors"
                style={{
                  backgroundColor:
                    captureMode === 'video' ? 'rgba(239, 68, 68, 0.28)' : 'transparent',
                  color: captureMode === 'video' ? '#fca5a5' : '#a8a29e',
                }}
              >
                <VideoCamera size={13.5} />
                <span>Video</span>
              </button>
            </div>

            <div className="mx-0.5 h-5 w-px bg-white/15" />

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

            <div className="mx-0.5 h-5 w-px bg-white/15" />

            <div className="flex items-center gap-1.5 px-1">
              {COLORS.map((c) => (
                <button
                  key={c.hex}
                  type="button"
                  title={c.label}
                  onClick={() => handleSelectColor(c.hex)}
                  className="h-4 w-4 rounded-full transition-transform hover:scale-115"
                  style={{
                    backgroundColor: c.hex,
                    boxShadow: color === c.hex ? '0 0 0 2px #1c1a17, 0 0 0 3.5px #f5f2eb' : 'none',
                  }}
                />
              ))}
            </div>

            <div className="mx-0.5 h-5 w-px bg-white/15" />

            {selectedIndex !== null && (
              <button
                type="button"
                title="Seçili Öğeyi Sil (Delete)"
                onClick={handleDeleteSelected}
                className="flex h-8 w-8 items-center justify-center rounded-md text-red-400 hover:bg-red-500/15"
              >
                <Trash size={15} />
              </button>
            )}

            <button
              type="button"
              title="Geri Al (Ctrl+Z)"
              disabled={annotations.length === 0}
              onClick={() => {
                setAnnotations((prev) => prev.slice(0, -1));
                setSelectedIndex(null);
              }}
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

            {captureMode === 'photo' ? (
              <>
                <button
                  type="button"
                  title="Seçili Bölgeden Metin Çıkar (Yerel OCR)"
                  disabled={committing || ocrLoading}
                  onClick={() => void handleExtractOcr()}
                  className="ml-1 inline-flex h-8 items-center gap-1.5 rounded-md border border-white/15 bg-white/10 px-2.5 text-xs font-medium text-neutral-100 transition-colors hover:bg-white/18 disabled:opacity-50"
                >
                  <Scan size={14} />
                  <span>{ocrLoading ? 'Okunuyor…' : 'Metni Çıkar'}</span>
                </button>

                <button
                  type="button"
                  title="Panoya Kopyala (Ctrl+C)"
                  disabled={committing || ocrLoading}
                  onClick={() => void handleCopyOnly()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-white/15 bg-white/10 px-2.5 text-xs font-medium text-neutral-100 transition-colors hover:bg-white/18 disabled:opacity-50"
                >
                  <Copy size={14} />
                  <span>Panoya Kopyala</span>
                </button>

                <button
                  type="button"
                  title="Panoya Kopyala ve Nota Kaydet (Enter)"
                  disabled={committing || ocrLoading}
                  onClick={() => void handleCommit()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md bg-amber-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-amber-500 disabled:opacity-50"
                >
                  <Check size={14} />
                  <span>{committing ? 'Kaydediliyor…' : 'Panoya Kopyala ve Nota Kaydet'}</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                title="Ekran Videosu Kaydını Başlat (Enter)"
                onClick={beginVideoCountdown}
                className="ml-1 inline-flex h-8 items-center gap-1.5 rounded-md bg-red-600 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-red-500"
              >
                <Record size={14} weight="fill" />
                <span>Kaydı Başlat</span>
              </button>
            )}
          </div>

          {captureMode === 'video' && (
            <div className="flex flex-wrap items-center gap-1.5 border-t border-white/10 pt-1.5 text-[11px]">
              <button
                type="button"
                onClick={() => setShowCursor((v) => !v)}
                className="inline-flex h-7 items-center gap-1 rounded-md border px-2 font-medium transition-colors"
                style={{
                  borderColor: showCursor ? 'rgba(245, 158, 11, 0.5)' : 'rgba(255,255,255,0.12)',
                  backgroundColor: showCursor ? 'rgba(245, 158, 11, 0.18)' : 'transparent',
                  color: showCursor ? '#fcd34d' : '#a8a29e',
                }}
              >
                <CursorClick size={13} />
                <span>İmleç: {showCursor ? 'Açık' : 'Kapalı'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowClicks((v) => !v)}
                className="inline-flex h-7 items-center gap-1 rounded-md border px-2 font-medium transition-colors"
                style={{
                  borderColor: showClicks ? 'rgba(245, 158, 11, 0.5)' : 'rgba(255,255,255,0.12)',
                  backgroundColor: showClicks ? 'rgba(245, 158, 11, 0.18)' : 'transparent',
                  color: showClicks ? '#fcd34d' : '#a8a29e',
                }}
              >
                <Target size={13} />
                <span>Tıklama Efekti: {showClicks ? 'Açık' : 'Kapalı'}</span>
              </button>

              <button
                type="button"
                onClick={() => setRecordMic((v) => !v)}
                className="inline-flex h-7 items-center gap-1 rounded-md border px-2 font-medium transition-colors"
                style={{
                  borderColor: recordMic ? 'rgba(34, 197, 94, 0.5)' : 'rgba(255,255,255,0.12)',
                  backgroundColor: recordMic ? 'rgba(34, 197, 94, 0.18)' : 'transparent',
                  color: recordMic ? '#86efac' : '#a8a29e',
                }}
              >
                {recordMic ? <Microphone size={13} /> : <MicrophoneSlash size={13} />}
                <span>Mikrofon: {recordMic ? 'Açık' : 'Kapalı'}</span>
              </button>

              <button
                type="button"
                onClick={() => setRecordSystemAudio((v) => !v)}
                className="inline-flex h-7 items-center gap-1 rounded-md border px-2 font-medium transition-colors"
                style={{
                  borderColor: recordSystemAudio ? 'rgba(34, 197, 94, 0.5)' : 'rgba(255,255,255,0.12)',
                  backgroundColor: recordSystemAudio ? 'rgba(34, 197, 94, 0.18)' : 'transparent',
                  color: recordSystemAudio ? '#86efac' : '#a8a29e',
                }}
              >
                {recordSystemAudio ? <SpeakerHigh size={13} /> : <SpeakerSlash size={13} />}
                <span>Sistem Sesi: {recordSystemAudio ? 'Açık' : 'Kapalı'}</span>
              </button>

              <button
                type="button"
                onClick={() => setFps((prev) => (prev === 30 ? 60 : 30))}
                className="inline-flex h-7 items-center rounded-md border border-white/12 px-2 font-mono font-semibold text-neutral-200 hover:bg-white/10"
              >
                {fps} FPS
              </button>
            </div>
          )}
        </div>
      )}

      {ocrText !== null && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          onClick={() => {
            setOcrText(null);
            setOcrError(null);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex w-full max-w-lg flex-col overflow-hidden rounded-md border"
            style={{
              backgroundColor: '#1e1c19',
              borderColor: 'rgba(255, 255, 255, 0.16)',
              color: '#f5f2eb',
              boxShadow: '0 18px 48px rgba(0, 0, 0, 0.6)',
            }}
          >
            <header className="flex items-center justify-between border-b border-white/12 px-4 py-3">
              <div className="flex items-center gap-2">
                <Scan size={15} style={{ color: '#fcd34d' }} />
                <h2 className="text-xs font-semibold">Çıkarılan Metin (Yerel OCR)</h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  setOcrText(null);
                  setOcrError(null);
                }}
                className="flex h-6 w-6 items-center justify-center rounded-md text-neutral-400 hover:bg-white/10 hover:text-white"
              >
                <X size={14} />
              </button>
            </header>

            <div className="p-4">
              {ocrError && (
                <p className="mb-2 text-xs text-amber-300">{ocrError}</p>
              )}
              <textarea
                value={ocrText}
                onChange={(e) => setOcrText(e.target.value)}
                rows={7}
                placeholder="Metin bulunamadı…"
                className="w-full resize-y rounded-md border border-white/15 bg-black/35 p-3 text-xs leading-relaxed text-neutral-100 outline-none select-text focus:border-amber-500"
              />
            </div>

            <footer className="flex items-center justify-end gap-2 border-t border-white/12 px-4 py-3">
              <button
                type="button"
                onClick={() => {
                  setOcrText(null);
                  setOcrError(null);
                }}
                className="h-8 rounded-md border border-white/15 px-3 text-xs font-medium text-neutral-300 hover:bg-white/10"
              >
                Kapat
              </button>
              <button
                type="button"
                disabled={!ocrText.trim()}
                onClick={() => void pinfoldApi.copyTextAndCloseOverlay(ocrText)}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-white/15 bg-white/10 px-3 text-xs font-medium text-white hover:bg-white/18 disabled:opacity-40"
              >
                <Copy size={13.5} />
                <span>Panoya Kopyala</span>
              </button>
              <button
                type="button"
                disabled={!ocrText.trim()}
                onClick={() => void pinfoldApi.createNoteFromOcrText(ocrText)}
                className="inline-flex h-8 items-center gap-1.5 rounded-md bg-amber-600 px-3.5 text-xs font-semibold text-white hover:bg-amber-500 disabled:opacity-40"
              >
                <NotePencil size={13.5} />
                <span>Yeni Nota Kaydet</span>
              </button>
            </footer>
          </div>
        </div>
      )}
    </div>
  );
}
