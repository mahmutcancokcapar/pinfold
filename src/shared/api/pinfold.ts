import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';

import type {
  AppSettings,
  CreateNoteInput,
  ListNotesFilter,
  Note,
  UpdateNoteInput,
  UpdateSettingsInput,
} from '@/shared/types/note';

export const pinfoldApi = {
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
  focusHub: () => invoke<void>('focus_hub'),
  gatherNoteWindows: () => invoke<number>('gather_note_windows'),
  getSettings: () => invoke<AppSettings>('get_settings'),
  updateSettings: (input: UpdateSettingsInput) => invoke<AppSettings>('update_settings', { input }),
  prepareForUpdate: () => invoke<string>('prepare_for_update'),

  onNotesChanged: (handler: (noteId: string) => void): Promise<UnlistenFn> =>
    listen<string>('pinfold:notes-changed', (event) => handler(event.payload)),

  onNoteUpdated: (handler: (note: Note) => void): Promise<UnlistenFn> =>
    listen<Note>('pinfold:note-updated', (event) => handler(event.payload)),

  onSettingsChanged: (handler: (settings: AppSettings) => void): Promise<UnlistenFn> =>
    listen<AppSettings>('pinfold:settings-changed', (event) => handler(event.payload)),
};
