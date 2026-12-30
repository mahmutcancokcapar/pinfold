import { useCallback, useEffect, useRef, useState } from 'react';
import { save } from '@tauri-apps/plugin-dialog';
import {
  Archive,
  ArrowCounterClockwise,
  CaretDown,
  Hash,
  ListBullets,
  MagnifyingGlass,
  NoteBlank,
  Plus,
  SignOut,
  SquaresFour,
  Trash,
  TrayArrowUp,
  X,
} from '@phosphor-icons/react';

import { AuthScreen } from '@/features/auth/AuthScreen';
import { HubTitlebar } from '@/features/hub/HubTitlebar';
import { MissedRemindersModal } from '@/features/hub/MissedRemindersModal';
import { NoteCard } from '@/features/hub/NoteCard';
import { BUILTIN_NOTE_TEMPLATES, type NoteTemplate } from '@/features/hub/noteTemplates';
import { SettingsDrawer } from '@/features/hub/SettingsDrawer';
import { ShortcutsModal } from '@/features/hub/ShortcutsModal';
import { UpdateBanner } from '@/features/hub/UpdateBanner';
import { pinfoldApi } from '@/shared/api/pinfold';
import { useAppSettings } from '@/shared/hooks/useTheme';
import { applyThemeMode, NOTE_PALETTE } from '@/shared/theme/palette';
import { playReminderChime } from '@/shared/utils/sound';
import { popExpiredFocusTimerNoteIds } from '@/shared/utils/timer';
import type {
  Account,
  AppSettings,
  ExportFormat,
  HubLayout,
  Note,
  NoteColor,
  NoteView,
  ReminderWithNote,
  TagSummary,
} from '@/shared/types/note';

const VIEW_ITEMS: { id: NoteView; label: string; icon: typeof NoteBlank }[] = [
  { id: 'active', label: 'Tüm Notlar', icon: NoteBlank },
  { id: 'archived', label: 'Arşiv', icon: Archive },
  { id: 'trash', label: 'Çöp Kutusu', icon: Trash },
];

function inferExportFormat(path: string): ExportFormat {
  const lower = path.toLowerCase();
  if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'html';
  if (lower.endsWith('.txt')) return 'txt';
  return 'md';
}

