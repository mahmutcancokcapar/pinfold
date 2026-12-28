import { useState } from 'react';
import { relaunch } from '@tauri-apps/plugin-process';
import { check } from '@tauri-apps/plugin-updater';
import { RefreshCw, X } from 'lucide-react';

import { pinfoldApi } from '@/shared/api/pinfold';
import { NOTE_PALETTE } from '@/shared/theme/palette';
import type { AppSettings, NoteColor, ThemeMode } from '@/shared/types/note';

interface SettingsDrawerProps {
  settings: AppSettings;
  onUpdate: (patch: Partial<AppSettings>) => Promise<void>;
  onClose: () => void;
}

const THEME_OPTIONS: { value: ThemeMode; label: string }[] = [
  { value: 'system', label: 'Sistem' },
  { value: 'light', label: 'Açık' },
  { value: 'dark', label: 'Koyu' },
];

export function SettingsDrawer({ settings, onUpdate, onClose }: SettingsDrawerProps) {
  const [updateMessage, setUpdateMessage] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const handleCheckUpdate = async () => {
    setChecking(true);
    setUpdateMessage(null);
    try {
      const update = await check();
      if (!update) {
        setUpdateMessage('Pinfold güncel (v0.1.0).');
        return;
      }
      setUpdateMessage(`Yeni sürüm bulundu: v${update.version}. Yedek alınıp indiriliyor…`);
      await pinfoldApi.prepareForUpdate();
      await update.downloadAndInstall();
      await relaunch();
    } catch {
      setUpdateMessage('Güncelleme sunucusu henüz yapılandırılmadı veya erişilemiyor.');
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/25 backdrop-blur-[1px]" onClick={onClose}>
      <aside
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-80 flex-col border-l p-5"
        style={{
          backgroundColor: 'var(--hub-surface)',
          borderColor: 'var(--hub-border)',
          color: 'var(--hub-ink)',
          boxShadow: 'var(--shadow-popover)',
        }}
      >
        <div className="flex items-center justify-between pb-4 border-b" style={{ borderColor: 'var(--hub-border)' }}>
          <h2 className="text-[15px] font-semibold">Ayarlar</h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-black/5 dark:hover:bg-white/10"
            style={{ color: 'var(--hub-ink-muted)' }}
          >
            <X size={15} />
          </button>
        </div>

        <div className="mt-5 flex flex-1 flex-col gap-6 overflow-y-auto">
          <section>
            <label className="text-xs font-semibold tracking-wide uppercase" style={{ color: 'var(--hub-ink-muted)' }}>
              Tema
            </label>
            <div
              className="mt-2 grid grid-cols-3 gap-1 rounded-xl p-1"
              style={{ backgroundColor: 'var(--hub-sidebar)' }}
            >
              {THEME_OPTIONS.map((option) => {
                const active = settings.theme === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => void onUpdate({ theme: option.value })}
                    className="rounded-lg py-1.5 text-xs font-medium transition-colors"
                    style={{
                      backgroundColor: active ? 'var(--hub-surface)' : 'transparent',
                      color: active ? 'var(--hub-ink)' : 'var(--hub-ink-muted)',
                      boxShadow: active ? 'var(--shadow-card)' : 'none',
                    }}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </section>

          <section>
            <label className="text-xs font-semibold tracking-wide uppercase" style={{ color: 'var(--hub-ink-muted)' }}>
              Varsayılan Not Rengi
            </label>
            <div className="mt-2.5 flex items-center gap-2">
              {NOTE_PALETTE.map((item) => {
                const selected = settings.defaultColor === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    title={item.label}
                    onClick={() => void onUpdate({ defaultColor: item.id as NoteColor })}
                    className="h-6 w-6 rounded-full transition-transform hover:scale-110"
                    style={{
                      backgroundColor: item.swatch,
                      border: `1.5px solid ${item.swatchBorder}`,
                      boxShadow: selected
                        ? '0 0 0 2px var(--hub-surface), 0 0 0 3.5px var(--hub-accent)'
                        : 'none',
                    }}
                  />
                );
              })}
            </div>
          </section>

          <section className="flex flex-col gap-3">
            <label className="flex cursor-pointer items-center justify-between gap-3">
              <span className="text-[13px]" style={{ color: 'var(--hub-ink)' }}>
                Açılışta açık notları geri yükle
              </span>
              <input
                type="checkbox"
                checked={settings.restoreOpenNotes}
                onChange={(e) => void onUpdate({ restoreOpenNotes: e.target.checked })}
                className="h-4 w-4 accent-[var(--hub-accent)]"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between gap-3">
              <span className="text-[13px]" style={{ color: 'var(--hub-ink)' }}>
                Güncellemeleri otomatik kontrol et
              </span>
              <input
                type="checkbox"
                checked={settings.autoCheckUpdates}
                onChange={(e) => void onUpdate({ autoCheckUpdates: e.target.checked })}
                className="h-4 w-4 accent-[var(--hub-accent)]"
              />
            </label>
          </section>

          <section className="border-t pt-4" style={{ borderColor: 'var(--hub-border)' }}>
            <button
              type="button"
              disabled={checking}
              onClick={() => void handleCheckUpdate()}
              className="flex w-full items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium transition-colors hover:opacity-90 disabled:opacity-50"
              style={{
                borderColor: 'var(--hub-border-strong)',
                backgroundColor: 'var(--hub-sidebar)',
                color: 'var(--hub-ink)',
              }}
            >
              <RefreshCw size={13.5} className={checking ? 'animate-spin' : ''} />
              <span>{checking ? 'Kontrol ediliyor…' : 'Güncellemeleri Kontrol Et'}</span>
            </button>
            {updateMessage && (
              <p className="mt-2 text-xs leading-relaxed" style={{ color: 'var(--hub-ink-muted)' }}>
                {updateMessage}
              </p>
            )}
          </section>
        </div>

        <footer className="border-t pt-3 text-[11.5px]" style={{ borderColor: 'var(--hub-border)', color: 'var(--hub-ink-subtle)' }}>
          Pinfold v0.1.0 · Veriler yalnızca bu cihazda saklanır.
        </footer>
      </aside>
    </div>
  );
}
