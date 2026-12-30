import { useCallback, useEffect, useRef, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  Bell,
  BellRinging,
  CaretDown,
  CaretUp,
  Check,
  CheckCircle,
  ClockCounterClockwise,
  DotsThree,
  DropHalfBottom,
  FileCode,
  Lock,
  LockOpen,
  Palette,
  Plus,
  PushPin,
  SquaresFour,
  TextT,
  Timer,
  X,
} from '@phosphor-icons/react';

import { PlainNoteEditor } from '@/features/editor/PlainNoteEditor';
import { RichNoteEditor, type RichEditorPayload } from '@/features/editor/RichNoteEditor';
import { ColorPickerPopover } from '@/features/note-window/ColorPickerPopover';
import { FocusTimerPopover } from '@/features/note-window/FocusTimerPopover';
import { NoteFindBar } from '@/features/note-window/NoteFindBar';
import { OpacityPopover } from '@/features/note-window/OpacityPopover';
import { PinLockScreen } from '@/features/note-window/PinLockScreen';
import { ReminderPopover } from '@/features/note-window/ReminderPopover';
import { RevisionDrawer } from '@/features/note-window/RevisionDrawer';
import { TagBar } from '@/features/note-window/TagBar';
import { pinfoldApi } from '@/shared/api/pinfold';
import { useAppSettings } from '@/shared/hooks/useTheme';
import type { EditorMode, Note, NoteColor, NoteReminder } from '@/shared/types/note';
import { playReminderChime } from '@/shared/utils/sound';
import {
  formatTimerClock,
  loadFocusTimer,
  saveFocusTimer,
  type FocusTimerState,
} from '@/shared/utils/timer';

type SaveStatus = 'idle' | 'saving' | 'saved';
type ActivePopover = 'none' | 'colors' | 'opacity' | 'reminder' | 'timer' | 'menu';

function getNoteIdFromUrl(): string | null {
  const params = new URLSearchParams(window.location.search);
  return params.get('id');
}

