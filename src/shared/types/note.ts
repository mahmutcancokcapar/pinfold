export type NoteColor =
  | 'paper'
  | 'butter'
  | 'sage'
  | 'sky'
  | 'blush'
  | 'lavender'
  | 'sand';

export type EditorMode = 'rich' | 'plain';

export type NoteView = 'active' | 'archived' | 'trash';

export type ThemeMode = 'light' | 'dark' | 'system';

export type HubLayout = 'grid' | 'list';

export interface NoteWindowState {
  noteId: string;
  isOpen: boolean;
  x: number | null;
  y: number | null;
  width: number;
  height: number;
  alwaysOnTop: boolean;
  opacity: number;
  isCollapsed: boolean;
  expandedHeight: number | null;
}

export interface Note {
  id: string;
  title: string;
  contentJson: string;
  contentText: string;
  editorMode: EditorMode;
  color: NoteColor;
  isPinned: boolean;
  isArchived: boolean;
  isLocked: boolean;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
  window: NoteWindowState;
}

export interface CreateNoteInput {
  title?: string;
  contentJson?: string;
  contentText?: string;
  editorMode?: EditorMode;
  color?: NoteColor;
  openWindow?: boolean;
}

export interface UpdateNoteInput {
  id: string;
  title?: string;
  contentJson?: string;
  contentText?: string;
  editorMode?: EditorMode;
  color?: NoteColor;
  isPinned?: boolean;
}

export interface ListNotesFilter {
  view: NoteView;
  query?: string;
  color?: NoteColor | null;
}

export interface AppSettings {
  theme: ThemeMode;
  defaultColor: NoteColor;
  restoreOpenNotes: boolean;
  autoCheckUpdates: boolean;
  hubLayout: HubLayout;
}

export interface UpdateSettingsInput {
  theme?: ThemeMode;
  defaultColor?: NoteColor;
  restoreOpenNotes?: boolean;
  autoCheckUpdates?: boolean;
  hubLayout?: HubLayout;
}
