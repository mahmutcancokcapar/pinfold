export interface TextStats {
  words: number;
  chars: number;
  isSelection: boolean;
}

export function computeTextStats(text: string, isSelection: boolean): TextStats {
  const normalized = text.replace(/\r\n/g, '\n');
  const trimmed = normalized.trim();
  const words = trimmed.length === 0 ? 0 : trimmed.split(/\s+/).length;
  return {
    words,
    chars: normalized.length,
    isSelection,
  };
}
