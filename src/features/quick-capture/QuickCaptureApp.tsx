import { useEffect, useRef, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { ArrowElbowDownLeft, ArrowSquareOut, Sparkle, X } from '@phosphor-icons/react';

import { pinfoldApi } from '@/shared/api/pinfold';
import { useAppSettings } from '@/shared/hooks/useTheme';
import { NOTE_PALETTE } from '@/shared/theme/palette';
import type { NoteColor } from '@/shared/types/note';

export function QuickCaptureApp() {
  const { settings } = useAppSettings();
  const [text, setText] = useState('');
  const [color, setColor] = useState<NoteColor>('butter');
  const [openWindow, setOpenWindow] = useState(false);
  const [saving, setSaving] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    setColor(settings.defaultColor);
  }, [settings.defaultColor]);

  useEffect(() => {
    requestAnimationFrame(() => {
      const win = getCurrentWindow();
      void win.show().then(() => {
        void win.setFocus();
        textareaRef.current?.focus();
      });
    });
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        void pinfoldApi.closeQuickCapture();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleSave = async () => {
    const trimmed = text.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    try {
      const lines = trimmed.split('\n');
      const firstLine = lines[0] ?? '';
      const rest = lines.slice(1).join('\n').trim();
      const title = lines.length > 1 ? firstLine.slice(0, 80) : '';
      const contentText = lines.length > 1 ? rest : trimmed;

      await pinfoldApi.createNote({
        title,
        contentText,
        color,
        openWindow,
      });
      await pinfoldApi.closeQuickCapture();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      data-note-color={color}
      className="paper-surface flex h-full flex-col overflow-hidden border"
      style={{
        backgroundColor: 'var(--note-bg)',
        borderColor: 'var(--note-border)',
        color: 'var(--note-ink)',
      }}
    >
      <header
        data-tauri-drag-region
        className="flex h-9 shrink-0 items-center justify-between border-b px-3"
        style={{
          backgroundColor: 'var(--note-header)',
          borderColor: 'var(--note-border)',
        }}
      >
        <div data-tauri-drag-region className="flex items-center gap-1.5 text-xs font-semibold">
          <Sparkle size={14.5} weight="duotone" style={{ color: 'var(--note-accent)' }} />
          <span>Hızlı Not</span>
        </div>

        <div className="flex items-center gap-1.5">
          {NOTE_PALETTE.map((item) => (
            <button
              key={item.id}
              type="button"
              title={item.label}
              onClick={() => setColor(item.id)}
              className="h-3.5 w-3.5 rounded-full transition-transform hover:scale-115"
              style={{
                backgroundColor: item.swatch,
                border: `1.5px solid ${item.swatchBorder}`,
                boxShadow: color === item.id ? '0 0 0 1.5px var(--note-header), 0 0 0 3px var(--note-accent)' : 'none',
              }}
            />
          ))}
          <button
            type="button"
            title="Kapat (Esc)"
            onClick={() => void pinfoldApi.closeQuickCapture()}
            className="ml-1 flex h-6 w-6 items-center justify-center rounded-md hover:bg-black/8 dark:hover:bg-white/12"
            style={{ color: 'var(--note-muted)' }}
          >
            <X size={14} />
          </button>
        </div>
      </header>

      <textarea
        ref={textareaRef}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            void handleSave();
          }
        }}
        placeholder="Aklındaki notu yaz… (Enter: kaydet, Shift+Enter: yeni satır)"
        className="min-h-0 flex-1 resize-none bg-transparent px-4 py-3 text-[14px] leading-relaxed outline-none select-text placeholder:opacity-55"
        style={{ color: 'var(--note-ink)' }}
      />

      <footer
        className="flex items-center justify-between border-t px-3 py-2 text-[11.5px]"
        style={{ borderColor: 'var(--note-border)', color: 'var(--note-muted)' }}
      >
        <label className="flex cursor-pointer items-center gap-1.5">
          <input
            type="checkbox"
            checked={openWindow}
            onChange={(e) => setOpenWindow(e.target.checked)}
            className="h-3.5 w-3.5 accent-[var(--note-accent)]"
          />
          <ArrowSquareOut size={13} />
          <span>Pencere olarak aç</span>
        </label>

        <button
          type="button"
          disabled={!text.trim() || saving}
          onClick={() => void handleSave()}
          className="inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold text-white transition-opacity hover:opacity-95 disabled:opacity-40"
          style={{ backgroundColor: 'var(--note-accent)' }}
        >
          <span>Kaydet</span>
          <ArrowElbowDownLeft size={13} />
        </button>
      </footer>
    </div>
  );
}
