import { useEffect, useState } from 'react';
import { relaunch } from '@tauri-apps/plugin-process';
import { check, type Update } from '@tauri-apps/plugin-updater';
import { DownloadSimple, X } from '@phosphor-icons/react';

import { pinfoldApi } from '@/shared/api/pinfold';

interface UpdateBannerProps {
  enabled: boolean;
}

const DAILY_CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;

export function UpdateBanner({ enabled }: UpdateBannerProps) {
  const [availableUpdate, setAvailableUpdate] = useState<Update | null>(null);
  const [installing, setInstalling] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) return;

    let active = true;

    const runCheck = async () => {
      try {
        const update = await check();
        if (active && update) {
          setAvailableUpdate(update);
        }
      } catch {
        return;
      }
    };

    const initialTimer = window.setTimeout(() => {
      void runCheck();
    }, 3000);
    const intervalId = window.setInterval(() => {
      void runCheck();
    }, DAILY_CHECK_INTERVAL_MS);

    return () => {
      active = false;
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
    };
  }, [enabled]);

  if (!availableUpdate) {
    return null;
  }

  const handleInstall = async () => {
    setInstalling(true);
    setProgress(null);
    setErrorMessage(null);
    try {
      await pinfoldApi.prepareForUpdate();
      let downloaded = 0;
      let total = 0;
      await availableUpdate.downloadAndInstall((event) => {
        if (event.event === 'Started') {
          total = event.data.contentLength ?? 0;
          downloaded = 0;
          setProgress(0);
        } else if (event.event === 'Progress') {
          downloaded += event.data.chunkLength;
          if (total > 0) {
            setProgress(Math.min(100, Math.round((downloaded / total) * 100)));
          }
        } else if (event.event === 'Finished') {
          setProgress(100);
        }
      });
      await relaunch();
    } catch {
      setErrorMessage('Güncelleme kurulamadı. Verilerin korundu, daha sonra tekrar deneyebilirsin.');
      setInstalling(false);
      setProgress(null);
    }
  };

  return (
    <div
      className="flex items-center justify-between gap-3 border-b px-6 py-2.5 text-xs"
      style={{
        backgroundColor: 'var(--hub-accent-soft)',
        borderColor: 'var(--hub-border)',
        color: 'var(--hub-ink)',
      }}
    >
      <div className="flex items-center gap-2">
        <DownloadSimple size={15} weight="duotone" style={{ color: 'var(--hub-accent)' }} />
        <span className="font-medium">
          {errorMessage ?? `Yeni Pinfold sürümü hazır: v${availableUpdate.version}`}
        </span>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={installing}
          onClick={() => void handleInstall()}
          className="rounded-md px-3 py-1 font-semibold text-white transition-opacity hover:opacity-95 disabled:opacity-50"
          style={{ backgroundColor: 'var(--hub-accent)' }}
        >
          {installing
            ? progress !== null
              ? `İndiriliyor… %${progress}`
              : 'Yedekleniyor ve kuruluyor…'
            : 'Güncelle'}
        </button>
        <button
          type="button"
          disabled={installing}
          onClick={() => setAvailableUpdate(null)}
          className="inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-50"
          style={{ color: 'var(--hub-ink-muted)' }}
        >
          <span>Sonra</span>
          <X size={13} />
        </button>
      </div>
    </div>
  );
}
