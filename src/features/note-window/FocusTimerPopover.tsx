import { useState } from 'react';
import { ArrowCounterClockwise, Pause, Play, Plus, Timer } from '@phosphor-icons/react';

import { formatTimerClock, type FocusTimerState } from '@/shared/utils/timer';

interface FocusTimerPopoverProps {
  timer: FocusTimerState | null;
  onStart: (minutes: number) => void;
  onTogglePause: () => void;
  onAddMinutes: (minutes: number) => void;
  onReset: () => void;
  onClose: () => void;
}

export function FocusTimerPopover({
  timer,
  onStart,
  onTogglePause,
  onAddMinutes,
  onReset,
  onClose,
}: FocusTimerPopoverProps) {
  const [customMinutes, setCustomMinutes] = useState('25');

  const handleStartCustom = () => {
    const parsed = Math.round(Number(customMinutes));
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 180) return;
    onStart(parsed);
    onClose();
  };

  return (
    <div
      className="flex w-56 flex-col gap-2.5 rounded-md border p-3 text-xs"
      style={{
        backgroundColor: 'var(--hub-surface)',
        borderColor: 'var(--hub-border)',
        color: 'var(--hub-ink)',
        boxShadow: 'var(--shadow-popover)',
      }}
    >
      <div className="flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 font-semibold">
          <Timer size={14} style={{ color: 'var(--hub-accent)' }} />
          <span>Odak Sayacı</span>
        </span>
        {timer && (
          <span className="font-mono text-xs font-bold tabular-nums" style={{ color: 'var(--hub-accent)' }}>
            {formatTimerClock(timer.remainingSec)}
          </span>
        )}
      </div>

      {timer && !timer.finished ? (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onTogglePause}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-95"
              style={{ backgroundColor: 'var(--hub-accent)' }}
            >
              {timer.running ? <Pause size={13} weight="fill" /> : <Play size={13} weight="fill" />}
              <span>{timer.running ? 'Duraklat' : 'Devam Et'}</span>
            </button>
            <button
              type="button"
              title="+5 dakika ekle"
              onClick={() => onAddMinutes(5)}
              className="inline-flex h-7 items-center gap-0.5 rounded-md border px-2 text-[11px] font-medium hover:opacity-85"
              style={{ borderColor: 'var(--hub-border)', backgroundColor: 'var(--hub-sidebar)' }}
            >
              <Plus size={11} />
              <span>5 dk</span>
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              onReset();
              onClose();
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded-md border py-1 text-[11px] font-medium hover:opacity-85"
            style={{
              borderColor: 'var(--hub-border)',
              color: 'var(--hub-danger)',
              backgroundColor: 'var(--hub-danger-soft)',
            }}
          >
            <ArrowCounterClockwise size={12} />
            <span>Sayacı Kapat</span>
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-1.5">
            {[15, 25, 45].map((mins) => (
              <button
                key={mins}
                type="button"
                onClick={() => {
                  onStart(mins);
                  onClose();
                }}
                className="rounded-md border px-2 py-1.5 text-[11px] font-medium hover:opacity-85"
                style={{ borderColor: 'var(--hub-border)', backgroundColor: 'var(--hub-sidebar)' }}
              >
                {mins} dk
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <input
              type="number"
              min={1}
              max={180}
              value={customMinutes}
              onChange={(e) => setCustomMinutes(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleStartCustom();
                }
              }}
              className="w-16 rounded-md border bg-transparent px-2 py-1 text-center font-mono text-xs outline-none"
              style={{ borderColor: 'var(--hub-border-strong)', color: 'var(--hub-ink)' }}
            />
            <span className="text-[11px]" style={{ color: 'var(--hub-ink-muted)' }}>
              dk
            </span>
            <button
              type="button"
              onClick={handleStartCustom}
              className="ml-auto rounded-md px-3 py-1 text-xs font-semibold text-white transition-opacity hover:opacity-95"
              style={{ backgroundColor: 'var(--hub-accent)' }}
            >
              Başlat
            </button>
          </div>
        </>
      )}
    </div>
  );
}
