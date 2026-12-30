import { useCallback, useEffect, useRef, useState } from 'react';
import { convertFileSrc } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  Broom,
  Check,
  ClipboardText,
  Code,
  Copy,
  Eyedropper,
  ImageSquare,
  LinkSimple,
  MagnifyingGlass,
  NotePencil,
  Palette,
  Pause,
  Play,
  PushPin,
  Tag,
  TextAlignLeft,
  Trash,
  X,
} from '@phosphor-icons/react';

import { pinfoldApi } from '@/shared/api/pinfold';
import { useAppSettings } from '@/shared/hooks/useTheme';
import type { ClipboardItem, ClipboardKind } from '@/shared/types/note';

type FilterTab = 'all' | 'text' | 'link' | 'code' | 'image' | 'pinned';

const FILTER_TABS: { id: FilterTab; label: string }[] = [
  { id: 'all', label: 'Tümü' },
  { id: 'text', label: 'Metin' },
  { id: 'link', label: 'Link' },
  { id: 'code', label: 'Kod' },
  { id: 'image', label: 'Görsel' },
  { id: 'pinned', label: 'Sabitli' },
];

function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 1) return 'Az önce';
  if (diffMin < 60) return `${diffMin} dk`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} sa`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Dün';
  if (diffDays < 7) return `${diffDays} gün`;
  return new Date(iso).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
}

function kindMeta(kind: ClipboardKind): { label: string; icon: typeof TextAlignLeft } {
  switch (kind) {
    case 'link':
      return { label: 'Link', icon: LinkSimple };
    case 'code':
      return { label: 'Kod', icon: Code };
    case 'color':
      return { label: 'Renk', icon: Palette };
    case 'image':
      return { label: 'Görsel', icon: ImageSquare };
    default:
      return { label: 'Metin', icon: TextAlignLeft };
  }
}

export function ClipboardApp() {
  useAppSettings();
  const [items, setItems] = useState<ClipboardItem[]>([]);
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<FilterTab>('all');
  const [paused, setPaused] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [editingLabelId, setEditingLabelId] = useState<string | null>(null);
  const [labelDraft, setLabelDraft] = useState('');

  const searchRef = useRef<HTMLInputElement | null>(null);
  const labelInputRef = useRef<HTMLInputElement | null>(null);
  const itemRefs = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void getCurrentWindow()
        .show()
        .then(() => {
          void getCurrentWindow().setFocus();
          searchRef.current?.focus();
        });
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const loadItems = useCallback(async () => {
    try {
      const filter =
        tab === 'pinned'
          ? { query: query.trim() || undefined, pinnedOnly: true }
          : tab === 'all'
            ? { query: query.trim() || undefined }
            : { query: query.trim() || undefined, kind: tab as ClipboardKind };
      const list = await pinfoldApi.listClipboardItems(filter);
      setItems(list);
      setErrorMessage(null);
      setActiveIndex((prev) => (list.length === 0 ? 0 : Math.min(prev, list.length - 1)));
    } catch {
      setItems([]);
      setErrorMessage('Pano geçmişini görmek için önce hesabına giriş yapmalısın.');
    } finally {
      setLoading(false);
    }
  }, [query, tab]);

  useEffect(() => {
    void pinfoldApi.getClipboardPaused().then(setPaused).catch(() => undefined);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadItems();
    }, query ? 80 : 0);
    return () => window.clearTimeout(timer);
  }, [loadItems, query]);

  useEffect(() => {
    const unlisten = pinfoldApi.onClipboardChanged(() => {
      void loadItems();
    });
    return () => {
      void unlisten.then((fn) => fn());
    };
  }, [loadItems]);

  useEffect(() => {
    itemRefs.current[activeIndex]?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  const handleClose = useCallback(() => {
    void pinfoldApi.closeClipboardWindow();
  }, []);

  const handlePaste = useCallback(async (item: ClipboardItem) => {
    await pinfoldApi.copyClipboardItem(item.id, true);
  }, []);

  const handleCopyOnly = useCallback(
    async (item: ClipboardItem) => {
      await pinfoldApi.copyClipboardItem(item.id, false);
      handleClose();
    },
    [handleClose],
  );

  const handleConvertToNote = useCallback(
    async (item: ClipboardItem) => {
      await pinfoldApi.convertClipboardToNote(item.id);
      handleClose();
    },
    [handleClose],
  );

  const handleTogglePin = useCallback(async (item: ClipboardItem) => {
    await pinfoldApi.toggleClipboardPin(item.id);
  }, []);

  const handleDelete = useCallback(async (item: ClipboardItem) => {
    await pinfoldApi.deleteClipboardItem(item.id);
  }, []);

  const handleTogglePause = useCallback(async () => {
    const next = await pinfoldApi.setClipboardPaused(!paused);
    setPaused(next);
  }, [paused]);

  const handleClearUnpinned = useCallback(async () => {
    await pinfoldApi.clearClipboardHistory();
  }, []);

  const startEditLabel = useCallback((item: ClipboardItem) => {
    setEditingLabelId(item.id);
    setLabelDraft(item.label);
    window.setTimeout(() => {
      labelInputRef.current?.focus();
      labelInputRef.current?.select();
    }, 0);
  }, []);

  const commitLabel = useCallback(async () => {
    if (!editingLabelId) return;
    const id = editingLabelId;
    const next = labelDraft;
    setEditingLabelId(null);
    await pinfoldApi.setClipboardLabel(id, next);
  }, [editingLabelId, labelDraft]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (editingLabelId) return;

      if (event.key === 'Escape') {
        event.preventDefault();
        if (query) {
          setQuery('');
        } else {
          handleClose();
        }
        return;
      }

      if (items.length === 0) return;

      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setActiveIndex((prev) => (prev + 1) % items.length);
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setActiveIndex((prev) => (prev - 1 + items.length) % items.length);
      } else if (event.key === 'Enter' && !event.shiftKey) {
        const current = items[activeIndex];
        if (current) {
          event.preventDefault();
          void handlePaste(current);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeIndex, editingLabelId, handleClose, handlePaste, items, query]);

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
        className="flex h-11 shrink-0 items-center justify-between border-b px-3"
        style={{
          backgroundColor: 'var(--hub-sidebar)',
          borderColor: 'var(--hub-border)',
        }}
      >
        <div data-tauri-drag-region className="flex items-center gap-2">
          <ClipboardText size={16} weight="duotone" style={{ color: 'var(--hub-accent)' }} />
          <span data-tauri-drag-region className="text-[13px] font-semibold tracking-tight">
            Pano Geçmişi
          </span>
          {paused && (
            <span
              className="rounded-md px-1.5 py-0.5 text-[10px] font-semibold"
              style={{
                backgroundColor: 'var(--hub-accent-soft)',
                color: 'var(--hub-accent)',
              }}
            >
              Duraklatıldı
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            title="Ekrandan Renk Al (Damlalık)"
            onClick={() => void pinfoldApi.openColorPicker()}
            className="flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-black/5 dark:hover:bg-white/10"
            style={{ color: 'var(--hub-ink-muted)' }}
          >
            <Eyedropper size={14.5} />
          </button>

          <button
            type="button"
            title={paused ? 'Pano Kaydını Sürdür' : 'Pano Kaydını Duraklat (Gizlilik Modu)'}
            onClick={() => void handleTogglePause()}
            className="flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/10"
            style={{
              color: paused ? 'var(--hub-accent)' : 'var(--hub-ink-muted)',
              backgroundColor: paused ? 'var(--hub-accent-soft)' : 'transparent',
            }}
          >
            {paused ? <Play size={13} weight="fill" /> : <Pause size={13} />}
            <span>{paused ? 'Sürdür' : 'Duraklat'}</span>
          </button>

          <button
            type="button"
            title="Sabitlenmemiş Geçmişi Temizle"
            onClick={() => void handleClearUnpinned()}
            className="flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-black/5 dark:hover:bg-white/10"
            style={{ color: 'var(--hub-ink-muted)' }}
          >
            <Broom size={14.5} />
          </button>

          <button
            type="button"
            aria-label="Kapat"
            onClick={handleClose}
            className="flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-black/5 dark:hover:bg-white/10"
            style={{ color: 'var(--hub-ink-muted)' }}
          >
            <X size={14.5} />
          </button>
        </div>
      </header>

      <div
        className="flex flex-col gap-2 border-b px-3 py-2.5"
        style={{ borderColor: 'var(--hub-border)', backgroundColor: 'var(--hub-bg)' }}
      >
        <div
          className="flex items-center gap-2 rounded-md border px-2.5 py-1.5"
          style={{
            backgroundColor: 'var(--hub-surface)',
            borderColor: 'var(--hub-border-strong)',
          }}
        >
          <MagnifyingGlass size={14.5} style={{ color: 'var(--hub-ink-subtle)' }} />
          <input
            ref={searchRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            placeholder="Pano geçmişinde ara..."
            className="w-full bg-transparent text-[13px] outline-none placeholder:opacity-60"
            style={{ color: 'var(--hub-ink)' }}
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                searchRef.current?.focus();
              }}
              className="flex h-5 w-5 items-center justify-center rounded-md hover:bg-black/5 dark:hover:bg-white/10"
              style={{ color: 'var(--hub-ink-subtle)' }}
            >
              <X size={12} />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 overflow-x-auto">
          {FILTER_TABS.map((entry) => {
            const active = tab === entry.id;
            return (
              <button
                key={entry.id}
                type="button"
                onClick={() => {
                  setTab(entry.id);
                  setActiveIndex(0);
                }}
                className="shrink-0 rounded-md px-2.5 py-1 text-[11.5px] font-medium transition-colors"
                style={{
                  backgroundColor: active ? 'var(--hub-accent-soft)' : 'transparent',
                  color: active ? 'var(--hub-accent)' : 'var(--hub-ink-muted)',
                }}
              >
                {entry.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2" style={{ backgroundColor: 'var(--hub-bg)' }}>
        {errorMessage ? (
          <div
            className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center text-xs"
            style={{ color: 'var(--hub-ink-muted)' }}
          >
            <ClipboardText size={28} weight="duotone" style={{ color: 'var(--hub-ink-subtle)' }} />
            <p>{errorMessage}</p>
          </div>
        ) : loading ? (
          <div className="flex h-full items-center justify-center text-xs" style={{ color: 'var(--hub-ink-subtle)' }}>
            Yükleniyor...
          </div>
        ) : items.length === 0 ? (
          <div
            className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center"
            style={{ color: 'var(--hub-ink-muted)' }}
          >
            <ClipboardText size={28} weight="duotone" style={{ color: 'var(--hub-ink-subtle)' }} />
            <p className="text-[13px] font-medium">
              {query || tab !== 'all' ? 'Eşleşen pano öğesi yok' : 'Pano geçmişi henüz boş'}
            </p>
            <p className="text-[11.5px]" style={{ color: 'var(--hub-ink-subtle)' }}>
              Herhangi bir metin, kod, link veya görsel kopyaladığında şifreli olarak buraya kaydedilir.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-1.5">
            {items.map((item, idx) => {
              const selected = idx === activeIndex;
              const meta = kindMeta(item.kind);
              const KindIcon = meta.icon;
              const imageUrl =
                item.kind === 'image' && item.imageFile
                  ? convertFileSrc(item.imageFile, 'pinfold-media')
                  : null;

              return (
                <div
                  key={item.id}
                  ref={(el) => {
                    itemRefs.current[idx] = el;
                  }}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => {
                    if (editingLabelId !== item.id) {
                      void handlePaste(item);
                    }
                  }}
                  className="group relative flex cursor-pointer flex-col gap-1.5 rounded-md border p-2.5 transition-colors"
                  style={{
                    backgroundColor: selected ? 'var(--hub-surface)' : 'transparent',
                    borderColor: selected ? 'var(--hub-accent)' : 'var(--hub-border)',
                    boxShadow: selected ? 'var(--shadow-card)' : 'none',
                  }}
                >
                  {editingLabelId === item.id ? (
                    <div
                      className="flex items-center gap-1.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <Tag size={13} style={{ color: 'var(--hub-accent)' }} />
                      <input
                        ref={labelInputRef}
                        type="text"
                        value={labelDraft}
                        maxLength={80}
                        onChange={(e) => setLabelDraft(e.target.value)}
                        onBlur={() => void commitLabel()}
                        onKeyDown={(e) => {
                          e.stopPropagation();
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void commitLabel();
                          } else if (e.key === 'Escape') {
                            e.preventDefault();
                            setEditingLabelId(null);
                          }
                        }}
                        placeholder="Etiket yaz (ör. Sunucu şifresi)…"
                        className="flex-1 rounded-md border px-2 py-0.5 text-[11.5px] font-medium outline-none"
                        style={{
                          backgroundColor: 'var(--hub-bg)',
                          borderColor: 'var(--hub-accent)',
                          color: 'var(--hub-ink)',
                        }}
                      />
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          void commitLabel();
                        }}
                        className="flex h-6 w-6 items-center justify-center rounded-md text-white"
                        style={{ backgroundColor: 'var(--hub-accent)' }}
                      >
                        <Check size={12.5} />
                      </button>
                    </div>
                  ) : item.label ? (
                    <div className="flex items-center">
                      <button
                        type="button"
                        title="Etiketi Düzenle"
                        onClick={(e) => {
                          e.stopPropagation();
                          startEditLabel(item);
                        }}
                        className="inline-flex max-w-full items-center gap-1 rounded-sm px-1.5 py-0.5 text-[11px] font-semibold transition-opacity hover:opacity-85"
                        style={{
                          backgroundColor: 'var(--hub-accent-soft)',
                          color: 'var(--hub-accent)',
                        }}
                      >
                        <Tag size={11.5} weight="duotone" className="shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </button>
                    </div>
                  ) : null}

                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      {item.kind === 'color' ? (
                        <div className="flex items-center gap-2.5">
                          <span
                            className="h-7 w-7 shrink-0 rounded-md border"
                            style={{
                              backgroundColor: item.content.trim(),
                              borderColor: 'var(--hub-border-strong)',
                            }}
                          />
                          <span className="font-mono text-[13px] font-semibold">
                            {item.content.trim()}
                          </span>
                        </div>
                      ) : item.kind === 'image' && imageUrl ? (
                        <div className="flex items-center gap-2.5">
                          <img
                            src={imageUrl}
                            alt="Pano görseli"
                            className="h-14 w-20 shrink-0 rounded-md border object-cover"
                            style={{ borderColor: 'var(--hub-border)' }}
                          />
                          <span
                            className="text-xs font-medium"
                            style={{ color: 'var(--hub-ink-muted)' }}
                          >
                            {item.preview || 'Görsel'}
                          </span>
                        </div>
                      ) : item.kind === 'code' ? (
                        <pre
                          className="line-clamp-3 overflow-hidden rounded-md px-2 py-1.5 font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap break-all"
                          style={{
                            backgroundColor: 'var(--hub-sidebar)',
                            color: 'var(--hub-ink)',
                          }}
                        >
                          {item.content.trim().slice(0, 260)}
                        </pre>
                      ) : item.kind === 'link' ? (
                        <p
                          className="truncate text-[12.5px] font-medium underline decoration-dotted underline-offset-2"
                          style={{ color: 'var(--hub-accent)' }}
                        >
                          {item.content.trim()}
                        </p>
                      ) : (
                        <p className="line-clamp-3 text-[12.5px] leading-snug whitespace-pre-wrap break-words">
                          {item.content.trim().slice(0, 320)}
                        </p>
                      )}
                    </div>

                    <div
                      className={`flex shrink-0 items-center gap-0.5 transition-opacity ${
                        selected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                      }`}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        title="Sadece Panoya Kopyala"
                        onClick={() => void handleCopyOnly(item)}
                        className="flex h-6 w-6 items-center justify-center rounded-md hover:bg-black/5 dark:hover:bg-white/10"
                        style={{ color: 'var(--hub-ink-muted)' }}
                      >
                        <Copy size={13.5} />
                      </button>
                      <button
                        type="button"
                        title="Yapışkan Nota Dönüştür"
                        onClick={() => void handleConvertToNote(item)}
                        className="flex h-6 w-6 items-center justify-center rounded-md hover:bg-black/5 dark:hover:bg-white/10"
                        style={{ color: 'var(--hub-accent)' }}
                      >
                        <NotePencil size={13.5} />
                      </button>
                      <button
                        type="button"
                        title={item.label ? 'Etiketi Düzenle' : 'Etiket Ekle'}
                        onClick={() => startEditLabel(item)}
                        className="flex h-6 w-6 items-center justify-center rounded-md hover:bg-black/5 dark:hover:bg-white/10"
                        style={{
                          color: item.label ? 'var(--hub-accent)' : 'var(--hub-ink-muted)',
                        }}
                      >
                        <Tag size={13.5} weight={item.label ? 'fill' : 'regular'} />
                      </button>
                      <button
                        type="button"
                        title={item.isPinned ? 'Sabitlemeyi Kaldır' : 'Sabitle'}
                        onClick={() => void handleTogglePin(item)}
                        className="flex h-6 w-6 items-center justify-center rounded-md hover:bg-black/5 dark:hover:bg-white/10"
                        style={{
                          color: item.isPinned ? 'var(--hub-accent)' : 'var(--hub-ink-muted)',
                        }}
                      >
                        <PushPin size={13.5} weight={item.isPinned ? 'fill' : 'regular'} />
                      </button>
                      <button
                        type="button"
                        title="Sil"
                        onClick={() => void handleDelete(item)}
                        className="flex h-6 w-6 items-center justify-center rounded-md hover:bg-red-500/15 hover:text-red-500"
                        style={{ color: 'var(--hub-ink-muted)' }}
                      >
                        <Trash size={13.5} />
                      </button>
                    </div>
                  </div>

                  <div
                    className="flex items-center justify-between text-[10.5px]"
                    style={{ color: 'var(--hub-ink-subtle)' }}
                  >
                    <div className="flex items-center gap-1.5">
                      <KindIcon size={12} />
                      <span>{meta.label}</span>
                      {item.isPinned && (
                        <span
                          className="inline-flex items-center gap-0.5 font-medium"
                          style={{ color: 'var(--hub-accent)' }}
                        >
                          · Sabitli
                        </span>
                      )}
                      {item.isPinned && !item.label && editingLabelId !== item.id && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            startEditLabel(item);
                          }}
                          className="ml-1 rounded-sm px-1.5 py-0.25 text-[10.5px] font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/10"
                          style={{ color: 'var(--hub-ink-muted)' }}
                        >
                          + Etiket ekle
                        </button>
                      )}
                    </div>
                    <span>{formatRelativeTime(item.updatedAt)}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <footer
        className="flex h-8 shrink-0 items-center justify-between border-t px-3 text-[11px]"
        style={{
          backgroundColor: 'var(--hub-sidebar)',
          borderColor: 'var(--hub-border)',
          color: 'var(--hub-ink-subtle)',
        }}
      >
        <span>↑↓ Seç · Enter Yapıştır · Esc Kapat</span>
        <span>{items.length} öğe</span>
      </footer>
    </div>
  );
}
