import { NOTE_PALETTE } from '@/shared/theme/palette';
import type { NoteColor } from '@/shared/types/note';

interface ColorPickerPopoverProps {
  current: NoteColor;
  onSelect: (color: NoteColor) => void;
}

export function ColorPickerPopover({ current, onSelect }: ColorPickerPopoverProps) {
  return (
    <div
      className="flex items-center gap-1.5 rounded-xl border p-2"
      style={{
        backgroundColor: 'var(--hub-surface)',
        borderColor: 'var(--hub-border)',
        boxShadow: 'var(--shadow-popover)',
      }}
    >
      {NOTE_PALETTE.map((item) => {
        const selected = item.id === current;
        return (
          <button
            key={item.id}
            type="button"
            title={item.label}
            aria-label={item.label}
            onClick={() => onSelect(item.id)}
            className="h-5 w-5 rounded-full transition-transform hover:scale-110"
            style={{
              backgroundColor: item.swatch,
              border: `1.5px solid ${item.swatchBorder}`,
              boxShadow: selected ? '0 0 0 2px var(--hub-surface), 0 0 0 3.5px var(--hub-accent)' : 'none',
            }}
          />
        );
      })}
    </div>
  );
}
