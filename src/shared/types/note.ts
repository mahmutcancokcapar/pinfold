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

export type ExportFormat = 'md' | 'txt' | 'html';

export type ReminderStatus = 'pending' | 'fired' | 'missed' | 'completed' | 'dismissed';

export type RepeatRule = 'none' | 'daily' | 'weekdays' | 'weekly';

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
  tasksCompleted: number;
  tasksTotal: number;
  tags: string[];
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
  window: NoteWindowState;
}

export interface NoteRevision {
  id: string;
  noteId: string;
  title: string;
  contentJson: string;
  contentText: string;
  editorMode: EditorMode;
  reason: string;
  createdAt: string;
}

export interface NoteAttachment {
  id: string;
  noteId: string;
  sha256: string;
  mimeType: string;
  fileName: string;
  filePath: string;
  sizeBytes: number;
  createdAt: string;
}

export interface NoteReminder {
  id: string;
  noteId: string;
  remindAt: string;
  status: ReminderStatus;
  soundEnabled: boolean;
  repeatRule: RepeatRule;
  snoozedUntil: string | null;
  firedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ReminderWithNote {
  reminder: NoteReminder;
  noteTitle: string;
  noteColor: NoteColor;
  noteLocked: boolean;
}

export interface UpsertReminderInput {
  noteId: string;
  remindAt: string;
  soundEnabled?: boolean;
  repeatRule?: RepeatRule;
}

export interface Account {
  id: string;
  username: string;
  displayName: string;
  createdAt: string;
}

export interface AuthResult {
  account: Account;
  recoveryCode: string | null;
}

export interface PinSetupResult {
  recoveryCode: string;
}

export interface TagSummary {
  name: string;
  count: number;
}

export interface BackupImportResult {
  safetyBackupPath: string;
  restoredAttachments: number;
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
  tasksCompleted?: number;
  tasksTotal?: number;
}

export interface ListNotesFilter {
  view: NoteView;
  query?: string;
  color?: NoteColor | null;
  tag?: string | null;
}

export type GlobalShortcutAction =
  | 'quickCapture'
  | 'screenshot'
  | 'clipboard'
  | 'hub'
  | 'gather';

export interface AppSettings {
  theme: ThemeMode;
  defaultColor: NoteColor;
  restoreOpenNotes: boolean;
  autoCheckUpdates: boolean;
  hubLayout: HubLayout;
  quickCaptureShortcut: string;
  screenshotShortcut: string;
  clipboardShortcut: string;
  hubShortcut: string;
  gatherShortcut: string;
  launchOnStartup: boolean;
  minimizeToTray: boolean;
  hasPin: boolean;
  autoLockMinutes: number;
  defaultOpacity: number;
  reminderSoundEnabled: boolean;
}

export interface UpdateSettingsInput {
  theme?: ThemeMode;
  defaultColor?: NoteColor;
  restoreOpenNotes?: boolean;
  autoCheckUpdates?: boolean;
  hubLayout?: HubLayout;
  quickCaptureShortcut?: string;
  screenshotShortcut?: string;
  clipboardShortcut?: string;
  hubShortcut?: string;
  gatherShortcut?: string;
  launchOnStartup?: boolean;
  minimizeToTray?: boolean;
  autoLockMinutes?: number;
  defaultOpacity?: number;
  reminderSoundEnabled?: boolean;
}

export type ClipboardKind = 'text' | 'link' | 'code' | 'color' | 'image';

export interface ClipboardItem {
  id: string;
  kind: ClipboardKind;
  content: string;
  preview: string;
  label: string;
  imageFile: string | null;
  isPinned: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ListClipboardFilter {
  query?: string;
  kind?: ClipboardKind;
  pinnedOnly?: boolean;
}

export interface RecordingConfig {
  x: number;
  y: number;
  width: number;
  height: number;
  fps: number;
  showCursor: boolean;
  showClicks: boolean;
  recordMic: boolean;
  recordSystemAudio: boolean;
  initialAnnotationsJson?: string | null;
}

export interface RecordingStatusPayload {
  active: boolean;
  paused: boolean;
  drawMode: boolean;
  micMuted: boolean;
  showClicks: boolean;
  regionX: number;
  regionY: number;
  regionW: number;
  regionH: number;
  initialAnnotationsJson?: string | null;
}

export interface PendingVideoPayload {
  videoUrl: string;
  filePath: string;
  width: number;
  height: number;
  durationMs: number;
  sizeBytes: number;
}

export interface MouseClickEvent {
  x: number;
  y: number;
  button: 'left' | 'right';
}
