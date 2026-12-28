interface OpacityPopoverProps {
  value: number;
  onChange: (opacity: number) => void;
}

export function OpacityPopover({ value, onChange }: OpacityPopoverProps) {
  const percent = Math.round(value * 100);

  return (
    <div
      className="flex w-48 flex-col gap-1.5 rounded-md border p-2.5"
      style={{
        backgroundColor: 'var(--hub-surface)',
        borderColor: 'var(--hub-border)',
        color: 'var(--hub-ink)',
        boxShadow: 'var(--shadow-popover)',
      }}
    >
      <div className="flex items-center justify-between text-[11px] font-medium">
        <span style={{ color: 'var(--hub-ink-muted)' }}>Opaklık</span>
        <span>%{percent}</span>
      </div>
      <input
        type="range"
        min={45}
        max={100}
        step={5}
        value={percent}
        onChange={(e) => onChange(Number(e.target.value) / 100)}
        className="w-full accent-[var(--hub-accent)]"
      />
    </div>
  );
}