export function HubApp() {
  const { settings, setSettings } = useAppSettings();
  const [account, setAccount] = useState<Account | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [view, setView] = useState<NoteView>('active');
  const [query, setQuery] = useState('');
  const [colorFilter, setColorFilter] = useState<NoteColor | null>(null);
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [tags, setTags] = useState<TagSummary[]>([]);
  const [missedReminders, setMissedReminders] = useState<ReminderWithNote[]>([]);
  const [missedModalOpen, setMissedModalOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [confirmEmptyTrash, setConfirmEmptyTrash] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const templateMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!templatesOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (templateMenuRef.current && !templateMenuRef.current.contains(event.target as Node)) {
        setTemplatesOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [templatesOpen]);

  useEffect(() => {
    let active = true;
    pinfoldApi
      .getCurrentAccount()
      .then((acc) => {
        if (!active) return;
        setAccount(acc);
      })
      .finally(() => {
        if (active) setAuthChecked(true);
      });

    const unlistenAuth = pinfoldApi.onAuthChanged((nextAccount) => {
      if (!active) return;
      if (!nextAccount) {
        setAccount(null);
        setNotes([]);
        setTags([]);
        setMissedReminders([]);
        setMissedModalOpen(false);
        setSettingsOpen(false);
      }
    });

    return () => {
      active = false;
      void unlistenAuth.then((fn) => fn());
    };
  }, []);

  const loadData = useCallback(async () => {
    if (!account) return;
    try {
      const [items, tagList] = await Promise.all([
        pinfoldApi.listNotes({
          view,
          query: query.trim() || undefined,
          color: colorFilter,
          tag: tagFilter,
        }),
        pinfoldApi.listTags(),
      ]);
      setNotes(items);
      setTags(tagList);
    } finally {
      setLoading(false);
    }
  }, [account, view, query, colorFilter, tagFilter]);

  useEffect(() => {
    if (!account) return;
    const timer = window.setTimeout(() => {
      void loadData();
    }, query ? 120 : 0);
    return () => window.clearTimeout(timer);
  }, [account, loadData, query]);

  useEffect(() => {
    if (!account) return;
    const unlistenNotes = pinfoldApi.onNotesChanged(() => {
      void loadData();
    });

    void pinfoldApi.listMissedReminders().then((items) => {
      setMissedReminders(items);
      if (items.length > 0) {
        setMissedModalOpen(true);
      }
    });

    const unlistenMissed = pinfoldApi.onMissedReminders((items) => {
      setMissedReminders(items);
      if (items.length > 0) {
        setMissedModalOpen(true);
      } else {
        setMissedModalOpen(false);
      }
    });

    const timerWatch = window.setInterval(() => {
      const expiredIds = popExpiredFocusTimerNoteIds();
      if (expiredIds.length === 0) return;
      if (settings.reminderSoundEnabled) {
        playReminderChime();
      }
      for (const noteId of expiredIds) {
        void pinfoldApi.openNoteWindow(noteId);
      }
    }, 2000);

    return () => {
      window.clearInterval(timerWatch);
      void unlistenNotes.then((fn) => fn());
      void unlistenMissed.then((fn) => fn());
    };
  }, [account, loadData, settings.reminderSoundEnabled]);

  const handleCreateNote = useCallback(async () => {
    setTemplatesOpen(false);
    await pinfoldApi.createNote({
      color: colorFilter ?? settings.defaultColor,
      openWindow: true,
    });
  }, [colorFilter, settings.defaultColor]);

  const handleCreateFromTemplate = useCallback(async (template: NoteTemplate) => {
    setTemplatesOpen(false);
    await pinfoldApi.createNote(template.build());
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!account) return;
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();

      if (key === 'escape') {
        if (confirmBulkDelete) {
          setConfirmBulkDelete(false);
        } else if (confirmEmptyTrash) {
          setConfirmEmptyTrash(false);
        } else if (templatesOpen) {
          setTemplatesOpen(false);
        } else if (shortcutsOpen) {
          setShortcutsOpen(false);
        } else if (settingsOpen) {
          setSettingsOpen(false);
        } else if (missedModalOpen) {
          setMissedModalOpen(false);
        } else if (selectedIds.length > 0) {
          setSelectedIds([]);
        } else if (query) {
          setQuery('');
        }
        return;
      }

      if (!mod) return;

      if (key === 'k') {
        event.preventDefault();
        searchInputRef.current?.focus();
      } else if (key === 'n' && !event.shiftKey) {
        event.preventDefault();
        void handleCreateNote();
      } else if (key === '1') {
        event.preventDefault();
        setView('active');
      } else if (key === '2') {
        event.preventDefault();
        setView('archived');
      } else if (key === '3') {
        event.preventDefault();
        setView('trash');
      } else if (key === 'v' && event.shiftKey) {
        event.preventDefault();
        const nextLayout: HubLayout = settings.hubLayout === 'grid' ? 'list' : 'grid';
        void pinfoldApi.updateSettings({ hubLayout: nextLayout }).then(setSettings);
      } else if (key === ',') {
        event.preventDefault();
        setSettingsOpen((prev) => !prev);
      } else if (key === '/' || event.code === 'Slash') {
        event.preventDefault();
        setShortcutsOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [account, confirmBulkDelete, confirmEmptyTrash, handleCreateNote, missedModalOpen, query, selectedIds.length, setSettings, settings.hubLayout, settingsOpen, shortcutsOpen, templatesOpen]);

  useEffect(() => {
    setSelectedIds([]);
  }, [view]);

  const toggleSelectNote = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleBulkArchive = async () => {
    await Promise.all(selectedIds.map((id) => pinfoldApi.archiveNote(id)));
    setSelectedIds([]);
  };

  const handleBulkUnarchive = async () => {
    await Promise.all(selectedIds.map((id) => pinfoldApi.unarchiveNote(id)));
    setSelectedIds([]);
  };

  const handleBulkTrash = async () => {
    await Promise.all(selectedIds.map((id) => pinfoldApi.trashNote(id)));
    setSelectedIds([]);
  };

  const handleBulkRestore = async () => {
    await Promise.all(selectedIds.map((id) => pinfoldApi.restoreNote(id)));
    setSelectedIds([]);
  };

  const handleBulkDeleteForever = async () => {
    await Promise.all(selectedIds.map((id) => pinfoldApi.deleteNotePermanently(id)));
    setSelectedIds([]);
    setConfirmBulkDelete(false);
  };

  const handleUpdateSettings = async (patch: Partial<AppSettings>) => {
    if (patch.theme) {
      applyThemeMode(patch.theme);
    }
    const updated = await pinfoldApi.updateSettings(patch);
    setSettings(updated);
  };

  const handleSetLayout = (hubLayout: HubLayout) => {
    void handleUpdateSettings({ hubLayout });
  };

  const handleTogglePin = async (note: Note) => {
    await pinfoldApi.updateNote({ id: note.id, isPinned: !note.isPinned });
  };

  const handleExportNote = async (note: Note) => {
    const baseName = (note.title.trim() || 'pinfold-not')
      .replace(/[<>:"/\\|?*]/g, '-')
      .slice(0, 60);
    const dest = await save({
      title: 'Notu Dışa Aktar',
      defaultPath: `${baseName}.md`,
      filters: [
        { name: 'Markdown', extensions: ['md'] },
        { name: 'Düz Metin', extensions: ['txt'] },
        { name: 'HTML', extensions: ['html'] },
      ],
    });
    if (!dest) return;
    await pinfoldApi.exportNote(note.id, inferExportFormat(dest), dest);
  };

  const handleLogout = async () => {
    await pinfoldApi.logoutAccount();
    setAccount(null);
  };

  if (!authChecked) {
    return <div className="h-full" style={{ backgroundColor: 'var(--hub-bg)' }} />;
  }

  if (!account) {
    return (
      <AuthScreen
        onAuthenticated={(loggedIn) => {
          setAccount(loggedIn);
          setLoading(true);
        }}
      />
    );
  }

  return (
    <div
      className="flex h-full flex-col overflow-hidden border"
      style={{
        backgroundColor: 'var(--hub-bg)',
        borderColor: 'var(--hub-border)',
        color: 'var(--hub-ink)',
      }}
    >
      <HubTitlebar
        missedCount={missedReminders.length}
        clipboardShortcut={settings.clipboardShortcut}
        gatherShortcut={settings.gatherShortcut}
        onOpenMissedReminders={() => setMissedModalOpen(true)}
        onOpenQuickCapture={() => void pinfoldApi.openQuickCapture()}
        onCaptureScreenshot={() => void pinfoldApi.captureScreenshotNote()}
        onOpenClipboard={() => void pinfoldApi.openClipboardWindow()}
        onGatherWindows={() => void pinfoldApi.gatherNoteWindows()}
        onOpenShortcuts={() => setShortcutsOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <UpdateBanner enabled={settings.autoCheckUpdates} />

      <div className="flex min-h-0 flex-1">
        <aside
          className="flex w-56 shrink-0 flex-col justify-between overflow-y-auto border-r p-3.5"
          style={{
            backgroundColor: 'var(--hub-sidebar)',
            borderColor: 'var(--hub-border)',
          }}
        >
          <div className="flex flex-col gap-5">
            <div ref={templateMenuRef} className="relative">
              <div className="flex w-full overflow-hidden rounded-md shadow-xs">
                <button
                  type="button"
                  onClick={() => void handleCreateNote()}
                  className="flex flex-1 items-center justify-center gap-2 px-3 py-2.5 text-[13.5px] font-semibold text-white transition-all hover:brightness-105 active:scale-[0.99]"
                  style={{ backgroundColor: 'var(--hub-accent)' }}
                >
                  <Plus size={16} weight="bold" />
                  <span>Yeni Not</span>
                </button>
                <button
                  type="button"
                  title="Şablondan Oluştur"
                  onClick={() => setTemplatesOpen((prev) => !prev)}
                  className="flex w-8 items-center justify-center border-l border-white/20 text-white transition-all hover:brightness-110"
                  style={{ backgroundColor: 'var(--hub-accent)' }}
                >
                  <CaretDown size={13.5} weight="bold" />
                </button>
              </div>

              {templatesOpen && (
                <div
                  className="absolute top-12 right-0 left-0 z-30 flex flex-col gap-0.5 rounded-md border p-1.5"
                  style={{
                    backgroundColor: 'var(--hub-surface)',
                    borderColor: 'var(--hub-border-strong)',
                    boxShadow: 'var(--shadow-popover)',
                  }}
                >
                  <span
                    className="px-2 py-1 text-[10px] font-semibold tracking-wider uppercase"
                    style={{ color: 'var(--hub-ink-subtle)' }}
                  >
                    Şablondan Başla
                  </span>
                  {BUILTIN_NOTE_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => void handleCreateFromTemplate(tpl)}
                      className="flex flex-col rounded-md px-2 py-1.5 text-left transition-colors hover:bg-black/5 dark:hover:bg-white/10"
                    >
                      <span className="text-xs font-semibold" style={{ color: 'var(--hub-ink)' }}>
                        {tpl.name}
                      </span>
                      <span
                        className="text-[10.5px] leading-snug"
                        style={{ color: 'var(--hub-ink-muted)' }}
                      >
                        {tpl.description}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <nav className="flex flex-col gap-1">
              {VIEW_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = view === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setView(item.id)}
                    className="flex items-center gap-2.5 rounded-md px-3 py-2 text-[13.5px] font-medium transition-colors"
                    style={{
                      backgroundColor: active ? 'var(--hub-surface)' : 'transparent',
                      color: active ? 'var(--hub-ink)' : 'var(--hub-ink-muted)',
                      boxShadow: active ? 'var(--shadow-card)' : 'none',
                    }}
                  >
                    <Icon
                      size={16.5}
                      weight={active ? 'duotone' : 'regular'}
                      style={{ color: active ? 'var(--hub-accent)' : 'var(--hub-ink-subtle)' }}
                    />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>

            <div>
              <div className="mb-2 flex items-center justify-between px-1">
                <span className="text-[11px] font-semibold tracking-wider uppercase" style={{ color: 'var(--hub-ink-subtle)' }}>
                  Renk Filtresi
                </span>
                {colorFilter && (
                  <button
                    type="button"
                    onClick={() => setColorFilter(null)}
                    className="text-[11px] font-medium hover:underline"
                    style={{ color: 'var(--hub-accent)' }}
                  >
                    Temizle
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 px-1">
                {NOTE_PALETTE.map((item) => {
                  const selected = colorFilter === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      title={item.label}
                      onClick={() => setColorFilter(selected ? null : item.id)}
                      className="h-5 w-5 rounded-full transition-transform hover:scale-110"
                      style={{
                        backgroundColor: item.swatch,
                        border: `1.5px solid ${item.swatchBorder}`,
                        boxShadow: selected
                          ? '0 0 0 2px var(--hub-sidebar), 0 0 0 3.5px var(--hub-accent)'
                          : 'none',
                      }}
                    />
                  );
                })}
              </div>
            </div>

            {tags.length > 0 && (
              <div>
                <div className="mb-1.5 flex items-center justify-between px-1">
                  <span className="text-[11px] font-semibold tracking-wider uppercase" style={{ color: 'var(--hub-ink-subtle)' }}>
                    Etiketler
                  </span>
                  {tagFilter && (
                    <button
                      type="button"
                      onClick={() => setTagFilter(null)}
                      className="text-[11px] font-medium hover:underline"
                      style={{ color: 'var(--hub-accent)' }}
                    >
                      Temizle
                    </button>
                  )}
                </div>
                <div className="flex flex-col gap-0.5">
                  {tags.map((item) => {
                    const active = tagFilter === item.name;
                    return (
                      <button
                        key={item.name}
                        type="button"
                        onClick={() => setTagFilter(active ? null : item.name)}
                        className="flex items-center justify-between rounded-md px-2 py-1.5 text-xs transition-colors"
                        style={{
                          backgroundColor: active ? 'var(--hub-surface)' : 'transparent',
                          color: active ? 'var(--hub-ink)' : 'var(--hub-ink-muted)',
                        }}
                      >
                        <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
                          <Hash size={12} style={{ color: active ? 'var(--hub-accent)' : 'var(--hub-ink-subtle)' }} />
                          <span className="truncate">{item.name}</span>
                        </span>
                        <span className="text-[10.5px] opacity-65">{item.count}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div
            className="mt-4 flex items-center justify-between gap-2 rounded-md border px-2.5 py-2"
            style={{ borderColor: 'var(--hub-border)', backgroundColor: 'var(--hub-surface)' }}
          >
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold">{account.displayName}</div>
              <div className="truncate text-[10.5px]" style={{ color: 'var(--hub-ink-subtle)' }}>
                @{account.username}
              </div>
            </div>
            <button
              type="button"
              title="Çıkış Yap"
              onClick={() => void handleLogout()}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md hover:bg-black/5 dark:hover:bg-white/10"
              style={{ color: 'var(--hub-ink-muted)' }}
            >
              <SignOut size={15} />
            </button>
          </div>
        </aside>

        <main className="flex min-w-0 flex-1 flex-col">
          <div
            className="flex items-center justify-between gap-3 border-b px-6 py-3.5"
            style={{ borderColor: 'var(--hub-border)' }}
          >
            <div
              className="flex h-9 max-w-md flex-1 items-center gap-2 rounded-md border px-3 transition-colors focus-within:border-[var(--hub-accent)]"
              style={{
                backgroundColor: 'var(--hub-surface)',
                borderColor: 'var(--hub-border)',
              }}
            >
              <MagnifyingGlass size={15.5} style={{ color: 'var(--hub-ink-subtle)' }} />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Notlarda ara… (Ctrl+K)"
                className="w-full bg-transparent text-[13.5px] outline-none select-text placeholder:text-[var(--hub-ink-subtle)]"
                style={{ color: 'var(--hub-ink)' }}
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="rounded p-0.5 hover:bg-black/5 dark:hover:bg-white/10"
                  style={{ color: 'var(--hub-ink-subtle)' }}
                >
                  <X size={13} />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              {view === 'trash' && notes.length > 0 && (
                <button
                  type="button"
                  onClick={() => setConfirmEmptyTrash(true)}
                  className="flex h-9 items-center rounded-md px-3 text-xs font-medium transition-colors hover:brightness-105"
                  style={{
                    backgroundColor: 'var(--hub-danger-soft)',
                    color: 'var(--hub-danger)',
                  }}
                >
                  Çöp Kutusunu Boşalt
                </button>
              )}

              <div
                className="flex h-9 items-center rounded-md border p-0.5"
                style={{
                  backgroundColor: 'var(--hub-surface)',
                  borderColor: 'var(--hub-border)',
                }}
              >
                <button
                  type="button"
                  title="Kart Görünümü"
                  onClick={() => handleSetLayout('grid')}
                  className="flex h-full w-8 items-center justify-center rounded-[4px] transition-colors"
                  style={{
                    backgroundColor: settings.hubLayout === 'grid' ? 'var(--hub-sidebar)' : 'transparent',
                    color: settings.hubLayout === 'grid' ? 'var(--hub-ink)' : 'var(--hub-ink-subtle)',
                  }}
                >
                  <SquaresFour size={15} weight={settings.hubLayout === 'grid' ? 'duotone' : 'regular'} />
                </button>
                <button
                  type="button"
                  title="Liste Görünümü"
                  onClick={() => handleSetLayout('list')}
                  className="flex h-full w-8 items-center justify-center rounded-[4px] transition-colors"
                  style={{
                    backgroundColor: settings.hubLayout === 'list' ? 'var(--hub-sidebar)' : 'transparent',
                    color: settings.hubLayout === 'list' ? 'var(--hub-ink)' : 'var(--hub-ink-subtle)',
                  }}
                >
                  <ListBullets size={15} weight={settings.hubLayout === 'list' ? 'duotone' : 'regular'} />
                </button>
              </div>
            </div>
          </div>

          {selectedIds.length > 0 && (
            <div
              className="flex flex-wrap items-center justify-between gap-2 border-b px-6 py-2 text-xs"
              style={{
                backgroundColor: 'var(--hub-accent-soft)',
                borderColor: 'var(--hub-border)',
              }}
            >
              <div className="flex items-center gap-3">
                <span className="font-semibold" style={{ color: 'var(--hub-ink)' }}>
                  {selectedIds.length} not seçildi
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedIds(
                      selectedIds.length === notes.length ? [] : notes.map((n) => n.id),
                    )
                  }
                  className="font-medium hover:underline"
                  style={{ color: 'var(--hub-accent)' }}
                >
                  {selectedIds.length === notes.length ? 'Seçimi Temizle' : 'Tümünü Seç'}
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                {view === 'active' && (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleBulkArchive()}
                      className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-medium transition-colors hover:opacity-90"
                      style={{
                        backgroundColor: 'var(--hub-surface)',
                        borderColor: 'var(--hub-border-strong)',
                      }}
                    >
                      <Archive size={13.5} />
                      <span>Arşivle</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleBulkTrash()}
                      className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors hover:brightness-105"
                      style={{
                        backgroundColor: 'var(--hub-danger-soft)',
                        color: 'var(--hub-danger)',
                      }}
                    >
                      <Trash size={13.5} />
                      <span>Çöp Kutusuna Taşı</span>
                    </button>
                  </>
                )}

                {view === 'archived' && (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleBulkUnarchive()}
                      className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-medium transition-colors hover:opacity-90"
                      style={{
                        backgroundColor: 'var(--hub-surface)',
                        borderColor: 'var(--hub-border-strong)',
                      }}
                    >
                      <TrayArrowUp size={13.5} />
                      <span>Arşivden Çıkar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleBulkTrash()}
                      className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors hover:brightness-105"
                      style={{
                        backgroundColor: 'var(--hub-danger-soft)',
                        color: 'var(--hub-danger)',
                      }}
                    >
                      <Trash size={13.5} />
                      <span>Çöp Kutusuna Taşı</span>
                    </button>
                  </>
                )}

                {view === 'trash' && (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleBulkRestore()}
                      className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-medium transition-colors hover:opacity-90"
                      style={{
                        backgroundColor: 'var(--hub-surface)',
                        borderColor: 'var(--hub-border-strong)',
                      }}
                    >
                      <ArrowCounterClockwise size={13.5} />
                      <span>Geri Yükle</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmBulkDelete(true)}
                      className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-semibold text-white transition-all hover:brightness-105"
                      style={{ backgroundColor: 'var(--hub-danger)' }}
                    >
                      <Trash size={13.5} />
                      <span>Kalıcı Sil</span>
                    </button>
                  </>
                )}

                <button
                  type="button"
                  title="Seçimi Kapat (Esc)"
                  onClick={() => setSelectedIds([])}
                  className="ml-1 flex h-6 w-6 items-center justify-center rounded-md hover:bg-black/8 dark:hover:bg-white/10"
                  style={{ color: 'var(--hub-ink-muted)' }}
                >
                  <X size={14} />
                </button>
              </div>
            </div>
          )}

          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
            {loading ? null : notes.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-center">
                <div
                  className="mb-3 flex h-12 w-12 items-center justify-center rounded-md"
                  style={{ backgroundColor: 'var(--hub-sidebar)', color: 'var(--hub-accent)' }}
                >
                  <NoteBlank size={24} weight="duotone" />
                </div>
                <p className="text-[14.5px] font-medium" style={{ color: 'var(--hub-ink)' }}>
                  {query || tagFilter
                    ? 'Filtreyle eşleşen not bulunamadı'
                    : view === 'archived'
                      ? 'Arşivde henüz not yok'
                      : view === 'trash'
                        ? 'Çöp kutusu boş'
                        : 'İlk yapışkan notunu oluştur'}
                </p>
                <p className="mt-1 max-w-xs text-[12.5px]" style={{ color: 'var(--hub-ink-muted)' }}>
                  {query || tagFilter
                    ? 'Farklı bir anahtar kelime deneyebilir veya renk/etiket filtresini temizleyebilirsin.'
                    : view === 'active'
                      ? `Ctrl+N ile yeni not açabilir veya ${settings.quickCaptureShortcut} ile hızlı not alabilirsin.`
                      : 'Pencereyi kapatmak notları silmez; hepsi burada güvenle saklanır.'}
                </p>
                {view === 'active' && !query && !tagFilter && (
                  <button
                    type="button"
                    onClick={() => void handleCreateNote()}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-md px-4 py-2 text-xs font-semibold text-white transition-all hover:brightness-105"
                    style={{ backgroundColor: 'var(--hub-accent)' }}
                  >
                    <Plus size={14} />
                    <span>Yeni Not Oluştur</span>
                  </button>
                )}
              </div>
            ) : settings.hubLayout === 'list' ? (
              <div className="flex flex-col gap-2.5">
                {notes.map((note) => (
                  <NoteCard
                    key={note.id}
                    note={note}
                    layout="list"
                    view={view}
                    selected={selectedIds.includes(note.id)}
                    selectionMode={selectedIds.length > 0}
                    onToggleSelect={toggleSelectNote}
                    onOpen={(id) => void pinfoldApi.openNoteWindow(id)}
                    onTogglePin={(n) => void handleTogglePin(n)}
                    onExport={(n) => void handleExportNote(n)}
                    onArchive={(id) => void pinfoldApi.archiveNote(id)}
                    onUnarchive={(id) => void pinfoldApi.unarchiveNote(id)}
                    onTrash={(id) => void pinfoldApi.trashNote(id)}
                    onRestore={(id) => void pinfoldApi.restoreNote(id)}
                    onDeleteForever={(id) => void pinfoldApi.deleteNotePermanently(id)}
                  />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-4">
                {notes.map((note) => (
                  <NoteCard
                    key={note.id}
                    note={note}
                    layout="grid"
                    view={view}
                    selected={selectedIds.includes(note.id)}
                    selectionMode={selectedIds.length > 0}
                    onToggleSelect={toggleSelectNote}
                    onOpen={(id) => void pinfoldApi.openNoteWindow(id)}
                    onTogglePin={(n) => void handleTogglePin(n)}
                    onExport={(n) => void handleExportNote(n)}
                    onArchive={(id) => void pinfoldApi.archiveNote(id)}
                    onUnarchive={(id) => void pinfoldApi.unarchiveNote(id)}
                    onTrash={(id) => void pinfoldApi.trashNote(id)}
                    onRestore={(id) => void pinfoldApi.restoreNote(id)}
                    onDeleteForever={(id) => void pinfoldApi.deleteNotePermanently(id)}
                  />
                ))}
              </div>
            )}
          </div>
        </main>
      </div>

      {missedModalOpen && missedReminders.length > 0 && (
        <MissedRemindersModal
          items={missedReminders}
          onOpenNote={(noteId) => void pinfoldApi.openNoteWindow(noteId)}
          onSnooze={async (reminderId, minutes) => {
            await pinfoldApi.snoozeReminder(reminderId, minutes);
          }}
          onComplete={async (reminderId) => {
            await pinfoldApi.completeReminder(reminderId);
          }}
          onClose={() => setMissedModalOpen(false)}
        />
      )}

      {confirmBulkDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[1px]"
          onClick={() => setConfirmBulkDelete(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-md border p-5"
            style={{
              backgroundColor: 'var(--hub-surface)',
              borderColor: 'var(--hub-border)',
              color: 'var(--hub-ink)',
              boxShadow: 'var(--shadow-popover)',
            }}
          >
            <div className="flex items-start gap-3">
              <div
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md"
                style={{ backgroundColor: 'var(--hub-danger-soft)', color: 'var(--hub-danger)' }}
              >
                <Trash size={18} weight="duotone" />
              </div>
              <div>
                <h2 className="text-sm font-semibold">Seçili notlar kalıcı silinsin mi?</h2>
                <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--hub-ink-muted)' }}>
                  Seçilen {selectedIds.length} not kalıcı olarak silinecek. Bu işlem geri alınamaz.
                </p>
              </div>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmBulkDelete(false)}
                className="rounded-md border px-3 py-1.5 text-xs font-medium transition-colors hover:opacity-85"
                style={{
                  borderColor: 'var(--hub-border-strong)',
                  backgroundColor: 'var(--hub-sidebar)',
                }}
              >
                İptal
              </button>
              <button
                type="button"
                onClick={() => void handleBulkDeleteForever()}
                className="rounded-md px-3 py-1.5 text-xs font-semibold text-white transition-all hover:brightness-105"
                style={{ backgroundColor: 'var(--hub-danger)' }}
              >
                Kalıcı Olarak Sil
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmEmptyTrash && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[1px]"
          onClick={() => setConfirmEmptyTrash(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-md border p-5"
            style={{
              backgroundColor: 'var(--hub-surface)',
              borderColor: 'var(--hub-border)',
              color: 'var(--hub-ink)',
              boxShadow: 'var(--shadow-popover)',
            }}
          >
            <div className="flex items-start gap-3">
              <div
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md"
                style={{ backgroundColor: 'var(--hub-danger-soft)', color: 'var(--hub-danger)' }}
              >
                <Trash size={18} weight="duotone" />
              </div>
              <div>
                <h2 className="text-sm font-semibold">Çöp kutusu boşaltılsın mı?</h2>
                <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--hub-ink-muted)' }}>
                  Çöp kutusundaki {notes.length} not kalıcı olarak silinecek. Bu işlem geri alınamaz.
                </p>
              </div>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmEmptyTrash(false)}
                className="rounded-md border px-3 py-1.5 text-xs font-medium transition-colors hover:opacity-85"
                style={{
                  borderColor: 'var(--hub-border-strong)',
                  backgroundColor: 'var(--hub-sidebar)',
                }}
              >
                İptal
              </button>
              <button
                type="button"
                onClick={async () => {
                  await pinfoldApi.emptyTrash();
                  setConfirmEmptyTrash(false);
                }}
                className="rounded-md px-3 py-1.5 text-xs font-semibold text-white transition-all hover:brightness-105"
                style={{ backgroundColor: 'var(--hub-danger)' }}
              >
                Kalıcı Olarak Sil
              </button>
            </div>
          </div>
        </div>
      )}

      {shortcutsOpen && (
        <ShortcutsModal
          settings={settings}
          onEditShortcuts={() => setSettingsOpen(true)}
          onClose={() => setShortcutsOpen(false)}
        />
      )}

      {settingsOpen && (
        <SettingsDrawer
          account={account}
          settings={settings}
          onUpdate={handleUpdateSettings}
          onSettingsReplaced={(next) => {
            applyThemeMode(next.theme);
            setSettings(next);
          }}
          onLogout={handleLogout}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </div>
  );
}
