import { useEffect, useRef } from 'react';
import { CaretDown, CaretUp, MagnifyingGlass, X } from '@phosphor-icons/react';

interface NoteFindBarProps {
  query: string;
  matchCount: number;
  activeIndex: number;
  focusNonce: number;
  onQueryChange: (next: string) => void;
  onNext: () => void;
  onPrev: () => void;
  onClose: () => void;
}

export function NoteFindBar({
  query,
  matchCount,
  activeIndex,
  focusNonce,
  onQueryChange,
  onNext,
  onPrev,
  onClose,
}: NoteFindBarProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [focusNonce]);

  const safeActiveIndex =
    matchCount > 0 ? ((activeIndex % matchCount) + matchCount) % matchCount : 0;

  return (
    <div
      className="flex shrink-0 items-center gap-1.5 border-b px-2.5 py-1.5 text-xs"
      style={{
        backgroundColor: 'var(--note-header)',
        borderColor: 'var(--note-border)',
        color: 'var(--note-ink)',
      }}
    >
      <MagnifyingGlass size={13.5} style={{ color: 'var(--note-muted)' }} className="shrink-0" />
      <input
        ref={inputRef}
        type="text"
        value={query}
        onChange={(e) => onQueryChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            if (e.shiftKey) {
              onPrev();
            } else {
              onNext();
            }
          } else if (e.key === 'Escape') {
            e.preventDefault();
            onClose();
          }
        }}
        placeholder="Notta ara…"
        className="min-w-0 flex-1 bg-transparent text-xs outline-none select-text placeholder:opacity-50"
        style={{ color: 'var(--note-ink)' }}
      />

      {query.trim().length > 0 && (
        <span
          className="shrink-0 font-mono text-[10.5px] font-medium tabular-nums"
          style={{ color: matchCount > 0 ? 'var(--note-muted)' : 'var(--hub-danger)' }}
        >
          {matchCount > 0 ? `${safeActiveIndex + 1}/${matchCount}` : '0/0'}
        </span>
      )}

      <div className="flex shrink-0 items-center gap-0.5">
        <button
          type="button"
          title="Önceki (Shift+Enter)"
          disabled={matchCount === 0}
          onClick={onPrev}
          className="flex h-6 w-6 items-center justify-center rounded-md hover:bg-black/8 disabled:opacity-35 dark:hover:bg-white/12"
          style={{ color: 'var(--note-muted)' }}
        >
          <CaretUp size={13} />
        </button>
        <button
          type="button"
          title="Sonraki (Enter)"
          disabled={matchCount === 0}
          onClick={onNext}
          className="flex h-6 w-6 items-center justify-center rounded-md hover:bg-black/8 disabled:opacity-35 dark:hover:bg-white/12"
          style={{ color: 'var(--note-muted)' }}
        >
          <CaretDown size={13} />
        </button>
        <button
          type="button"
          title="Kapat (Esc)"
          onClick={onClose}
          className="flex h-6 w-6 items-center justify-center rounded-md hover:bg-black/8 dark:hover:bg-white/12"
          style={{ color: 'var(--note-muted)' }}
        >
          <X size={13} />
        </button>
      </div>
    </div>
  );
}
