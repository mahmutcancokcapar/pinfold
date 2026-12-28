import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  BellRinging,
  Camera,
  ClipboardText,
  GearSix,
  Keyboard,
  Minus,
  Sparkle,
  Square,
  Stack,
  X,
} from '@phosphor-icons/react';

import pinfoldLogo from '@/assets/pinfold-logo.png';

interface HubTitlebarProps {
  missedCount: number;
  clipboardShortcut: string;
  gatherShortcut: string;
  onOpenMissedReminders: () => void;
  onOpenQuickCapture: () => void;
  onCaptureScreenshot: () => void;
  onOpenClipboard: () => void;
  onGatherWindows: () => void;
  onOpenShortcuts: () => void;
  onOpenSettings: () => void;
}

export function HubTitlebar({
  missedCount,
  clipboardShortcut,
  gatherShortcut,
  onOpenMissedReminders,
  onOpenQuickCapture,
  onCaptureScreenshot,
  onOpenClipboard,
  onGatherWindows,
  onOpenShortcuts,
  onOpenSettings,
}: HubTitlebarProps) {
  const appWindow = getCurrentWindow();

  return (
    <header
      data-tauri-drag-region
      className="flex h-11 shrink-0 items-center justify-between border-b px-3"
      style={{
        backgroundColor: 'var(--hub-sidebar)',
        borderColor: 'var(--hub-border)',
      }}
    >
      <div data-tauri-drag-region className="flex items-center gap-2.5 pl-1">
        <img
          src={pinfoldLogo}
          alt="Pinfold"
          draggable={false}
          className="h-6 w-6 object-contain"
        />
        <span
          data-tauri-drag-region
          className="text-[13.5px] font-semibold tracking-tight"
          style={{ color: 'var(--hub-ink)' }}
        >
          Pinfold
        </span>
      </div>

      <div className="flex items-center gap-1">
        {missedCount > 0 && (
          <button
            type="button"
            title="Kaçırılan Hatırlatıcılar"
            onClick={onOpenMissedReminders}
            className="flex h-7 items-center gap-1.5 rounded-md px-2 text-xs font-semibold transition-colors"
            style={{
              backgroundColor: 'var(--hub-accent-soft)',
              color: 'var(--hub-accent)',
            }}
          >
            <BellRinging size={14.5} weight="duotone" />
            <span>{missedCount}</span>
          </button>
        )}

        <button
          type="button"
          title="Hızlı Not (Quick Capture)"
          onClick={onOpenQuickCapture}
          className="flex h-7 items-center gap-1.5 rounded-md px-2 text-xs font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/10"
          style={{ color: 'var(--hub-ink-muted)' }}
        >
          <Sparkle size={14.5} weight="duotone" style={{ color: 'var(--hub-accent)' }} />
          <span className="hidden md:inline">Hızlı Not</span>
        </button>

        <button
          type="button"
          title="Ekran Görüntüsünden Not Al"
          onClick={onCaptureScreenshot}
          className="flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-black/5 dark:hover:bg-white/10"
          style={{ color: 'var(--hub-ink-muted)' }}
        >
          <Camera size={15} />
        </button>

        <button
          type="button"
          title={`Pano Geçmişi (${clipboardShortcut})`}
          onClick={onOpenClipboard}
          className="flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-black/5 dark:hover:bg-white/10"
          style={{ color: 'var(--hub-ink-muted)' }}
        >
          <ClipboardText size={15.5} />
        </button>

        <button
          type="button"
          title={`Açık Not Pencerelerini Topla (${gatherShortcut})`}
          onClick={onGatherWindows}
          className="flex h-7 items-center gap-1.5 rounded-md px-2 text-xs font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/10"
          style={{ color: 'var(--hub-ink-muted)' }}
        >
          <Stack size={15} />
          <span className="hidden sm:inline">Pencereleri Topla</span>
        </button>

        <button
          type="button"
          title="Klavye Kısayolları (Ctrl+/)"
          onClick={onOpenShortcuts}
          className="flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-black/5 dark:hover:bg-white/10"
          style={{ color: 'var(--hub-ink-muted)' }}
        >
          <Keyboard size={15.5} />
        </button>

        <button
          type="button"
          title="Ayarlar (Ctrl+,)"
          onClick={onOpenSettings}
          className="flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-black/5 dark:hover:bg-white/10"
          style={{ color: 'var(--hub-ink-muted)' }}
        >
          <GearSix size={15.5} />
        </button>

        <div className="mx-1 h-4 w-px" style={{ backgroundColor: 'var(--hub-border-strong)' }} />

        <button
          type="button"
          aria-label="Simge Durumuna Küçült"
          onClick={() => void appWindow.minimize()}
          className="flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-black/5 dark:hover:bg-white/10"
          style={{ color: 'var(--hub-ink-muted)' }}
        >
          <Minus size={14} />
        </button>
        <button
          type="button"
          aria-label="Ekranı Kapla"
          onClick={() => void appWindow.toggleMaximize()}
          className="flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-black/5 dark:hover:bg-white/10"
          style={{ color: 'var(--hub-ink-muted)' }}
        >
          <Square size={12} />
        </button>
        <button
          type="button"
          aria-label="Kapat"
          onClick={() => void appWindow.close()}
          className="flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-red-500/15 hover:text-red-600 dark:hover:text-red-400"
          style={{ color: 'var(--hub-ink-muted)' }}
        >
          <X size={15} />
        </button>
      </div>
    </header>
  );
}
