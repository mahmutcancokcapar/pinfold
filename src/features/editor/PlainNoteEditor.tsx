import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Calculator } from '@phosphor-icons/react';

import { detectInlineMath, type MathEvaluation } from '@/shared/utils/mathEval';
import { computeTextStats, type TextStats } from '@/shared/utils/wordCount';

interface PlainNoteEditorProps {
  value: string;
  onChange: (value: string) => void;
  findQuery?: string;
  findActiveIndex?: number;
  findNavNonce?: number;
  onFindMatchCountChange?: (count: number) => void;
}

function getLineBounds(text: string, cursor: number): { start: number; end: number; line: string } {
  const start = text.lastIndexOf('\n', Math.max(0, cursor - 1)) + 1;
  const nextNl = text.indexOf('\n', cursor);
  const end = nextNl === -1 ? text.length : nextNl;
  return { start, end, line: text.slice(start, end) };
}

export function PlainNoteEditor({
  value,
  onChange,
  findQuery = '',
  findActiveIndex = 0,
  findNavNonce = 0,
  onFindMatchCountChange,
}: PlainNoteEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const onFindCountRef = useRef(onFindMatchCountChange);
  onFindCountRef.current = onFindMatchCountChange;
  const [mathPreview, setMathPreview] = useState<MathEvaluation | null>(null);
  const [textStats, setTextStats] = useState<TextStats>(() => computeTextStats(value, false));

  useEffect(() => {
    const el = textareaRef.current;
    if (el && el.selectionStart !== el.selectionEnd) {
      setTextStats(computeTextStats(value.slice(el.selectionStart, el.selectionEnd), true));
    } else {
      setTextStats(computeTextStats(value, false));
    }
  }, [value]);

  const matches = useMemo(() => {
    const needle = findQuery.trim().toLocaleLowerCase('tr-TR');
    if (!needle) return [];
    const hay = value.toLocaleLowerCase('tr-TR');
    const out: { start: number; end: number }[] = [];
    let idx = hay.indexOf(needle);
    while (idx !== -1) {
      out.push({ start: idx, end: idx + needle.length });
      idx = hay.indexOf(needle, idx + Math.max(1, needle.length));
    }
    return out;
  }, [value, findQuery]);

  useEffect(() => {
    onFindCountRef.current?.(matches.length);
  }, [matches.length]);

  const lastNavNonceRef = useRef(0);

  useEffect(() => {
    if (findNavNonce === 0 || findNavNonce === lastNavNonceRef.current || matches.length === 0) {
      return;
    }
    lastNavNonceRef.current = findNavNonce;
    const clamped = ((findActiveIndex % matches.length) + matches.length) % matches.length;
    const match = matches[clamped];
    const el = textareaRef.current;
    if (!match || !el) return;
    const prevActive = document.activeElement;
    el.focus();
    el.setSelectionRange(match.start, match.end);
    if (prevActive instanceof HTMLElement && prevActive !== el) {
      prevActive.focus();
    }
  }, [findActiveIndex, findNavNonce, matches]);

  const syncCursorHints = useCallback((el: HTMLTextAreaElement, text: string) => {
    const selStart = el.selectionStart ?? text.length;
    const selEnd = el.selectionEnd ?? selStart;
    const { line } = getLineBounds(text, selStart);
    setMathPreview(detectInlineMath(line));
    if (selStart !== selEnd) {
      setTextStats(computeTextStats(text.slice(selStart, selEnd), true));
    } else {
      setTextStats(computeTextStats(text, false));
    }
  }, []);

  const applyInlineMath = useCallback((): boolean => {
    const el = textareaRef.current;
    if (!el) return false;
    const cursor = el.selectionStart ?? value.length;
    const { start, end, line } = getLineBounds(value, cursor);
    const result = detectInlineMath(line);
    if (!result) return false;
    const leadSpaces = line.match(/^\s*/)?.[0] ?? '';
    const inserted = `${leadSpaces}${result.replacement}`;
    const nextValue = `${value.slice(0, start)}${inserted}${value.slice(end)}`;
    onChange(nextValue);
    setMathPreview(null);
    const nextPos = start + inserted.length;
    window.setTimeout(() => {
      el.focus();
      el.setSelectionRange(nextPos, nextPos);
    }, 0);
    return true;
  }, [onChange, value]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <textarea
        ref={textareaRef}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          syncCursorHints(e.currentTarget, e.target.value);
        }}
        onClick={(e) => syncCursorHints(e.currentTarget, value)}
        onKeyUp={(e) => syncCursorHints(e.currentTarget, value)}
        onSelect={(e) => syncCursorHints(e.currentTarget, value)}
        onKeyDown={(e) => {
          if (e.key === 'Tab' && !e.shiftKey) {
            if (applyInlineMath()) {
              e.preventDefault();
            }
          }
        }}
        placeholder="Düz metin, komut veya log yapıştır…"
        spellCheck={false}
        className="min-h-0 flex-1 resize-none bg-transparent px-3.5 pt-1 pb-2 text-[13px] leading-relaxed outline-none select-text"
        style={{
          fontFamily: 'var(--font-mono)',
          color: 'var(--note-ink)',
        }}
      />

      {(mathPreview || textStats.chars > 0) && (
        <div
          className="flex items-center justify-between gap-2 border-t px-2.5 py-1"
          style={{ borderColor: 'var(--note-border)' }}
        >
          {textStats.chars > 0 ? (
            <span
              title={textStats.isSelection ? 'Seçili metin (kelime · karakter)' : 'Toplam kelime ve karakter'}
              className="font-mono text-[10px] tabular-nums"
              style={{
                color: textStats.isSelection ? 'var(--note-accent)' : 'var(--note-muted)',
                opacity: textStats.isSelection ? 0.95 : 0.65,
              }}
            >
              {textStats.words} klm · {textStats.chars} krk
            </span>
          ) : (
            <span />
          )}

          {mathPreview && (
            <button
              type="button"
              title="Sonucu satıra yaz (Tab)"
              onMouseDown={(e) => {
                e.preventDefault();
                applyInlineMath();
              }}
              className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-[11px] font-semibold transition-opacity hover:opacity-85"
              style={{
                backgroundColor: 'rgba(184, 116, 42, 0.16)',
                color: 'var(--note-accent)',
              }}
            >
              <Calculator size={12} />
              <span>= {mathPreview.formatted}</span>
              <span className="text-[9.5px] opacity-70">Tab</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
