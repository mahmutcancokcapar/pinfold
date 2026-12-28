import {
  Archive,
  ArchiveRestore,
  ExternalLink,
  Pin,
  RotateCcw,
  Trash2,
} from 'lucide-react';

import type { HubLayout, Note, NoteView } from '@/shared/types/note';

interface NoteCardProps {
  note: Note;
  layout: HubLayout;
  view: NoteView;
  onOpen: (id: string) => void;
  onTogglePin: (note: Note) => void;
  onArchive: (id: string) => void;
  onUnarchive: (id: string) => void;
  onTrash: (id: string) => void;
  onRestore: (id: string) => void;
  onDeleteForever: (id: string) => void;
}

function formatRelativeDate(iso: string): string {
  const date = new Date(iso);
  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 1) return 'Az önce';
  if (diffMin < 60) return `${diffMin} dk önce`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} sa önce`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Dün';
  if (diffDays < 7) return `${diffDays} gün önce`;
  return date.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
}

export function NoteCard({
  note,
  layout,
  view,
  onOpen,
  onTogglePin,
  onArchive,
  onUnarchive,
  onTrash,
  onRestore,
  onDeleteForever,
}: NoteCardProps) {
  const titleText = note.title.trim() || 'Başlıksız not';
  const bodyPreview = note.contentText.trim() || 'İçerik yok';
  const isTrash = view === 'trash';
  const isArchived = view === 'archived';

  const actions = (
    <div
      className="flex items-center gap-0.5 opacity-0 transition-opacity duration-150 group-hover:opacity-100"
      onClick={(e) => e.stopPropagation()}
    >
      {!isTrash && (
        <>
          <button
            type="button"
            title="Pencereyi Aç"
            onClick={() => onOpen(note.id)}
            className="flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-black/8 dark:hover:bg-white/12"
            style={{ color: 'var(--note-muted)' }}
          >
            <ExternalLink size={13.5} />
          </button>
          <button
            type="button"
            title={note.isPinned ? 'Sabitlemeyi Kaldır' : 'Üste Sabitle'}
            onClick={() => onTogglePin(note)}
            className="flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-black/8 dark:hover:bg-white/12"
            style={{ color: note.isPinned ? 'var(--note-accent)' : 'var(--note-muted)' }}
          >
            <Pin size={13.5} className={note.isPinned ? 'rotate-45' : ''} />
          </button>
          {isArchived ? (
            <button
              type="button"
              title="Arşivden Çıkar"
              onClick={() => onUnarchive(note.id)}
              className="flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-black/8 dark:hover:bg-white/12"
              style={{ color: 'var(--note-muted)' }}
            >
              <ArchiveRestore size={13.5} />
            </button>
          ) : (
            <button
              type="button"
              title="Arşivle"
              onClick={() => onArchive(note.id)}
              className="flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-black/8 dark:hover:bg-white/12"
              style={{ color: 'var(--note-muted)' }}
            >
              <Archive size={13.5} />
            </button>
          )}
          <button
            type="button"
            title="Çöp Kutusuna Taşı"
            onClick={() => onTrash(note.id)}
            className="flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-red-500/15 hover:text-red-600 dark:hover:text-red-400"
            style={{ color: 'var(--note-muted)' }}
          >
            <Trash2 size={13.5} />
          </button>
        </>
      )}

      {isTrash && (
        <>
          <button
            type="button"
            title="Geri Yükle"
            onClick={() => onRestore(note.id)}
            className="flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-black/8 dark:hover:bg-white/12"
            style={{ color: 'var(--note-accent)' }}
          >
            <RotateCcw size={13.5} />
          </button>
          <button
            type="button"
            title="Kalıcı Olarak Sil"
            onClick={() => onDeleteForever(note.id)}
            className="flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-red-500/15 hover:text-red-600 dark:hover:text-red-400"
            style={{ color: 'var(--note-muted)' }}
          >
            <Trash2 size={13.5} />
          </button>
        </>
      )}
    </div>
  );

  if (layout === 'list') {
    return (
      <article
        data-note-color={note.color}
        onClick={() => {
          if (!isTrash) onOpen(note.id);
        }}
        className="paper-surface group flex cursor-pointer items-center justify-between gap-4 rounded-xl border px-4 py-3 transition-all duration-150 hover:-translate-y-px"
        style={{
          backgroundColor: 'var(--note-bg)',
          borderColor: 'var(--note-border)',
          color: 'var(--note-ink)',
          boxShadow: 'var(--shadow-card)',
        }}
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            {note.isPinned && <Pin size={12} className="shrink-0 rotate-45" style={{ color: 'var(--note-accent)' }} />}
            <h3 className="truncate text-[14px] font-semibold tracking-tight">{titleText}</h3>
            {note.window.isOpen && !isTrash && (
              <span
                className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-medium"
                style={{ backgroundColor: 'rgba(128, 120, 108, 0.14)', color: 'var(--note-accent)' }}
              >
                <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: 'var(--note-accent)' }} />
                Açık
              </span>
            )}
          </div>
          <p className="mt-0.5 truncate text-[12.5px]" style={{ color: 'var(--note-muted)' }}>
            {bodyPreview}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-3">
          {actions}
          <span className="text-[11.5px] whitespace-nowrap" style={{ color: 'var(--note-muted)' }}>
            {formatRelativeDate(note.updatedAt)}
          </span>
        </div>
      </article>
    );
  }

  return (
    <article
      data-note-color={note.color}
      onClick={() => {
        if (!isTrash) onOpen(note.id);
      }}
      className="paper-surface group flex h-48 cursor-pointer flex-col justify-between rounded-2xl border p-4 transition-all duration-150 hover:-translate-y-0.5"
      style={{
        backgroundColor: 'var(--note-bg)',
        borderColor: 'var(--note-border)',
        color: 'var(--note-ink)',
        boxShadow: 'var(--shadow-card)',
      }}
    >
      <div className="min-h-0 flex-1 overflow-hidden">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            {note.isPinned && <Pin size={12} className="shrink-0 rotate-45" style={{ color: 'var(--note-accent)' }} />}
            <h3 className="truncate text-[14.5px] font-semibold tracking-tight">{titleText}</h3>
          </div>
          {note.window.isOpen && !isTrash && (
            <span
              className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-medium"
              style={{ backgroundColor: 'rgba(128, 120, 108, 0.14)', color: 'var(--note-accent)' }}
            >
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: 'var(--note-accent)' }} />
              Açık
            </span>
          )}
        </div>

        <p
          className="mt-2 line-clamp-4 text-[13px] leading-relaxed whitespace-pre-wrap"
          style={{ color: 'var(--note-muted)' }}
        >
          {bodyPreview}
        </p>
      </div>

      <div
        className="mt-3 flex items-center justify-between border-t pt-2.5"
        style={{ borderColor: 'var(--note-border)' }}
      >
        <span className="text-[11.5px]" style={{ color: 'var(--note-muted)' }}>
          {formatRelativeDate(note.updatedAt)}
        </span>
        {actions}
      </div>
    </article>
  );
}
