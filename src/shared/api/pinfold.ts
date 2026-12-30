import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';

import type {
  Account,
  AppSettings,
  AuthResult,
  BackupImportResult,
  ClipboardItem,
  CreateNoteInput,
  ExportFormat,
  GlobalShortcutAction,
  ListClipboardFilter,
  ListNotesFilter,
  MouseClickEvent,
  Note,
  NoteAttachment,
  NoteReminder,
  NoteRevision,
  PendingVideoPayload,
  PinSetupResult,
  RecordingConfig,
  RecordingStatusPayload,
  ReminderWithNote,
  TagSummary,
  UpdateNoteInput,
  UpdateSettingsInput,
  UpsertReminderInput,
} from '@/shared/types/note';

export const pinfoldApi = {
  getCurrentAccount: () => invoke<Account | null>('get_current_account'),
  registerAccount: (username: string, displayName: string, password: string) =>
    invoke<AuthResult>('register_account', { username, displayName, password }),
  loginAccount: (username: string, password: string) =>
    invoke<AuthResult>('login_account', { username, password }),
  logoutAccount: () => invoke<void>('logout_account'),
  changeAccountPassword: (currentPassword: string, newPassword: string) =>
    invoke<void>('change_account_password', { currentPassword, newPassword }),
  resetAccountPassword: (username: string, recoveryCode: string, newPassword: string) =>
    invoke<AuthResult>('reset_account_password', { username, recoveryCode, newPassword }),
  deleteCurrentAccount: (password: string) =>
    invoke<void>('delete_current_account', { password }),
  listNotes: (filter: ListNotesFilter) => invoke<Note[]>('list_notes', { filter }),
  getNote: (id: string) => invoke<Note>('get_note', { id }),
  createNote: (input: CreateNoteInput = {}) => invoke<Note>('create_note', { input }),
  updateNote: (input: UpdateNoteInput) => invoke<Note>('update_note', { input }),
  archiveNote: (id: string) => invoke<Note>('archive_note', { id }),
  unarchiveNote: (id: string) => invoke<Note>('unarchive_note', { id }),
  trashNote: (id: string) => invoke<Note>('trash_note', { id }),
  restoreNote: (id: string) => invoke<Note>('restore_note', { id }),
  deleteNotePermanently: (id: string) => invoke<void>('delete_note_permanently', { id }),
  emptyTrash: () => invoke<number>('empty_trash'),
  openNoteWindow: (id: string) => invoke<void>('open_note_window', { id }),
  closeNoteWindow: (id: string) => invoke<void>('close_note_window', { id }),
  setNoteAlwaysOnTop: (id: string, alwaysOnTop: boolean) =>
    invoke<Note>('set_note_always_on_top', { id, alwaysOnTop }),
  setNoteOpacity: (id: string, opacity: number) =>
    invoke<Note>('set_note_opacity', { id, opacity }),
  setNoteCollapsed: (id: string, collapsed: boolean) =>
    invoke<Note>('set_note_collapsed', { id, collapsed }),
  setupPin: (pin: string) => invoke<PinSetupResult>('setup_pin', { pin }),
  verifyPin: (pin: string) => invoke<boolean>('verify_pin', { pin }),
  changePin: (currentPin: string, newPin: string) =>
    invoke<PinSetupResult>('change_pin', { currentPin, newPin }),
  resetPinWithRecovery: (recoveryCode: string, newPin: string) =>
    invoke<PinSetupResult>('reset_pin_with_recovery', { recoveryCode, newPin }),
  setNoteLocked: (id: string, locked: boolean) =>
    invoke<Note>('set_note_locked', { id, locked }),
  upsertReminder: (input: UpsertReminderInput) =>
    invoke<NoteReminder>('upsert_reminder', { input }),
  getActiveReminder: (noteId: string) =>
    invoke<NoteReminder | null>('get_active_reminder', { noteId }),
  listMissedReminders: () => invoke<ReminderWithNote[]>('list_missed_reminders'),
  snoozeReminder: (reminderId: string, minutes: number) =>
    invoke<NoteReminder>('snooze_reminder', { reminderId, minutes }),
  completeReminder: (reminderId: string) =>
    invoke<NoteReminder>('complete_reminder', { reminderId }),
  dismissReminder: (reminderId: string) =>
    invoke<NoteReminder>('dismiss_reminder', { reminderId }),
  focusHub: () => invoke<void>('focus_hub'),
  gatherNoteWindows: () => invoke<number>('gather_note_windows'),
  openQuickCapture: () => invoke<void>('open_quick_capture'),
  closeQuickCapture: () => invoke<void>('close_quick_capture'),
  setGlobalShortcut: (action: GlobalShortcutAction, shortcut: string) =>
    invoke<AppSettings>('set_global_shortcut', { action, shortcut }),
  setQuickCaptureShortcut: (shortcut: string) =>
    invoke<AppSettings>('set_quick_capture_shortcut', { shortcut }),
  setScreenshotShortcut: (shortcut: string) =>
    invoke<AppSettings>('set_screenshot_shortcut', { shortcut }),
  captureScreenshotNote: () => invoke<void>('capture_screenshot_note'),
  getPendingScreenshot: () =>
    invoke<{ imageUrl: string; width: number; height: number } | null>('get_pending_screenshot'),
  commitScreenshotNote: (pngBytes: number[]) =>
    invoke<Note>('commit_screenshot_note', { pngBytes }),
  copyScreenshotToClipboard: (pngBytes: number[]) =>
    invoke<void>('copy_screenshot_to_clipboard', { pngBytes }),
  cancelScreenshotOverlay: () => invoke<void>('cancel_screenshot_overlay'),
  openImageViewer: (src: string) => invoke<void>('open_image_viewer', { src }),
  openClipboardWindow: () => invoke<void>('open_clipboard_window'),
  closeClipboardWindow: () => invoke<void>('close_clipboard_window'),
  listClipboardItems: (filter: ListClipboardFilter = {}) =>
    invoke<ClipboardItem[]>('list_clipboard_items', { filter }),
  copyClipboardItem: (id: string, autoPaste = false) =>
    invoke<void>('copy_clipboard_item', { id, autoPaste }),
  toggleClipboardPin: (id: string) => invoke<ClipboardItem>('toggle_clipboard_pin', { id }),
  setClipboardLabel: (id: string, label: string) =>
    invoke<ClipboardItem>('set_clipboard_label', { id, label }),
  deleteClipboardItem: (id: string) => invoke<void>('delete_clipboard_item', { id }),
  clearClipboardHistory: () => invoke<number>('clear_clipboard_history'),
  convertClipboardToNote: (id: string) => invoke<Note>('convert_clipboard_to_note', { id }),
  getClipboardPaused: () => invoke<boolean>('get_clipboard_paused'),
  setClipboardPaused: (paused: boolean) => invoke<boolean>('set_clipboard_paused', { paused }),
  setLaunchOnStartup: (enabled: boolean) =>
    invoke<AppSettings>('set_launch_on_startup', { enabled }),
  listRevisions: (noteId: string) => invoke<NoteRevision[]>('list_revisions', { noteId }),
  restoreRevision: (noteId: string, revisionId: string) =>
    invoke<Note>('restore_revision', { noteId, revisionId }),
  listTags: () => invoke<TagSummary[]>('list_tags'),
  addTagToNote: (noteId: string, tag: string) =>
    invoke<Note>('add_tag_to_note', { noteId, tag }),
  removeTagFromNote: (noteId: string, tag: string) =>
    invoke<Note>('remove_tag_from_note', { noteId, tag }),
  saveAttachment: (noteId: string, mimeType: string, bytes: number[]) =>
    invoke<NoteAttachment>('save_attachment', { noteId, mimeType, bytes }),
  exportBackup: (destPath: string) => invoke<void>('export_backup', { destPath }),
  importBackup: (zipPath: string) => invoke<BackupImportResult>('import_backup', { zipPath }),
  exportNote: (noteId: string, format: ExportFormat, destPath: string) =>
    invoke<void>('export_note', { noteId, format, destPath }),
  getSettings: () => invoke<AppSettings>('get_settings'),
  updateSettings: (input: UpdateSettingsInput) => invoke<AppSettings>('update_settings', { input }),
  prepareForUpdate: () => invoke<string>('prepare_for_update'),
  launchUninstaller: () => invoke<void>('launch_uninstaller'),
  startScreenRecording: (config: RecordingConfig) =>
    invoke<void>('start_screen_recording', { config }),
  getRecordingStatus: () => invoke<RecordingStatusPayload | null>('get_recording_status'),
  pauseScreenRecording: () => invoke<RecordingStatusPayload>('pause_screen_recording'),
  resumeScreenRecording: () => invoke<RecordingStatusPayload>('resume_screen_recording'),
  stopScreenRecording: () => invoke<PendingVideoPayload>('stop_screen_recording'),
  cancelScreenRecording: () => invoke<void>('cancel_screen_recording'),
  setRecordingDrawMode: (enabled: boolean) =>
    invoke<RecordingStatusPayload>('set_recording_draw_mode', { enabled }),
  setRecordingMicMuted: (muted: boolean) =>
    invoke<RecordingStatusPayload>('set_recording_mic_muted', { muted }),
  emitRecordingDrawCommand: (command: string) =>
    invoke<void>('emit_recording_draw_command', { command }),
  getPendingVideo: () => invoke<PendingVideoPayload | null>('get_pending_video'),
  saveRecordedVideo: (destPath: string) => invoke<void>('save_recorded_video', { destPath }),
  attachRecordedVideoToNote: () => invoke<Note>('attach_recorded_video_to_note'),
  closeVideoPreview: () => invoke<void>('close_video_preview'),
  extractTextFromPng: (pngBytes: number[]) => invoke<string>('extract_text_from_png', { pngBytes }),
  copyTextAndCloseOverlay: (text: string) => invoke<void>('copy_text_and_close_overlay', { text }),
  createNoteFromOcrText: (text: string) => invoke<Note>('create_note_from_ocr_text', { text }),
  openColorPicker: () => invoke<void>('open_color_picker'),

  onNotesChanged: (handler: (noteId: string) => void): Promise<UnlistenFn> =>
    listen<string>('pinfold:notes-changed', (event) => handler(event.payload)),

  onNoteUpdated: (handler: (note: Note) => void): Promise<UnlistenFn> =>
    listen<Note>('pinfold:note-updated', (event) => handler(event.payload)),

  onSettingsChanged: (handler: (settings: AppSettings) => void): Promise<UnlistenFn> =>
    listen<AppSettings>('pinfold:settings-changed', (event) => handler(event.payload)),

  onReminderFired: (handler: (item: ReminderWithNote) => void): Promise<UnlistenFn> =>
    listen<ReminderWithNote>('pinfold:reminder-fired', (event) => handler(event.payload)),

  onMissedReminders: (handler: (items: ReminderWithNote[]) => void): Promise<UnlistenFn> =>
    listen<ReminderWithNote[]>('pinfold:missed-reminders', (event) => handler(event.payload)),

  onAuthChanged: (handler: (account: Account | null) => void): Promise<UnlistenFn> =>
    listen<Account | null>('pinfold:auth-changed', (event) => handler(event.payload)),

  onClipboardChanged: (handler: (id: string) => void): Promise<UnlistenFn> =>
    listen<string>('pinfold:clipboard-changed', (event) => handler(event.payload)),

  onRecordingState: (handler: (status: RecordingStatusPayload) => void): Promise<UnlistenFn> =>
    listen<RecordingStatusPayload>('pinfold:recording-state', (event) => handler(event.payload)),

  onMouseClick: (handler: (click: MouseClickEvent) => void): Promise<UnlistenFn> =>
    listen<MouseClickEvent>('pinfold:mouse-click', (event) => handler(event.payload)),

  onRecordingDrawCommand: (handler: (cmd: string) => void): Promise<UnlistenFn> =>
    listen<string>('pinfold:recording-draw-command', (event) => handler(event.payload)),
};
