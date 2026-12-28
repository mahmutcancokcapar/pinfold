import { useState } from 'react';
import { Hash, Plus, X } from '@phosphor-icons/react';

interface TagBarProps {
  tags: string[];
  onAdd: (tag: string) => Promise<void>;
  onRemove: (tag: string) => Promise<void>;
}

export function TagBar({ tags, onAdd, onRemove }: TagBarProps) {
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');

  const handleSubmit = async () => {
    const trimmed = draft.trim().replace(/^#+/, '');
    setDraft('');
    setAdding(false);
    if (!trimmed) return;
    await onAdd(trimmed);
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5 px-4 pb-1.5">
      {tags.map((tag) => (
        <span
          key={tag}
          className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium"
          style={{
            backgroundColor: 'rgba(128, 120, 108, 0.13)',
            color: 'var(--note-muted)',
          }}
        >
          <Hash size={10} />
          <span>{tag}</span>
          <button
            type="button"
            aria-label={`${tag} etiketini kaldır`}
            onClick={() => void onRemove(tag)}
            className="rounded-full p-0.5 hover:bg-black/10 dark:hover:bg-white/15"
          >
            <X size={9.5} />
          </button>
        </span>
      ))}

      {adding ? (
        <input
          type="text"
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => void handleSubmit()}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void handleSubmit();
            } else if (e.key === 'Escape') {
              setDraft('');
              setAdding(false);
            }
          }}
          placeholder="etiket…"
          maxLength={32}
          className="w-24 rounded-full border bg-transparent px-2 py-0.5 text-[11px] outline-none select-text"
          style={{ borderColor: 'var(--note-border)', color: 'var(--note-ink)' }}
        />
      ) : (
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[11px] opacity-60 transition-opacity hover:opacity-100"
          style={{ color: 'var(--note-muted)' }}
        >
          <Plus size={11} />
          <span>Etiket</span>
        </button>
      )}
    </div>
  );
}
