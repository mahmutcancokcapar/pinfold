interface PlainNoteEditorProps {
  value: string;
  onChange: (value: string) => void;
}

export function PlainNoteEditor({ value, onChange }: PlainNoteEditorProps) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Düz metin, komut veya log yapıştır…"
        spellCheck={false}
        className="min-h-0 flex-1 resize-none bg-transparent px-3.5 pt-1 pb-2 text-[13px] leading-relaxed outline-none select-text"
        style={{
          fontFamily: 'var(--font-mono)',
          color: 'var(--note-ink)',
        }}
      />
    </div>
  );
}
