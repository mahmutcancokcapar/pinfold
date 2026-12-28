import { useEffect, useState } from 'react';
import { ArrowCounterClockwise, ClockCounterClockwise, X } from '@phosphor-icons/react';

import { pinfoldApi } from '@/shared/api/pinfold';
import type { NoteRevision } from '@/shared/types/note';

interface RevisionDrawerProps {
  noteId: string;
  onRestore: (revisionId: string) => Promise<void>;
  onClose: () => void;
}

function formatRevisionTime(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleString('tr-TR', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function reasonLabel(reason: string): string {
  switch (reason) {
    case 'large_delete':
      return 'Büyük silme öncesi';
    case 'before_restore':
      return 'Geri yükleme öncesi';
    default:
      return 'Otomatik kayıt';
  }
}

export function RevisionDrawer({ noteId, onRestore, onClose }: RevisionDrawerProps) {
  const [revisions, setRevisions] = useState<NoteRevision[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [restoring, setRestoring] = useState(false);

  useEffect(() => {
    let active = true;
    pinfoldApi
      .listRevisions(noteId)
      .then((list) => {
        if (!active) return;
        setRevisions(list);
        setSelectedId(list[0]?.id ?? null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [noteId]);

  const selected = revisions.find((r) => r.id === selectedId) ?? null;

  const handleRestore = async () => {
    if (!selected || restoring) return;
    setRestoring(true);
    try {
      await onRestore(selected.id);
      onClose();
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div
      className="absolute inset-0 z-30 flex flex-col"
      style={{
        backgroundColor: 'var(--hub-surface)',
        color: 'var(--hub-ink)',
      }}
    >
      <header
        className="flex h-9 shrink-0 items-center justify-between border-b px-3"
        style={{ borderColor: 'var(--hub-border)', backgroundColor: 'var(--hub-sidebar)' }}
      >
        <div className="flex items-center gap-1.5 text-xs font-semibold">
          <ClockCounterClockwise size={14.5} weight="duotone" style={{ color: 'var(--hub-accent)' }} />
          <span>Sürüm Geçmişi</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="flex h-6 w-6 items-center justify-center rounded-md hover:bg-black/8 dark:hover:bg-white/12"
          style={{ color: 'var(--hub-ink-muted)' }}
        >
          <X size={14} />
        </button>
      </header>

      {loading ? (
        <div className="flex flex-1 items-center justify-center text-xs" style={{ color: 'var(--hub-ink-muted)' }}>
          Yükleniyor…
        </div>
      ) : revisions.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
          <ClockCounterClockwise size={22} weight="duotone" style={{ color: 'var(--hub-ink-subtle)' }} />
          <p className="mt-2 text-xs font-medium">Henüz kayıtlı eski sürüm yok</p>
          <p className="mt-1 text-[11px]" style={{ color: 'var(--hub-ink-muted)' }}>
            Notu düzenledikçe belirli aralıklarla ve büyük silmelerden önce otomatik sürüm saklanır.
          </p>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="max-h-36 shrink-0 overflow-y-auto border-b p-2" style={{ borderColor: 'var(--hub-border)' }}>
            <div className="flex flex-col gap-1">
              {revisions.map((rev) => {
                const active = rev.id === selectedId;
                return (
                  <button
                    key={rev.id}
                    type="button"
                    onClick={() => setSelectedId(rev.id)}
                    className="flex items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[11.5px] transition-colors"
                    style={{
                      backgroundColor: active ? 'var(--hub-accent-soft)' : 'transparent',
                      color: active ? 'var(--hub-ink)' : 'var(--hub-ink-muted)',
                    }}
                  >
                    <span className="font-medium">{formatRevisionTime(rev.createdAt)}</span>
                    <span className="text-[10.5px] opacity-80">{reasonLabel(rev.reason)}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {selected && (
            <div className="flex min-h-0 flex-1 flex-col p-3">
              <div className="text-xs font-semibold">{selected.title.trim() || 'Başlıksız not'}</div>
              <pre
                className="mt-2 min-h-0 flex-1 overflow-y-auto rounded-lg border p-2.5 text-[12px] leading-relaxed whitespace-pre-wrap select-text"
                style={{
                  borderColor: 'var(--hub-border)',
                  backgroundColor: 'var(--hub-bg)',
                  fontFamily: 'var(--font-sans)',
                }}
              >
                {selected.contentText || 'İçerik yok'}
              </pre>
              <button
                type="button"
                disabled={restoring}
                onClick={() => void handleRestore()}
                className="mt-2.5 flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold text-white transition-opacity hover:opacity-95 disabled:opacity-50"
                style={{ backgroundColor: 'var(--hub-accent)' }}
              >
                <ArrowCounterClockwise size={14} />
                <span>{restoring ? 'Geri yükleniyor…' : 'Bu Sürümü Geri Yükle'}</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