export function NoteWindowApp() {
  const { settings } = useAppSettings();

  const noteId = getNoteIdFromUrl();
  const [note, setNote] = useState<Note | null>(null);
  const [title, setTitle] = useState('');
  const [contentJson, setContentJson] = useState('');
  const [contentText, setContentText] = useState('');
  const [tasksCompleted, setTasksCompleted] = useState(0);
  const [tasksTotal, setTasksTotal] = useState(0);
  const [editorMode, setEditorMode] = useState<EditorMode>('rich');
  const [editorKey, setEditorKey] = useState(0);
  const [activePopover, setActivePopover] = useState<ActivePopover>('none');
  const [showHistory, setShowHistory] = useState(false);
  const [unlocked, setUnlocked] = useState(false);
  const [lockMessage, setLockMessage] = useState<string | null>(null);
  const [activeReminder, setActiveReminder] = useState<NoteReminder | null>(null);
  const [windowFocused, setWindowFocused] = useState(true);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [findMatchCount, setFindMatchCount] = useState(0);
  const [findActiveIndex, setFindActiveIndex] = useState(0);
  const [findNavNonce, setFindNavNonce] = useState(0);
  const [findFocusNonce, setFindFocusNonce] = useState(0);
  const [focusTimer, setFocusTimer] = useState<FocusTimerState | null>(null);

  const saveTimerRef = useRef<number | null>(null);
  const idleLockTimerRef = useRef<number | null>(null);
  const revealedRef = useRef(false);
  const dirtyRef = useRef(false);
  const latestDraftRef = useRef({
    title: '',
    contentJson: '',
    contentText: '',
    editorMode: 'rich' as EditorMode,
    tasksCompleted: 0,
    tasksTotal: 0,
  });

  const hydrateFromNote = useCallback((loaded: Note, resetEditor = false) => {
    setNote(loaded);
    setTitle(loaded.title);
    setContentJson(loaded.contentJson);
    setContentText(loaded.contentText);
    setTasksCompleted(loaded.tasksCompleted);
    setTasksTotal(loaded.tasksTotal);
    setEditorMode(loaded.editorMode);
    latestDraftRef.current = {
      title: loaded.title,
      contentJson: loaded.contentJson,
      contentText: loaded.contentText,
      editorMode: loaded.editorMode,
      tasksCompleted: loaded.tasksCompleted,
      tasksTotal: loaded.tasksTotal,
    };
    if (resetEditor) {
      setEditorKey((k) => k + 1);
    }
  }, []);

  useEffect(() => {
    if ((!note && !loadError) || revealedRef.current) return;
    revealedRef.current = true;
    window.setTimeout(() => {
      const win = getCurrentWindow();
      void win.show().then(() => win.setFocus());
    }, 0);
  }, [note, loadError]);

  useEffect(() => {
    if (!noteId) {
      setLoadError('Not kimliği bulunamadı.');
      return;
    }

    let active = true;
    Promise.all([pinfoldApi.getNote(noteId), pinfoldApi.getActiveReminder(noteId)])
      .then(([loaded, reminder]) => {
        if (!active) return;
        hydrateFromNote(loaded);
        setActiveReminder(reminder);
        if (reminder && reminder.status === 'fired' && reminder.soundEnabled) {
          playReminderChime();
        }
        const restoredTimer = loadFocusTimer(noteId);
        if (restoredTimer) {
          setFocusTimer(restoredTimer.state);
          if (restoredTimer.justFinished) {
            playReminderChime();
          }
        }
      })
      .catch((err: unknown) => {
        if (!active) return;
        setLoadError(String(err));
      });

    const unlistenNote = pinfoldApi.onNoteUpdated((updated) => {
      if (!active || updated.id !== noteId) return;
      setNote(updated);
      if (!dirtyRef.current) {
        hydrateFromNote(updated);
      }
    });

    const unlistenReminder = pinfoldApi.onReminderFired((item) => {
      if (!active || item.reminder.noteId !== noteId) return;
      setActiveReminder(item.reminder);
      if (item.reminder.soundEnabled) {
        playReminderChime();
      }
    });

    const unlistenMissed = pinfoldApi.onMissedReminders(() => {
      if (!active) return;
      void pinfoldApi.getActiveReminder(noteId).then((reminder) => {
        if (active) setActiveReminder(reminder);
      });
    });

    return () => {
      active = false;
      void unlistenNote.then((fn) => fn());
      void unlistenReminder.then((fn) => fn());
      void unlistenMissed.then((fn) => fn());
    };
  }, [noteId, hydrateFromNote]);

  const flushSave = useCallback(async () => {
    if (!noteId || !dirtyRef.current) return;
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    dirtyRef.current = false;
    setSaveStatus('saving');
    try {
      const draft = latestDraftRef.current;
      const updated = await pinfoldApi.updateNote({
        id: noteId,
        title: draft.title,
        contentJson: draft.contentJson,
        contentText: draft.contentText,
        editorMode: draft.editorMode,
        tasksCompleted: draft.tasksCompleted,
        tasksTotal: draft.tasksTotal,
      });
      setNote(updated);
      setSaveStatus('saved');
    } catch {
      dirtyRef.current = true;
      setSaveStatus('idle');
    }
  }, [noteId]);

  const scheduleSave = useCallback(() => {
    dirtyRef.current = true;
    setSaveStatus('saving');
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      void flushSave();
    }, 350);
  }, [flushSave]);

  useEffect(() => {
    const handleFocus = () => setWindowFocused(true);
    const handleBlur = () => {
      setWindowFocused(false);
      setActivePopover('none');
      void flushSave();
    };
    const handleBeforeUnload = () => {
      void flushSave();
    };

    window.addEventListener('focus', handleFocus);
    window.addEventListener('blur', handleBlur);
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [flushSave]);

  useEffect(() => {
    if (!note?.isLocked || !unlocked) {
      if (idleLockTimerRef.current !== null) {
        window.clearTimeout(idleLockTimerRef.current);
        idleLockTimerRef.current = null;
      }
      return;
    }

    const resetIdleTimer = () => {
      if (idleLockTimerRef.current !== null) {
        window.clearTimeout(idleLockTimerRef.current);
      }
      idleLockTimerRef.current = window.setTimeout(() => {
        void flushSave();
        setUnlocked(false);
        setShowHistory(false);
      }, settings.autoLockMinutes * 60_000);
    };

    resetIdleTimer();
    window.addEventListener('keydown', resetIdleTimer);
    window.addEventListener('pointerdown', resetIdleTimer);
    return () => {
      if (idleLockTimerRef.current !== null) {
        window.clearTimeout(idleLockTimerRef.current);
      }
      window.removeEventListener('keydown', resetIdleTimer);
      window.removeEventListener('pointerdown', resetIdleTimer);
    };
  }, [note?.isLocked, unlocked, settings.autoLockMinutes, flushSave]);

  const handleTitleChange = (nextTitle: string) => {
    setTitle(nextTitle);
    latestDraftRef.current.title = nextTitle;
    scheduleSave();
  };

  const handleRichChange = useCallback(
    (payload: RichEditorPayload) => {
      setContentJson(payload.contentJson);
      setContentText(payload.contentText);
      setTasksCompleted(payload.tasksCompleted);
      setTasksTotal(payload.tasksTotal);
      latestDraftRef.current.contentJson = payload.contentJson;
      latestDraftRef.current.contentText = payload.contentText;
      latestDraftRef.current.tasksCompleted = payload.tasksCompleted;
      latestDraftRef.current.tasksTotal = payload.tasksTotal;
      scheduleSave();
    },
    [scheduleSave],
  );

  const handlePlainChange = (nextText: string) => {
    setContentText(nextText);
    setContentJson('');
    setTasksCompleted(0);
    setTasksTotal(0);
    latestDraftRef.current.contentText = nextText;
    latestDraftRef.current.contentJson = '';
    latestDraftRef.current.tasksCompleted = 0;
    latestDraftRef.current.tasksTotal = 0;
    scheduleSave();
  };

  const handleToggleMode = async () => {
    if (!noteId) return;
    const nextMode: EditorMode = editorMode === 'rich' ? 'plain' : 'rich';
    setEditorMode(nextMode);
    latestDraftRef.current.editorMode = nextMode;
    if (nextMode === 'rich') {
      latestDraftRef.current.contentJson = '';
      setContentJson('');
      setEditorKey((k) => k + 1);
    }
    dirtyRef.current = true;
    await flushSave();
  };

  const handleColorSelect = async (color: NoteColor) => {
    if (!noteId) return;
    setActivePopover('none');
    const updated = await pinfoldApi.updateNote({ id: noteId, color });
    setNote(updated);
  };

  const handleOpacityChange = async (opacity: number) => {
    if (!noteId) return;
    const updated = await pinfoldApi.setNoteOpacity(noteId, opacity);
    setNote(updated);
  };

  const handleToggleCollapsed = async () => {
    if (!note) return;
    setActivePopover('none');
    const updated = await pinfoldApi.setNoteCollapsed(note.id, !note.window.isCollapsed);
    setNote(updated);
  };

  const handleToggleAlwaysOnTop = async () => {
    if (!note) return;
    const updated = await pinfoldApi.setNoteAlwaysOnTop(note.id, !note.window.alwaysOnTop);
    setNote(updated);
  };

  const handleToggleLock = async () => {
    if (!note) return;
    setLockMessage(null);
    try {
      const nextLocked = !note.isLocked;
      const updated = await pinfoldApi.setNoteLocked(note.id, nextLocked);
      setNote(updated);
      if (nextLocked) {
        setUnlocked(false);
        setShowHistory(false);
      }
    } catch (err: unknown) {
      setLockMessage(String(err));
      window.setTimeout(() => setLockMessage(null), 4000);
    }
  };

  const handleCloseWindow = async () => {
    if (!noteId) return;
    await flushSave();
    await pinfoldApi.closeNoteWindow(noteId);
  };

  const handleCreateNew = async () => {
    await pinfoldApi.createNote({
      color: note?.color,
      openWindow: true,
    });
  };

  const handleRestoreRevision = async (revisionId: string) => {
    if (!noteId) return;
    await flushSave();
    const restored = await pinfoldApi.restoreRevision(noteId, revisionId);
    hydrateFromNote(restored, true);
  };

  const togglePopover = (target: ActivePopover) => {
    setActivePopover((prev) => (prev === target ? 'none' : target));
  };

  useEffect(() => {
    if (!focusTimer?.running || !noteId) return;
    const id = window.setInterval(() => {
      setFocusTimer((prev) => {
        if (!prev || !prev.running) return prev;
        if (prev.remainingSec <= 1) {
          if (settings.reminderSoundEnabled) {
            playReminderChime();
          }
          const done: FocusTimerState = { ...prev, remainingSec: 0, running: false, finished: true };
          saveFocusTimer(noteId, done);
          return done;
        }
        return { ...prev, remainingSec: prev.remainingSec - 1 };
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [focusTimer?.running, noteId, settings.reminderSoundEnabled]);

  const handleStartFocusTimer = (minutes: number) => {
    if (!noteId) return;
    const secs = Math.max(60, Math.round(minutes) * 60);
    const next: FocusTimerState = { remainingSec: secs, totalSec: secs, running: true, finished: false };
    setFocusTimer(next);
    saveFocusTimer(noteId, next);
  };

  const handleToggleFocusPause = () => {
    if (!noteId) return;
    setFocusTimer((prev) => {
      if (!prev || prev.finished) return prev;
      const next: FocusTimerState = { ...prev, running: !prev.running };
      saveFocusTimer(noteId, next);
      return next;
    });
  };

  const handleAddFocusMinutes = (minutes: number) => {
    if (!noteId) return;
    const add = minutes * 60;
    setFocusTimer((prev) => {
      const next: FocusTimerState = !prev
        ? { remainingSec: add, totalSec: add, running: true, finished: false }
        : {
            remainingSec: prev.remainingSec + add,
            totalSec: prev.totalSec + add,
            running: true,
            finished: false,
          };
      saveFocusTimer(noteId, next);
      return next;
    });
  };

  const handleResetFocusTimer = () => {
    if (noteId) {
      saveFocusTimer(noteId, null);
    }
    setFocusTimer(null);
  };

  const handleCloseFind = () => {
    setFindOpen(false);
    setFindQuery('');
    setFindMatchCount(0);
    setFindActiveIndex(0);
  };

  const handleFindNext = () => {
    if (findMatchCount === 0) return;
    setFindActiveIndex((prev) => (prev + 1) % findMatchCount);
    setFindNavNonce((n) => n + 1);
  };

  const handleFindPrev = () => {
    if (findMatchCount === 0) return;
    setFindActiveIndex((prev) => (prev - 1 + findMatchCount) % findMatchCount);
    setFindNavNonce((n) => n + 1);
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();

      if (key === 'escape') {
        if (activePopover !== 'none') {
          setActivePopover('none');
        } else if (findOpen) {
          handleCloseFind();
        } else if (showHistory) {
          setShowHistory(false);
        }
        return;
      }

      if (!mod) return;

      if (key === 'f' && !event.shiftKey && note && !note.window.isCollapsed && !(note.isLocked && !unlocked)) {
        event.preventDefault();
        setFindOpen(true);
        setFindFocusNonce((n) => n + 1);
      } else if (key === 't' && event.shiftKey && note && !note.window.isCollapsed) {
        event.preventDefault();
        togglePopover('timer');
      } else if (key === 'n' && !event.shiftKey) {
        event.preventDefault();
        void handleCreateNew();
      } else if (key === 's' && !event.shiftKey) {
        event.preventDefault();
        void flushSave();
      } else if (key === 'w' && !event.shiftKey) {
        event.preventDefault();
        void handleCloseWindow();
      } else if (key === 'p' && event.shiftKey) {
        event.preventDefault();
        void handleToggleAlwaysOnTop();
      } else if (key === 'm' && !event.shiftKey) {
        event.preventDefault();
        void handleToggleCollapsed();
      } else if (key === 'm' && event.shiftKey && note && !note.window.isCollapsed && !(note.isLocked && !unlocked)) {
        event.preventDefault();
        void handleToggleMode();
      } else if (key === 'r' && event.shiftKey && note && !note.window.isCollapsed) {
        event.preventDefault();
        togglePopover('reminder');
      } else if (key === 'h' && event.shiftKey && note && !note.window.isCollapsed && !(note.isLocked && !unlocked)) {
        event.preventDefault();
        void flushSave();
        setActivePopover('none');
        setShowHistory((prev) => !prev);
      } else if (key === 'l' && event.shiftKey && note && !note.window.isCollapsed && !(note.isLocked && !unlocked)) {
        event.preventDefault();
        void handleToggleLock();
      } else if (key === 'o' && event.shiftKey) {
        event.preventDefault();
        void pinfoldApi.focusHub();
      } else if (event.altKey && event.key === 'ArrowUp' && note) {
        event.preventDefault();
        const next = Math.min(1, Math.round((note.window.opacity + 0.1) * 100) / 100);
        void handleOpacityChange(next);
      } else if (event.altKey && event.key === 'ArrowDown' && note) {
        event.preventDefault();
        const next = Math.max(0.45, Math.round((note.window.opacity - 0.1) * 100) / 100);
        void handleOpacityChange(next);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (loadError) {
    return (
      <div className="flex h-full items-center justify-center p-6 text-sm" style={{ backgroundColor: 'var(--hub-bg)', color: 'var(--hub-ink-muted)' }}>
        {loadError}
      </div>
    );
  }

  if (!note) {
    return <div className="h-full" style={{ backgroundColor: 'var(--hub-bg)' }} />;
  }

  const isAlwaysOnTop = note.window.alwaysOnTop;
  const isCollapsed = note.window.isCollapsed;
  const isContentHidden = note.isLocked && !unlocked;
  const isReminderFiring = activeReminder?.status === 'fired' || activeReminder?.status === 'missed';

  return (
    <div
      data-note-color={note.color}
      className="paper-surface relative flex h-full flex-col overflow-hidden border"
      style={{
        backgroundColor: 'var(--note-bg)',
        borderColor: 'var(--note-border)',
        color: 'var(--note-ink)',
      }}
    >
      <header
        data-tauri-drag-region
        onDoubleClick={() => void handleToggleCollapsed()}
        className="flex h-10 shrink-0 items-center justify-between gap-2 px-2 transition-opacity duration-200"
        style={{
          backgroundColor: 'var(--note-header)',
          borderBottom: isCollapsed ? 'none' : '1px solid var(--note-border)',
          opacity: windowFocused ? 1 : 0.78,
        }}
      >
        <div className="flex shrink-0 items-center gap-0.5">
          {!isCollapsed && (
            <>
              <button
                type="button"
                title="Yeni Not (Ctrl+N)"
                onClick={() => void handleCreateNew()}
                className="flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-black/5 dark:hover:bg-white/10"
                style={{ color: 'var(--note-muted)' }}
              >
                <Plus size={15} />
              </button>
              <button
                type="button"
                title="Renk Değiştir"
                onClick={() => togglePopover('colors')}
                className="flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-black/5 dark:hover:bg-white/10"
                style={{ color: 'var(--note-muted)' }}
              >
                <Palette size={15} />
              </button>
              {activeReminder && (
                <button
                  type="button"
                  title="Hatırlatıcı (Ctrl+Shift+R)"
                  onClick={() => togglePopover('reminder')}
                  className="flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-black/5 dark:hover:bg-white/10"
                  style={{ color: 'var(--note-accent)' }}
                >
                  {isReminderFiring ? (
                    <BellRinging size={15} weight="duotone" />
                  ) : (
                    <Bell size={15} weight="fill" />
                  )}
                </button>
              )}
              {focusTimer && (
                <button
                  type="button"
                  title="Odak Sayacı (Ctrl+Shift+T)"
                  onClick={(e) => {
                    e.stopPropagation();
                    togglePopover('timer');
                  }}
                  className="inline-flex h-6 items-center gap-1 rounded-md px-1.5 font-mono text-[11px] font-semibold tabular-nums transition-colors hover:brightness-110"
                  style={{
                    backgroundColor: focusTimer.finished
                      ? 'rgba(220, 38, 38, 0.2)'
                      : 'rgba(184, 116, 42, 0.16)',
                    color: focusTimer.finished ? 'var(--hub-danger)' : 'var(--note-accent)',
                  }}
                >
                  <Timer size={12.5} weight={focusTimer.running ? 'fill' : 'regular'} />
                  <span>{formatTimerClock(focusTimer.remainingSec)}</span>
                </button>
              )}
            </>
          )}
        </div>

        <div data-tauri-drag-region className="flex min-w-0 flex-1 items-center justify-center gap-1.5 overflow-hidden px-1">
          {isCollapsed ? (
            <>
              <span
                data-tauri-drag-region
                className="truncate text-xs font-semibold"
                style={{ color: 'var(--note-ink)' }}
              >
                {isContentHidden ? 'Kilitli not' : title.trim() || 'Başlıksız not'}
              </span>
              {focusTimer && (
                <button
                  type="button"
                  title={focusTimer.running ? 'Duraklat' : 'Devam Et'}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (focusTimer.finished) {
                      handleResetFocusTimer();
                    } else {
                      handleToggleFocusPause();
                    }
                  }}
                  className="inline-flex shrink-0 items-center gap-0.5 rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums"
                  style={{
                    backgroundColor: focusTimer.finished
                      ? 'rgba(220, 38, 38, 0.2)'
                      : 'rgba(184, 116, 42, 0.18)',
                    color: focusTimer.finished ? 'var(--hub-danger)' : 'var(--note-accent)',
                  }}
                >
                  <Timer size={10.5} weight={focusTimer.running ? 'fill' : 'regular'} />
                  {formatTimerClock(focusTimer.remainingSec)}
                </button>
              )}
              {!isContentHidden && tasksTotal > 0 && (
                <span
                  className="inline-flex shrink-0 items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-semibold"
                  style={{ backgroundColor: 'rgba(128, 120, 108, 0.16)', color: 'var(--note-accent)' }}
                >
                  <CheckCircle size={11} weight="duotone" />
                  {tasksCompleted}/{tasksTotal}
                </span>
              )}
            </>
          ) : (
            <span
              data-tauri-drag-region
              className="truncate text-[11px] font-medium opacity-60"
              style={{ color: 'var(--note-muted)' }}
            >
              {saveStatus === 'saving' ? 'Kaydediliyor…' : saveStatus === 'saved' ? 'Kaydedildi' : ''}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            title={isAlwaysOnTop ? 'Üstte Sabitlemeyi Kaldır (Ctrl+Shift+P)' : 'Her Zaman Üstte Tut (Ctrl+Shift+P)'}
            onClick={() => void handleToggleAlwaysOnTop()}
            className="flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-black/5 dark:hover:bg-white/10"
            style={{
              color: isAlwaysOnTop ? 'var(--note-accent)' : 'var(--note-muted)',
              backgroundColor: isAlwaysOnTop ? 'rgba(128, 120, 108, 0.16)' : 'transparent',
            }}
          >
            <PushPin size={14.5} weight={isAlwaysOnTop ? 'fill' : 'regular'} />
          </button>

          <button
            type="button"
            title={isCollapsed ? 'Notu Genişlet (Ctrl+M)' : 'Başlığa Katla (Ctrl+M)'}
            onClick={() => void handleToggleCollapsed()}
            className="flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-black/5 dark:hover:bg-white/10"
            style={{ color: 'var(--note-muted)' }}
          >
            {isCollapsed ? <CaretDown size={15} /> : <CaretUp size={15} />}
          </button>

          {!isCollapsed && (
            <button
              type="button"
              title="Diğer Seçenekler"
              onClick={() => togglePopover('menu')}
              className="flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-black/5 dark:hover:bg-white/10"
              style={{
                color: activePopover === 'menu' ? 'var(--note-accent)' : 'var(--note-muted)',
                backgroundColor: activePopover === 'menu' ? 'rgba(128, 120, 108, 0.16)' : 'transparent',
              }}
            >
              <DotsThree size={18} weight="bold" />
            </button>
          )}

          <button
            type="button"
            title="Pencereyi Gizle (Ctrl+W)"
            onClick={() => void handleCloseWindow()}
            className="flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-black/8 dark:hover:bg-white/12"
            style={{ color: 'var(--note-muted)' }}
          >
            <X size={15} />
          </button>
        </div>
      </header>

      {!isCollapsed && (
        <>
          {activePopover === 'colors' && (
            <div className="absolute top-11 left-2 z-30">
              <ColorPickerPopover current={note.color} onSelect={(c) => void handleColorSelect(c)} />
            </div>
          )}

          {activePopover === 'menu' && (
            <div
              className="absolute top-11 right-2 z-30 flex w-52 flex-col gap-0.5 rounded-md border p-1.5 text-xs"
              style={{
                backgroundColor: 'var(--hub-surface)',
                borderColor: 'var(--hub-border)',
                color: 'var(--hub-ink)',
                boxShadow: 'var(--shadow-popover)',
              }}
            >
              <button
                type="button"
                onClick={() => setActivePopover('opacity')}
                className="flex items-center justify-between rounded-md px-2.5 py-1.5 text-left transition-colors hover:bg-black/5 dark:hover:bg-white/10"
              >
                <span className="inline-flex items-center gap-2">
                  <DropHalfBottom size={14.5} style={{ color: 'var(--hub-ink-muted)' }} />
                  <span>Opaklık</span>
                </span>
                <span className="text-[11px]" style={{ color: 'var(--hub-ink-muted)' }}>
                  %{Math.round(note.window.opacity * 100)}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActivePopover('reminder')}
                className="flex items-center gap-2 rounded-md px-2.5 py-1.5 text-left transition-colors hover:bg-black/5 dark:hover:bg-white/10"
              >
                <Bell size={14.5} style={{ color: activeReminder ? 'var(--hub-accent)' : 'var(--hub-ink-muted)' }} />
                <span>{activeReminder ? 'Hatırlatıcıyı Düzenle' : 'Hatırlatıcı Ekle'}</span>
              </button>

              <button
                type="button"
                onClick={() => setActivePopover('timer')}
                className="flex items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left transition-colors hover:bg-black/5 dark:hover:bg-white/10"
              >
                <span className="flex items-center gap-2">
                  <Timer size={14.5} style={{ color: focusTimer ? 'var(--hub-accent)' : 'var(--hub-ink-muted)' }} />
                  <span>Odak Sayacı</span>
                </span>
                {focusTimer && (
                  <span className="font-mono text-[10.5px] font-semibold" style={{ color: 'var(--hub-accent)' }}>
                    {formatTimerClock(focusTimer.remainingSec)}
                  </span>
                )}
              </button>

              {!isContentHidden && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      void flushSave();
                      setActivePopover('none');
                      setShowHistory(true);
                    }}
                    className="flex items-center gap-2 rounded-md px-2.5 py-1.5 text-left transition-colors hover:bg-black/5 dark:hover:bg-white/10"
                  >
                    <ClockCounterClockwise size={14.5} style={{ color: 'var(--hub-ink-muted)' }} />
                    <span>Sürüm Geçmişi</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setActivePopover('none');
                      void handleToggleMode();
                    }}
                    className="flex items-center gap-2 rounded-md px-2.5 py-1.5 text-left transition-colors hover:bg-black/5 dark:hover:bg-white/10"
                  >
                    {editorMode === 'rich' ? (
                      <FileCode size={14.5} style={{ color: 'var(--hub-ink-muted)' }} />
                    ) : (
                      <TextT size={14.5} style={{ color: 'var(--hub-ink-muted)' }} />
                    )}
                    <span>{editorMode === 'rich' ? 'Düz Metin Modu' : 'Zengin Metin Modu'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setActivePopover('none');
                      void handleToggleLock();
                    }}
                    className="flex items-center gap-2 rounded-md px-2.5 py-1.5 text-left transition-colors hover:bg-black/5 dark:hover:bg-white/10"
                  >
                    {note.isLocked ? (
                      <Lock size={14.5} weight="fill" style={{ color: 'var(--hub-accent)' }} />
                    ) : (
                      <LockOpen size={14.5} style={{ color: 'var(--hub-ink-muted)' }} />
                    )}
                    <span>{note.isLocked ? 'Not Kilidini Kaldır' : 'Notu PIN ile Kilitle'}</span>
                  </button>
                </>
              )}

              <div className="my-1 h-px" style={{ backgroundColor: 'var(--hub-border)' }} />

              <button
                type="button"
                onClick={() => {
                  setActivePopover('none');
                  void pinfoldApi.focusHub();
                }}
                className="flex items-center gap-2 rounded-md px-2.5 py-1.5 text-left transition-colors hover:bg-black/5 dark:hover:bg-white/10"
              >
                <SquaresFour size={14.5} style={{ color: 'var(--hub-ink-muted)' }} />
                <span>Hub&apos;a Dön</span>
              </button>
            </div>
          )}

          {activePopover === 'opacity' && (
            <div className="absolute top-11 right-2 z-30">
              <OpacityPopover
                value={note.window.opacity}
                onChange={(op) => void handleOpacityChange(op)}
              />
            </div>
          )}

          {activePopover === 'reminder' && (
            <div className="absolute top-11 right-2 z-30">
              <ReminderPopover
                activeReminder={activeReminder}
                defaultSound={settings.reminderSoundEnabled}
                onSave={async (remindAt, soundEnabled, repeatRule) => {
                  const saved = await pinfoldApi.upsertReminder({
                    noteId: note.id,
                    remindAt,
                    soundEnabled,
                    repeatRule,
                  });
                  setActiveReminder(saved);
                }}
                onDismiss={async (reminderId) => {
                  await pinfoldApi.dismissReminder(reminderId);
                  setActiveReminder(null);
                }}
                onClose={() => setActivePopover('none')}
              />
            </div>
          )}

          {activePopover === 'timer' && (
            <div className="absolute top-11 right-2 z-30">
              <FocusTimerPopover
                timer={focusTimer}
                onStart={handleStartFocusTimer}
                onTogglePause={handleToggleFocusPause}
                onAddMinutes={handleAddFocusMinutes}
                onReset={handleResetFocusTimer}
                onClose={() => setActivePopover('none')}
              />
            </div>
          )}

          {focusTimer?.finished && (
            <div
              className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2 text-[11.5px]"
              style={{
                backgroundColor: 'rgba(184, 116, 42, 0.14)',
                borderColor: 'var(--note-border)',
              }}
            >
              <span className="inline-flex items-center gap-1.5 font-semibold" style={{ color: 'var(--note-accent)' }}>
                <Timer size={14} weight="duotone" />
                <span>Odak süresi tamamlandı</span>
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => handleAddFocusMinutes(5)}
                  className="rounded-md px-2 py-0.5 text-[10.5px] font-medium hover:bg-black/10 dark:hover:bg-white/15"
                >
                  +5 dk
                </button>
                <button
                  type="button"
                  onClick={handleResetFocusTimer}
                  className="inline-flex items-center gap-0.5 rounded-md px-2 py-0.5 text-[10.5px] font-semibold text-white"
                  style={{ backgroundColor: 'var(--note-accent)' }}
                >
                  <Check size={11} />
                  <span>Tamam</span>
                </button>
              </div>
            </div>
          )}

          {lockMessage && (
            <div
              className="border-b px-3 py-1.5 text-[11.5px] font-medium"
              style={{
                backgroundColor: 'var(--hub-accent-soft)',
                borderColor: 'var(--note-border)',
                color: 'var(--note-ink)',
              }}
            >
              {lockMessage}
            </div>
          )}

          {isReminderFiring && activeReminder && (
            <div
              className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2 text-[11.5px]"
              style={{
                backgroundColor: 'rgba(184, 116, 42, 0.14)',
                borderColor: 'var(--note-border)',
              }}
            >
              <span className="inline-flex items-center gap-1.5 font-semibold" style={{ color: 'var(--note-accent)' }}>
                <BellRinging size={14} weight="duotone" />
                <span>Hatırlatma zamanı</span>
              </span>
              <div className="flex items-center gap-1">
                {[10, 30, 60].map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={async () => {
                      const snoozed = await pinfoldApi.snoozeReminder(activeReminder.id, mins);
                      setActiveReminder(snoozed);
                    }}
                    className="rounded-md px-1.5 py-0.5 text-[10.5px] font-medium hover:bg-black/10 dark:hover:bg-white/15"
                  >
                    +{mins === 60 ? '1sa' : `${mins}dk`}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={async () => {
                    const next = await pinfoldApi.completeReminder(activeReminder.id);
                    setActiveReminder(next.status === 'pending' ? next : null);
                  }}
                  className="inline-flex items-center gap-0.5 rounded-md px-2 py-0.5 text-[10.5px] font-semibold text-white"
                  style={{ backgroundColor: 'var(--note-accent)' }}
                >
                  <Check size={11} />
                  <span>Tamamla</span>
                </button>
              </div>
            </div>
          )}

          {isContentHidden ? (
            <PinLockScreen
              onVerify={async (pin) => {
                const ok = await pinfoldApi.verifyPin(pin);
                if (ok) setUnlocked(true);
                return ok;
              }}
            />
          ) : (
            <>
              {showHistory && (
                <RevisionDrawer
                  noteId={note.id}
                  onRestore={handleRestoreRevision}
                  onClose={() => setShowHistory(false)}
                />
              )}

              {findOpen && (
                <NoteFindBar
                  query={findQuery}
                  matchCount={findMatchCount}
                  activeIndex={findActiveIndex}
                  focusNonce={findFocusNonce}
                  onQueryChange={(next) => {
                    setFindQuery(next);
                    setFindActiveIndex(0);
                  }}
                  onNext={handleFindNext}
                  onPrev={handleFindPrev}
                  onClose={handleCloseFind}
                />
              )}

              <div className="px-3.5 pt-2 pb-0.5">
                <input
                  type="text"
                  value={title}
                  onChange={(e) => handleTitleChange(e.target.value)}
                  placeholder="Başlıksız not"
                  className="w-full bg-transparent text-[15px] font-semibold tracking-tight outline-none select-text placeholder:opacity-45"
                  style={{ color: 'var(--note-ink)' }}
                />
              </div>

              <TagBar
                tags={note.tags}
                onAdd={async (tag) => {
                  const updated = await pinfoldApi.addTagToNote(note.id, tag);
                  setNote(updated);
                }}
                onRemove={async (tag) => {
                  const updated = await pinfoldApi.removeTagFromNote(note.id, tag);
                  setNote(updated);
                }}
              />

              {editorMode === 'rich' ? (
                <RichNoteEditor
                  key={`${note.id}-${editorKey}`}
                  noteId={note.id}
                  initialJson={contentJson}
                  initialText={contentText}
                  tasksCompleted={tasksCompleted}
                  tasksTotal={tasksTotal}
                  findQuery={findOpen ? findQuery : ''}
                  findActiveIndex={findActiveIndex}
                  findNavNonce={findNavNonce}
                  onFindMatchCountChange={setFindMatchCount}
                  onChange={handleRichChange}
                />
              ) : (
                <PlainNoteEditor
                  value={contentText}
                  onChange={handlePlainChange}
                  findQuery={findOpen ? findQuery : ''}
                  findActiveIndex={findActiveIndex}
                  findNavNonce={findNavNonce}
                  onFindMatchCountChange={setFindMatchCount}
                />
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
