import { useCallback, useEffect, useRef, useState } from 'react';
import {
  FileCode2,
  History,
  LayoutGrid,
  Palette,
  Pin,
  Plus,
  Type,
  X,
} from 'lucide-react';

import { PlainNoteEditor } from '@/features/editor/PlainNoteEditor';
import { RichNoteEditor, type RichEditorPayload } from '@/features/editor/RichNoteEditor';
import { ColorPickerPopover } from '@/features/note-window/ColorPickerPopover';
import { RevisionDrawer } from '@/features/note-window/RevisionDrawer';
import { TagBar } from '@/features/note-window/TagBar';
import { pinfoldApi } from '@/shared/api/pinfold';
import { useAppSettings } from '@/shared/hooks/useTheme';
import type { EditorMode, Note, NoteColor } from '@/shared/types/note';

type SaveStatus = 'idle' | 'saving' | 'saved';

function getNoteIdFromUrl(): string | null {
  const params = new URLSearchParams(window.location.search);
  return params.get('id');
}

export function NoteWindowApp() {
  useAppSettings();

  const noteId = getNoteIdFromUrl();
  const [note, setNote] = useState<Note | null>(null);
  const [title, setTitle] = useState('');
  const [contentJson, setContentJson] = useState('');
  const [contentText, setContentText] = useState('');
  const [tasksCompleted, setTasksCompleted] = useState(0);
  const [tasksTotal, setTasksTotal] = useState(0);
  const [editorMode, setEditorMode] = useState<EditorMode>('rich');
  const [editorKey, setEditorKey] = useState(0);
  const [showColors, setShowColors] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [windowFocused, setWindowFocused] = useState(true);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const [loadError, setLoadError] = useState<string | null>(null);

  const saveTimerRef = useRef<number | null>(null);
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
    if (!noteId) {
      setLoadError('Not kimliği bulunamadı.');
      return;
    }

    let active = true;
    pinfoldApi
      .getNote(noteId)
      .then((loaded) => {
        if (!active) return;
        hydrateFromNote(loaded);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setLoadError(String(err));
      });

    const unlistenPromise = pinfoldApi.onNoteUpdated((updated) => {
      if (!active || updated.id !== noteId) return;
      setNote(updated);
      if (!dirtyRef.current) {
        hydrateFromNote(updated);
      }
    });

    return () => {
      active = false;
      void unlistenPromise.then((fn) => fn());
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
      setShowColors(false);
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
    setShowColors(false);
    const updated = await pinfoldApi.updateNote({ id: noteId, color });
    setNote(updated);
  };

  const handleToggleAlwaysOnTop = async () => {
    if (!note) return;
    const updated = await pinfoldApi.setNoteAlwaysOnTop(note.id, !note.window.alwaysOnTop);
    setNote(updated);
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

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'n') {
        event.preventDefault();
        void handleCreateNew();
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
        className="flex h-9 shrink-0 items-center justify-between px-2 transition-opacity duration-200"
        style={{
          backgroundColor: 'var(--note-header)',
          borderBottom: '1px solid var(--note-border)',
          opacity: windowFocused ? 1 : 0.72,
        }}
      >
        <div className="flex items-center gap-0.5">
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
            onClick={() => setShowColors((prev) => !prev)}
            className="flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-black/5 dark:hover:bg-white/10"
            style={{ color: 'var(--note-muted)' }}
          >
            <Palette size={14} />
          </button>
          <button
            type="button"
            title="Sürüm Geçmişi"
            onClick={() => {
              void flushSave();
              setShowHistory(true);
            }}
            className="flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-black/5 dark:hover:bg-white/10"
            style={{ color: 'var(--note-muted)' }}
          >
            <History size={14} />
          </button>
        </div>

        <div data-tauri-drag-region className="flex-1 text-center">
          <span
            data-tauri-drag-region
            className="text-[11px] font-medium tracking-wide opacity-65"
            style={{ color: 'var(--note-muted)' }}
          >
            {saveStatus === 'saving' ? 'Kaydediliyor…' : saveStatus === 'saved' ? 'Kaydedildi' : ''}
          </span>
        </div>

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            title={editorMode === 'rich' ? 'Düz Metin Moduna Geç' : 'Zengin Metin Moduna Geç'}
            onClick={() => void handleToggleMode()}
            className="flex h-7 items-center gap-1 rounded-md px-1.5 text-[11px] font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/10"
            style={{ color: 'var(--note-muted)' }}
          >
            {editorMode === 'rich' ? <Type size={13} /> : <FileCode2 size={13} />}
            <span>{editorMode === 'rich' ? 'Zengin' : 'Düz'}</span>
          </button>

          <button
            type="button"
            title={isAlwaysOnTop ? 'Üstte Sabitlemeyi Kaldır' : 'Her Zaman Üstte Tut'}
            onClick={() => void handleToggleAlwaysOnTop()}
            className="flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-black/5 dark:hover:bg-white/10"
            style={{
              color: isAlwaysOnTop ? 'var(--note-accent)' : 'var(--note-muted)',
              backgroundColor: isAlwaysOnTop ? 'rgba(128, 120, 108, 0.16)' : 'transparent',
            }}
          >
            <Pin size={14} className={isAlwaysOnTop ? 'rotate-45 transition-transform' : 'transition-transform'} />
          </button>

          <button
            type="button"
            title="Hub'a Dön"
            onClick={() => void pinfoldApi.focusHub()}
            className="flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-black/5 dark:hover:bg-white/10"
            style={{ color: 'var(--note-muted)' }}
          >
            <LayoutGrid size={14} />
          </button>

          <button
            type="button"
            title="Pencereyi Gizle (Not Silinmez)"
            onClick={() => void handleCloseWindow()}
            className="flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-black/8 dark:hover:bg-white/12"
            style={{ color: 'var(--note-muted)' }}
          >
            <X size={15} />
          </button>
        </div>
      </header>

      {showColors && (
        <div className="absolute top-10 left-2 z-30">
          <ColorPickerPopover current={note.color} onSelect={(c) => void handleColorSelect(c)} />
        </div>
      )}

      {showHistory && (
        <RevisionDrawer
          noteId={note.id}
          onRestore={handleRestoreRevision}
          onClose={() => setShowHistory(false)}
        />
      )}

      <div className="px-4 pt-3 pb-1">
        <input
          type="text"
          value={title}
          onChange={(e) => handleTitleChange(e.target.value)}
          placeholder="Başlıksız not"
          className="w-full bg-transparent text-[16px] font-semibold tracking-tight outline-none select-text placeholder:opacity-45"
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
          onChange={handleRichChange}
        />
      ) : (
        <PlainNoteEditor value={contentText} onChange={handlePlainChange} />
      )}
    </div>
  );
}
