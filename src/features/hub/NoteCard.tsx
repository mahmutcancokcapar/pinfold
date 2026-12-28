import {
  Archive,
  ArrowCounterClockwise,
  ArrowSquareOut,
  Check,
  CheckCircle,
  DownloadSimple,
  Hash,
  Lock,
  PushPin,
  Trash,
  TrayArrowUp,
} from '@phosphor-icons/react';

import type { HubLayout, Note, NoteView } from '@/shared/types/note';

interface NoteCardProps {
  note: Note;
  layout: HubLayout;
  view: NoteView;
  selected: boolean;
  selectionMode: boolean;
  onToggleSelect: (id: string) => void;
  onOpen: (id: string) => void;
  onTogglePin: (note: Note) => void;
  onExport: (note: Note) => void;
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
  selected,
  selectionMode,
  onToggleSelect,
  onOpen,
  onTogglePin,
  onExport,
  onArchive,
  onUnarchive,
  onTrash,
  onRestore,
  onDeleteForever,
}: NoteCardProps) {
  const titleText = note.isLocked ? 'Kilitli not' : note.title.trim() || 'Başlıksız not';
  const bodyPreview = note.isLocked
    ? 'İçeriği görüntülemek için notu açıp PIN gir.'
    : note.contentText.trim() || 'İçerik yok';
  const isTrash = view === 'trash';
  const isArchived = view === 'archived';
  const allTasksDone = note.tasksTotal > 0 && note.tasksCompleted === note.tasksTotal;

  const taskBadge =
    !note.isLocked && note.tasksTotal > 0 ? (
      <span
        className="inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-[10.5px] font-semibold"
        style={{
          backgroundColor: allTasksDone ? 'rgba(54, 111, 69, 0.16)' : 'rgba(128, 120, 108, 0.14)',
          color: allTasksDone ? '#366f45' : 'var(--note-muted)',
        }}
      >
        <CheckCircle size={11.5} weight="duotone" />
        <span>
          {note.tasksCompleted}/{note.tasksTotal}
        </span>
      </span>
    ) : null;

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
            <ArrowSquareOut size={14.5} />
          </button>
          {!note.isLocked && (
            <button
              type="button"
              title="Dışa Aktar (.md / .txt / .html)"
              onClick={() => onExport(note)}
              className="flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-black/8 dark:hover:bg-white/12"
              style={{ color: 'var(--note-muted)' }}
            >
              <DownloadSimple size={14.5} />
            </button>
          )}
          <button
            type="button"
            title={note.isPinned ? 'Sabitlemeyi Kaldır' : 'Üste Sabitle'}
            onClick={() => onTogglePin(note)}
            className="flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-black/8 dark:hover:bg-white/12"
            style={{ color: note.isPinned ? 'var(--note-accent)' : 'var(--note-muted)' }}
          >
            <PushPin size={14.5} weight={note.isPinned ? 'fill' : 'regular'} />
          </button>
          {isArchived ? (
            <button
              type="button"
              title="Arşivden Çıkar"
              onClick={() => onUnarchive(note.id)}
              className="flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-black/8 dark:hover:bg-white/12"
              style={{ color: 'var(--note-muted)' }}
            >
              <TrayArrowUp size={14.5} />
            </button>
          ) : (
            <button
              type="button"
              title="Arşivle"
              onClick={() => onArchive(note.id)}
              className="flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-black/8 dark:hover:bg-white/12"
              style={{ color: 'var(--note-muted)' }}
            >
              <Archive size={14.5} />
            </button>
          )}
          <button
            type="button"
            title="Çöp Kutusuna Taşı"
            onClick={() => onTrash(note.id)}
            className="flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-red-500/15 hover:text-red-600 dark:hover:text-red-400"
            style={{ color: 'var(--note-muted)' }}
          >
            <Trash size={14.5} />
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
            <ArrowCounterClockwise size={14.5} />
          </button>
          <button
            type="button"
            title="Kalıcı Olarak Sil"
            onClick={() => onDeleteForever(note.id)}
            className="flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-red-500/15 hover:text-red-600 dark:hover:text-red-400"
            style={{ color: 'var(--note-muted)' }}
          >
            <Trash size={14.5} />
          </button>
        </>
      )}
    </div>
  );

  const handleCardClick = (event: React.MouseEvent) => {
    if (event.ctrlKey || event.metaKey || selectionMode) {
      event.preventDefault();
      onToggleSelect(note.id);
      return;
    }
    if (!isTrash) {
      onOpen(note.id);
    }
  };

  const selectBox = (
    <button
      type="button"
      title={selected ? 'Seçimi Kaldır' : 'Notu Seç'}
      onClick={(e) => {
        e.stopPropagation();
        onToggleSelect(note.id);
      }}
      className={`flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-[4px] border transition-all ${
        selected || selectionMode ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
      }`}
      style={{
        backgroundColor: selected ? 'var(--hub-accent)' : 'var(--note-bg)',
        borderColor: selected ? 'var(--hub-accent)' : 'var(--note-muted)',
        color: '#ffffff',
      }}
    >
      {selected && <Check size={11} weight="bold" />}
    </button>
  );

  if (layout === 'list') {
    return (
      <article
        data-note-color={note.color}
        onClick={handleCardClick}
        className="paper-surface group flex cursor-pointer items-center justify-between gap-4 rounded-md border px-4 py-3 transition-all duration-150 hover:-translate-y-px"
        style={{
          backgroundColor: 'var(--note-bg)',
          borderColor: selected ? 'var(--hub-accent)' : 'var(--note-border)',
          color: 'var(--note-ink)',
          boxShadow: selected ? '0 0 0 1px var(--hub-accent)' : 'var(--shadow-card)',
        }}
      >
        <div className="flex min-w-0 flex-1 items-center gap-3">
          {selectBox}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              {note.isPinned && <PushPin size={12.5} weight="fill" className="shrink-0" style={{ color: 'var(--note-accent)' }} />}
              <h3 className="truncate text-[14px] font-semibold tracking-tight">{titleText}</h3>
              {taskBadge}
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
        </div>

        <div className="flex shrink-0 items-center gap-3">
          {!selectionMode && actions}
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
      onClick={handleCardClick}
      className="paper-surface group flex h-52 cursor-pointer flex-col justify-between rounded-md border p-4 transition-all duration-150 hover:-translate-y-0.5"
      style={{
        backgroundColor: 'var(--note-bg)',
        borderColor: selected ? 'var(--hub-accent)' : 'var(--note-border)',
        color: 'var(--note-ink)',
        boxShadow: selected ? '0 0 0 1px var(--hub-accent)' : 'var(--shadow-card)',
      }}
    >
      <div className="min-h-0 flex-1 overflow-hidden">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            {selectBox}
            {note.isLocked && <Lock size={12.5} className="shrink-0" style={{ color: 'var(--note-accent)' }} />}
            {note.isPinned && <PushPin size={12.5} weight="fill" className="shrink-0" style={{ color: 'var(--note-accent)' }} />}
            <h3 className="truncate text-[14.5px] font-semibold tracking-tight">{titleText}</h3>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {taskBadge}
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
        </div>

        <p
          className="mt-2 line-clamp-3 text-[13px] leading-relaxed whitespace-pre-wrap"
          style={{ color: 'var(--note-muted)' }}
        >
          {bodyPreview}
        </p>

        {!note.isLocked && note.tags.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1">
            {note.tags.slice(0, 3).map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-medium"
                style={{ backgroundColor: 'rgba(128, 120, 108, 0.12)', color: 'var(--note-muted)' }}
              >
                <Hash size={9} />
                {tag}
              </span>
            ))}
          </div>
        )}
      </div>

      <div
        className="mt-2 flex items-center justify-between border-t pt-2.5"
        style={{ borderColor: 'var(--note-border)' }}
      >
        <span className="text-[11.5px]" style={{ color: 'var(--note-muted)' }}>
          {formatRelativeDate(note.updatedAt)}
        </span>
        {!selectionMode && actions}
      </div>
    </article>
  );
}
