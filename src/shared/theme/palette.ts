import type { NoteColor, ThemeMode } from '@/shared/types/note';

export interface NotePaletteItem {
  id: NoteColor;
  label: string;
  swatch: string;
  swatchBorder: string;
}

export const NOTE_PALETTE: readonly NotePaletteItem[] = [
  { id: 'paper', label: 'Kağıt', swatch: '#FCFBF8', swatchBorder: '#DDD7CC' },
  { id: 'butter', label: 'Tereyağı', swatch: '#FDF3C7', swatchBorder: '#E9D27C' },
  { id: 'sage', label: 'Adaçayı', swatch: '#E2EFE4', swatchBorder: '#B6D4BB' },
  { id: 'sky', label: 'Gökyüzü', swatch: '#E2EEF8', swatchBorder: '#B5D0E8' },
  { id: 'blush', label: 'Pudra', swatch: '#F9E4E4', swatchBorder: '#E5BCBC' },
  { id: 'lavender', label: 'Lavanta', swatch: '#EDE6F8', swatchBorder: '#CFC0E8' },
  { id: 'sand', label: 'Kum', swatch: '#F3EAE0', swatchBorder: '#D9C7B4' },
];

export function resolveDarkMode(mode: ThemeMode): boolean {
  if (mode === 'dark') return true;
  if (mode === 'light') return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function applyThemeMode(mode: ThemeMode): void {
  const isDark = resolveDarkMode(mode);
  document.documentElement.classList.toggle('dark', isDark);
  document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
}
