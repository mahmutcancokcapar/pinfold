import { useState } from 'react';
import { ArrowsClockwise, Bell, SpeakerHigh, SpeakerSlash, Trash } from '@phosphor-icons/react';

import type { NoteReminder, RepeatRule } from '@/shared/types/note';

interface ReminderPopoverProps {
  activeReminder: NoteReminder | null;
  defaultSound: boolean;
  onSave: (remindAtIso: string, soundEnabled: boolean, repeatRule: RepeatRule) => Promise<void>;
  onDismiss: (reminderId: string) => Promise<void>;
  onClose: () => void;
}

const REPEAT_OPTIONS: { value: RepeatRule; label: string }[] = [
  { value: 'none', label: 'Tek sefer' },
  { value: 'daily', label: 'Her gün' },
  { value: 'weekdays', label: 'Hafta içi' },
  { value: 'weekly', label: 'Haftalık' },
];

function toLocalInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function ReminderPopover({
  activeReminder,
  defaultSound,
  onSave,
  onDismiss,
  onClose,
}: ReminderPopoverProps) {
  const initialDate = activeReminder
    ? new Date(activeReminder.remindAt)
    : new Date(Date.now() + 30 * 60_000);
  const [dateTimeValue, setDateTimeValue] = useState(toLocalInputValue(initialDate));
  const [soundEnabled, setSoundEnabled] = useState(
    activeReminder ? activeReminder.soundEnabled : defaultSound,
  );
  const [repeatRule, setRepeatRule] = useState<RepeatRule>(
    activeReminder ? activeReminder.repeatRule : 'none',
  );

  const scheduleOffset = async (minutes: number) => {
    const target = new Date(Date.now() + minutes * 60_000);
    await onSave(target.toISOString(), soundEnabled, repeatRule);
    onClose();
  };

  const scheduleTomorrowMorning = async () => {
    const target = new Date();
    target.setDate(target.getDate() + 1);
    target.setHours(9, 0, 0, 0);
    await onSave(target.toISOString(), soundEnabled, repeatRule);
    onClose();
  };

  const handleCustomSave = async () => {
    const parsed = new Date(dateTimeValue);
    if (Number.isNaN(parsed.getTime())) return;
    await onSave(parsed.toISOString(), soundEnabled, repeatRule);
    onClose();
  };

  return (
    <div
      className="flex w-64 flex-col gap-2.5 rounded-md border p-3 text-xs"
      style={{
        backgroundColor: 'var(--hub-surface)',
        borderColor: 'var(--hub-border)',
        color: 'var(--hub-ink)',
        boxShadow: 'var(--shadow-popover)',
      }}
    >
      <div className="flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 font-semibold">
          <Bell size={13} style={{ color: 'var(--hub-accent)' }} />
          <span>Hatırlatıcı</span>
        </span>
        <button
          type="button"
          title={soundEnabled ? 'Ses açık' : 'Ses kapalı'}
          onClick={() => setSoundEnabled((prev) => !prev)}
          className="flex h-6 w-6 items-center justify-center rounded-md hover:bg-black/5 dark:hover:bg-white/10"
          style={{ color: 'var(--hub-ink-muted)' }}
        >
          {soundEnabled ? <SpeakerHigh size={14.5} /> : <SpeakerSlash size={14.5} />}
        </button>
      </div>

      <div className="grid grid-cols-3 gap-1.5">
        <button
          type="button"
          onClick={() => void scheduleOffset(15)}
          className="rounded-md border px-2 py-1.5 text-[11px] font-medium hover:opacity-85"
          style={{ borderColor: 'var(--hub-border)', backgroundColor: 'var(--hub-sidebar)' }}
        >
          +15 dk
        </button>
        <button
          type="button"
          onClick={() => void scheduleOffset(60)}
          className="rounded-md border px-2 py-1.5 text-[11px] font-medium hover:opacity-85"
          style={{ borderColor: 'var(--hub-border)', backgroundColor: 'var(--hub-sidebar)' }}
        >
          +1 saat
        </button>
        <button
          type="button"
          onClick={() => void scheduleTomorrowMorning()}
          className="rounded-md border px-2 py-1.5 text-[11px] font-medium hover:opacity-85"
          style={{ borderColor: 'var(--hub-border)', backgroundColor: 'var(--hub-sidebar)' }}
        >
          Yarın 09:00
        </button>
      </div>

      <div className="flex flex-col gap-1.5">
        <div className="flex items-center gap-1 text-[10.5px] font-medium" style={{ color: 'var(--hub-ink-muted)' }}>
          <ArrowsClockwise size={11.5} />
          <span>Tekrarla</span>
        </div>
        <div className="grid grid-cols-2 gap-1">
          {REPEAT_OPTIONS.map((opt) => {
            const active = repeatRule === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => setRepeatRule(opt.value)}
                className="rounded-md border px-2 py-1 text-[11px] font-medium transition-colors"
                style={{
                  borderColor: active ? 'var(--hub-accent)' : 'var(--hub-border)',
                  backgroundColor: active ? 'var(--hub-accent-soft)' : 'var(--hub-sidebar)',
                  color: active ? 'var(--hub-accent)' : 'var(--hub-ink-muted)',
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <input
          type="datetime-local"
          value={dateTimeValue}
          onChange={(e) => setDateTimeValue(e.target.value)}
          className="w-full rounded-md border bg-transparent px-2 py-1.5 text-[11.5px] outline-none"
          style={{ borderColor: 'var(--hub-border-strong)', color: 'var(--hub-ink)' }}
        />
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handleCustomSave()}
            className="flex-1 rounded-md py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-95"
            style={{ backgroundColor: 'var(--hub-accent)' }}
          >
            Kaydet
          </button>
          {activeReminder && (
            <button
              type="button"
              title="Hatırlatıcıyı Kaldır"
              onClick={async () => {
                await onDismiss(activeReminder.id);
                onClose();
              }}
              className="flex h-7 w-7 items-center justify-center rounded-md"
              style={{ backgroundColor: 'var(--hub-danger-soft)', color: 'var(--hub-danger)' }}
            >
              <Trash size={14} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
