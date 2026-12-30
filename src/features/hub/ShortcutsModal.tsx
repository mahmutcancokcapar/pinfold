import { GearSix, Keyboard, X } from '@phosphor-icons/react';

import type { AppSettings } from '@/shared/types/note';
import { formatShortcutLabel } from '@/shared/utils/platform';

interface ShortcutsModalProps {
  settings: AppSettings;
  onEditShortcuts: () => void;
  onClose: () => void;
}

interface ShortcutRow {
  keys: string;
  label: string;
}

export function ShortcutsModal({
  settings,
  onEditShortcuts,
  onClose,
}: ShortcutsModalProps) {
  const sections: { title: string; items: ShortcutRow[] }[] = [
    {
      title: 'Sistem Geneli (Global)',
      items: [
        { keys: settings.quickCaptureShortcut, label: 'Hızlı Not (Quick Capture)' },
        { keys: settings.screenshotShortcut, label: 'Ekran Görüntüsü, Video, OCR & Renk Al' },
        { keys: settings.clipboardShortcut, label: 'Pano Geçmişini Aç / Gizle' },
        { keys: settings.hubShortcut, label: "Hub'ı Öne Getir / Gizle" },
        { keys: settings.gatherShortcut, label: 'Açık Not Pencerelerini Topla' },
      ],
    },
    {
      title: 'Hub İçi',
      items: [
        { keys: 'Ctrl+N', label: 'Yeni Yapışkan Not' },
        { keys: 'Ctrl+K', label: 'Notlarda Ara' },
        { keys: 'Ctrl+1 / 2 / 3', label: 'Tüm Notlar / Arşiv / Çöp Kutusu' },
        { keys: 'Ctrl+Shift+V', label: 'Kart / Liste Görünümü' },
        { keys: 'Ctrl+,', label: 'Ayarları Aç / Kapat' },
        { keys: 'Ctrl+/', label: 'Klavye Kısayolları Kılavuzu' },
      ],
    },
    {
      title: 'Yapışkan Not Penceresi',
      items: [
        { keys: 'Ctrl+F', label: 'Not İçinde Ara' },
        { keys: 'Ctrl+S', label: 'Anında Kaydet' },
        { keys: 'Ctrl+W', label: 'Pencereyi Gizle (Not Silinmez)' },
        { keys: 'Ctrl+Shift+P', label: 'Her Zaman Üstte (Pin)' },
        { keys: 'Ctrl+M', label: 'Başlığa Katla / Genişlet' },
        { keys: 'Ctrl+Shift+M', label: 'Zengin Metin ↔ Düz Metin' },
        { keys: 'Ctrl+Shift+R', label: 'Hatırlatıcı Kur' },
        { keys: 'Ctrl+Shift+T', label: 'Odak Sayacı Başlat / Yönet' },
        { keys: 'Ctrl+Shift+H', label: 'Sürüm Geçmişi' },
        { keys: 'Ctrl+Shift+L', label: 'Notu PIN ile Kilitle' },
        { keys: 'Ctrl+Alt+↑ / ↓', label: 'Opaklığı %10 Artır / Azalt' },
        { keys: 'Ctrl+Shift+O', label: "Hub'a Dön" },
      ],
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[82vh] w-full max-w-xl flex-col overflow-hidden rounded-md border"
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
            <Keyboard size={16} style={{ color: 'var(--hub-accent)' }} />
            <h2 className="text-sm font-semibold">Klavye Kısayolları</h2>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                onClose();
                onEditShortcuts();
              }}
              className="inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-[11.5px] font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/10"
              style={{
                borderColor: 'var(--hub-border-strong)',
                color: 'var(--hub-ink-muted)',
              }}
            >
              <GearSix size={13.5} />
              <span>Düzenle</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-black/5 dark:hover:bg-white/10"
              style={{ color: 'var(--hub-ink-muted)' }}
            >
              <X size={15} />
            </button>
          </div>
        </header>

        <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-5">
          {sections.map((section) => (
            <section key={section.title}>
              <h3
                className="mb-2 text-[11px] font-semibold tracking-wider uppercase"
                style={{ color: 'var(--hub-ink-subtle)' }}
              >
                {section.title}
              </h3>
              <div className="flex flex-col gap-1.5">
                {section.items.map((item) => (
                  <div
                    key={item.label}
                    className="flex items-center justify-between gap-4 rounded-md px-3 py-1.5 text-xs"
                    style={{ backgroundColor: 'var(--hub-sidebar)' }}
                  >
                    <span>{item.label}</span>
                    <kbd
                      className="shrink-0 rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold"
                      style={{
                        backgroundColor: 'var(--hub-surface)',
                        borderColor: 'var(--hub-border-strong)',
                        color: 'var(--hub-accent)',
                      }}
                    >
                      {formatShortcutLabel(item.keys)}
                    </kbd>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
