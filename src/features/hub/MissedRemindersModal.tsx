import { ArrowSquareOut, BellRinging, Check, Clock, X } from '@phosphor-icons/react';

import type { ReminderWithNote } from '@/shared/types/note';

interface MissedRemindersModalProps {
  items: ReminderWithNote[];
  onOpenNote: (noteId: string) => void;
  onSnooze: (reminderId: string, minutes: number) => Promise<void>;
  onComplete: (reminderId: string) => Promise<void>;
  onClose: () => void;
}

function formatDueTime(iso: string): string {
  return new Date(iso).toLocaleString('tr-TR', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function MissedRemindersModal({
  items,
  onOpenNote,
  onSnooze,
  onComplete,
  onClose,
}: MissedRemindersModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[80vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border"
        style={{
          backgroundColor: 'var(--hub-surface)',
          borderColor: 'var(--hub-border)',
          color: 'var(--hub-ink)',
          boxShadow: 'var(--shadow-popover)',
        }}
      >
        <header
          className="flex items-center justify-between border-b px-5 py-3.5"
          style={{ borderColor: 'var(--hub-border)', backgroundColor: 'var(--hub-sidebar)' }}
        >
          <div className="flex items-center gap-2">
            <BellRinging size={17} weight="duotone" style={{ color: 'var(--hub-accent)' }} />
            <h2 className="text-sm font-semibold">Kaçırılan Hatırlatıcılar ({items.length})</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-black/5 dark:hover:bg-white/10"
            style={{ color: 'var(--hub-ink-muted)' }}
          >
            <X size={15} />
          </button>
        </header>

        <div className="flex flex-1 flex-col gap-2.5 overflow-y-auto p-4">
          {items.map((item) => (
            <div
              key={item.reminder.id}
              data-note-color={item.noteColor}
              className="paper-surface flex flex-col gap-2.5 rounded-xl border p-3.5"
              style={{
                backgroundColor: 'var(--note-bg)',
                borderColor: 'var(--note-border)',
                color: 'var(--note-ink)',
              }}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-[13.5px] font-semibold">
                    {item.noteLocked
                      ? 'Kilitli not'
                      : item.noteTitle.trim() || 'Başlıksız not'}
                  </div>
                  <div className="mt-0.5 inline-flex items-center gap-1 text-[11.5px]" style={{ color: 'var(--note-muted)' }}>
                    <Clock size={11.5} />
                    <span>{formatDueTime(item.reminder.remindAt)}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenNote(item.reminder.noteId)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] font-medium hover:bg-black/8 dark:hover:bg-white/12"
                  style={{ color: 'var(--note-accent)' }}
                >
                  <ArrowSquareOut size={13} />
                  <span>Notu Aç</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => void onSnooze(item.reminder.id, 15)}
                  className="rounded-lg border px-2.5 py-1 text-[11px] font-medium hover:bg-black/5 dark:hover:bg-white/10"
                  style={{ borderColor: 'var(--note-border)' }}
                >
                  +15 dk Ertele
                </button>
                <button
                  type="button"
                  onClick={() => void onSnooze(item.reminder.id, 60)}
                  className="rounded-lg border px-2.5 py-1 text-[11px] font-medium hover:bg-black/5 dark:hover:bg-white/10"
                  style={{ borderColor: 'var(--note-border)' }}
                >
                  +1 saat Ertele
                </button>
                <button
                  type="button"
                  onClick={() => void onComplete(item.reminder.id)}
                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold text-white"
                  style={{ backgroundColor: 'var(--note-accent)' }}
                >
                  <Check size={12} />
                  <span>Tamamlandı</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
