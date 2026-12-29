import { useEffect, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { save } from '@tauri-apps/plugin-dialog';
import {
  Check,
  DownloadSimple,
  NotePencil,
  Trash,
  VideoCamera,
  X,
} from '@phosphor-icons/react';

import { pinfoldApi } from '@/shared/api/pinfold';
import { useAppSettings } from '@/shared/hooks/useTheme';
import type { PendingVideoPayload } from '@/shared/types/note';

function formatDuration(ms: number): string {
  const totalSec = Math.max(1, Math.round(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function VideoPreviewApp() {
  useAppSettings();
  const [payload, setPayload] = useState<PendingVideoPayload | null>(null);
  const [busy, setBusy] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void getCurrentWindow()
        .show()
        .then(() => void getCurrentWindow().setFocus());
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    let active = true;
    void pinfoldApi.getPendingVideo().then((data) => {
      if (!active) return;
      if (!data) {
        void pinfoldApi.closeVideoPreview();
        return;
      }
      setPayload(data);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        void pinfoldApi.closeVideoPreview();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleSaveMp4 = async () => {
    if (!payload || busy) return;
    const dest = await save({
      title: 'Ekran Kaydını MP4 Olarak Kaydet',
      defaultPath: `pinfold-kayit-${new Date().toISOString().slice(0, 10)}.mp4`,
      filters: [{ name: 'MP4 Video', extensions: ['mp4'] }],
    });
    if (!dest) return;
    setBusy(true);
    try {
      await pinfoldApi.saveRecordedVideo(dest);
      setSavedNotice('MP4 kaydedildi.');
    } finally {
      setBusy(false);
    }
  };

  const handleAttachToNote = async () => {
    if (!payload || busy) return;
    setBusy(true);
    try {
      await pinfoldApi.attachRecordedVideoToNote();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="flex h-full flex-col overflow-hidden rounded-md border"
      style={{
        backgroundColor: 'var(--hub-surface)',
        borderColor: 'var(--hub-border-strong)',
        color: 'var(--hub-ink)',
      }}
    >
      <header
        data-tauri-drag-region
        className="flex h-11 shrink-0 items-center justify-between border-b px-3.5"
        style={{
          backgroundColor: 'var(--hub-sidebar)',
          borderColor: 'var(--hub-border)',
        }}
      >
        <div data-tauri-drag-region className="flex items-center gap-2">
          <VideoCamera size={16} weight="duotone" style={{ color: 'var(--hub-accent)' }} />
          <span data-tauri-drag-region className="text-[13px] font-semibold">
            Ekran Kaydı Önizleme
          </span>
          {payload && (
            <span
              className="rounded-sm px-1.5 py-0.5 font-mono text-[10.5px]"
              style={{
                backgroundColor: 'var(--hub-surface)',
                color: 'var(--hub-ink-muted)',
              }}
            >
              {payload.width}×{payload.height} · {formatDuration(payload.durationMs)} ·{' '}
              {formatSize(payload.sizeBytes)}
            </span>
          )}
        </div>
        <button
          type="button"
          aria-label="Kapat"
          onClick={() => void pinfoldApi.closeVideoPreview()}
          className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-black/5 dark:hover:bg-white/10"
          style={{ color: 'var(--hub-ink-muted)' }}
        >
          <X size={15} />
        </button>
      </header>

      <div
        className="flex min-h-0 flex-1 items-center justify-center p-4"
        style={{ backgroundColor: 'var(--hub-bg)' }}
      >
        {payload ? (
          <video
            src={payload.videoUrl}
            controls
            autoPlay
            className="max-h-full max-w-full rounded-md border bg-black shadow-sm"
            style={{ borderColor: 'var(--hub-border)' }}
          />
        ) : (
          <span className="text-xs" style={{ color: 'var(--hub-ink-subtle)' }}>
            Video hazırlanıyor…
          </span>
        )}
      </div>

      <footer
        className="flex shrink-0 items-center justify-between gap-2 border-t px-4 py-3"
        style={{
          backgroundColor: 'var(--hub-sidebar)',
          borderColor: 'var(--hub-border)',
        }}
      >
        <button
          type="button"
          disabled={busy}
          onClick={() => void pinfoldApi.closeVideoPreview()}
          className="inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-xs font-medium transition-colors hover:bg-red-500/10 disabled:opacity-50"
          style={{
            borderColor: 'var(--hub-border-strong)',
            color: 'var(--hub-danger)',
          }}
        >
          <Trash size={14} />
          <span>Sil ve Kapat</span>
        </button>

        <div className="flex items-center gap-2">
          {savedNotice && (
            <span
              className="inline-flex items-center gap-1 text-xs font-medium"
              style={{ color: 'var(--hub-accent)' }}
            >
              <Check size={13} />
              <span>{savedNotice}</span>
            </span>
          )}
          <button
            type="button"
            disabled={busy || !payload}
            onClick={() => void handleSaveMp4()}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-xs font-medium transition-colors hover:opacity-90 disabled:opacity-50"
            style={{
              borderColor: 'var(--hub-border-strong)',
              backgroundColor: 'var(--hub-surface)',
              color: 'var(--hub-ink)',
            }}
          >
            <DownloadSimple size={14} />
            <span>MP4 Kaydet</span>
          </button>
          <button
            type="button"
            disabled={busy || !payload}
            onClick={() => void handleAttachToNote()}
            className="inline-flex h-8 items-center gap-1.5 rounded-md px-3.5 text-xs font-semibold text-white transition-all hover:brightness-105 disabled:opacity-50"
            style={{ backgroundColor: 'var(--hub-accent)' }}
          >
            <NotePencil size={14} />
            <span>Yapışkan Nota Ekle</span>
          </button>
        </div>
      </footer>
    </div>
  );
}
