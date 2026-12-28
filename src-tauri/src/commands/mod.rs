use std::path::PathBuf;

use tauri::{AppHandle, Emitter, State};
use tauri_plugin_autostart::ManagerExt;

use crate::backup;
use crate::db::Database;
use crate::domain::error::{AppResult, PinfoldError};
use crate::domain::models::{
    AppSettings, BackupImportResult, CreateNoteInput, ExportFormat, ListNotesFilter, Note,
    NoteAttachment, NoteReminder, NoteRevision, PinSetupResult, ReminderWithNote, TagSummary,
    UpdateNoteInput, UpdateSettingsInput, UpsertReminderInput,
};
use crate::scheduler;
use crate::shortcuts;
use crate::updater;
use crate::windows::{self, EVENT_NOTES_CHANGED};

const EVENT_NOTE_UPDATED: &str = "pinfold:note-updated";
const EVENT_SETTINGS_CHANGED: &str = "pinfold:settings-changed";

#[tauri::command]
pub fn list_notes(db: State<'_, Database>, filter: ListNotesFilter) -> AppResult<Vec<Note>> {
    db.list_notes(filter)
}

#[tauri::command]
pub fn get_note(db: State<'_, Database>, id: String) -> AppResult<Note> {
    db.get_note(&id)
}

#[tauri::command]
pub fn create_note(
    app: AppHandle,
    db: State<'_, Database>,
    input: CreateNoteInput,
) -> AppResult<Note> {
    let should_open = input.open_window.unwrap_or(true);
    let note = db.create_note(input)?;
    if should_open {
        windows::open_or_focus_note_window(&app, &db, &note)?;
    } else {
        let _ = app.emit(EVENT_NOTES_CHANGED, &note.id);
    }
    db.get_note(&note.id)
}

#[tauri::command]
pub fn update_note(
    app: AppHandle,
    db: State<'_, Database>,
    input: UpdateNoteInput,
) -> AppResult<Note> {
    let note = db.update_note(input)?;
    let _ = app.emit(EVENT_NOTE_UPDATED, &note);
    let _ = app.emit(EVENT_NOTES_CHANGED, &note.id);
    Ok(note)
}

#[tauri::command]
pub fn archive_note(app: AppHandle, db: State<'_, Database>, id: String) -> AppResult<Note> {
    windows::close_note_window(&app, &db, &id)?;
    let note = db.set_archived(&id, true)?;
    let _ = app.emit(EVENT_NOTES_CHANGED, &note.id);
    Ok(note)
}

#[tauri::command]
pub fn unarchive_note(app: AppHandle, db: State<'_, Database>, id: String) -> AppResult<Note> {
    let note = db.set_archived(&id, false)?;
    let _ = app.emit(EVENT_NOTES_CHANGED, &note.id);
    Ok(note)
}

#[tauri::command]
pub fn trash_note(app: AppHandle, db: State<'_, Database>, id: String) -> AppResult<Note> {
    windows::close_note_window(&app, &db, &id)?;
    let note = db.move_to_trash(&id)?;
    let _ = app.emit(EVENT_NOTES_CHANGED, &note.id);
    Ok(note)
}

#[tauri::command]
pub fn restore_note(app: AppHandle, db: State<'_, Database>, id: String) -> AppResult<Note> {
    let note = db.restore_from_trash(&id)?;
    let _ = app.emit(EVENT_NOTES_CHANGED, &note.id);
    Ok(note)
}

#[tauri::command]
pub fn delete_note_permanently(
    app: AppHandle,
    db: State<'_, Database>,
    id: String,
) -> AppResult<()> {
    windows::close_note_window(&app, &db, &id)?;
    db.delete_permanently(&id)?;
    let _ = app.emit(EVENT_NOTES_CHANGED, &id);
    Ok(())
}

#[tauri::command]
pub fn empty_trash(app: AppHandle, db: State<'_, Database>) -> AppResult<usize> {
    let removed = db.empty_trash()?;
    let _ = app.emit(EVENT_NOTES_CHANGED, "trash-emptied");
    Ok(removed)
}

#[tauri::command]
pub fn open_note_window(app: AppHandle, db: State<'_, Database>, id: String) -> AppResult<()> {
    let note = db.get_note(&id)?;
    windows::open_or_focus_note_window(&app, &db, &note)
}

#[tauri::command]
pub fn close_note_window(app: AppHandle, db: State<'_, Database>, id: String) -> AppResult<()> {
    windows::close_note_window(&app, &db, &id)
}

#[tauri::command]
pub fn set_note_always_on_top(
    app: AppHandle,
    db: State<'_, Database>,
    id: String,
    always_on_top: bool,
) -> AppResult<Note> {
    windows::set_note_always_on_top(&app, &db, &id, always_on_top)
}

#[tauri::command]
pub fn set_note_opacity(
    app: AppHandle,
    db: State<'_, Database>,
    id: String,
    opacity: f64,
) -> AppResult<Note> {
    windows::set_note_opacity(&app, &db, &id, opacity)
}

#[tauri::command]
pub fn set_note_collapsed(
    app: AppHandle,
    db: State<'_, Database>,
    id: String,
    collapsed: bool,
) -> AppResult<Note> {
    windows::set_note_collapsed(&app, &db, &id, collapsed)
}

#[tauri::command]
pub fn setup_pin(
    app: AppHandle,
    db: State<'_, Database>,
    pin: String,
) -> AppResult<PinSetupResult> {
    let res = db.setup_pin(&pin)?;
    if let Ok(settings) = db.get_settings() {
        let _ = app.emit(EVENT_SETTINGS_CHANGED, &settings);
    }
    Ok(res)
}

#[tauri::command]
pub fn verify_pin(db: State<'_, Database>, pin: String) -> AppResult<bool> {
    db.verify_pin(&pin)
}

#[tauri::command]
pub fn change_pin(
    app: AppHandle,
    db: State<'_, Database>,
    current_pin: String,
    new_pin: String,
) -> AppResult<PinSetupResult> {
    let res = db.change_pin(&current_pin, &new_pin)?;
    if let Ok(settings) = db.get_settings() {
        let _ = app.emit(EVENT_SETTINGS_CHANGED, &settings);
    }
    Ok(res)
}

#[tauri::command]
pub fn reset_pin_with_recovery(
    app: AppHandle,
    db: State<'_, Database>,
    recovery_code: String,
    new_pin: String,
) -> AppResult<PinSetupResult> {
    let res = db.reset_pin_with_recovery(&recovery_code, &new_pin)?;
    if let Ok(settings) = db.get_settings() {
        let _ = app.emit(EVENT_SETTINGS_CHANGED, &settings);
    }
    Ok(res)
}

#[tauri::command]
pub fn set_note_locked(
    app: AppHandle,
    db: State<'_, Database>,
    id: String,
    locked: bool,
) -> AppResult<Note> {
    let note = db.set_note_locked(&id, locked)?;
    let _ = app.emit(EVENT_NOTE_UPDATED, &note);
    let _ = app.emit(EVENT_NOTES_CHANGED, &note.id);
    Ok(note)
}

#[tauri::command]
pub fn upsert_reminder(
    app: AppHandle,
    db: State<'_, Database>,
    input: UpsertReminderInput,
) -> AppResult<NoteReminder> {
    let reminder = db.upsert_reminder(input)?;
    if let Ok(missed) = db.list_missed_reminders() {
        let _ = app.emit(scheduler::EVENT_MISSED_REMINDERS, &missed);
    }
    Ok(reminder)
}

#[tauri::command]
pub fn get_active_reminder(
    db: State<'_, Database>,
    note_id: String,
) -> AppResult<Option<NoteReminder>> {
    db.get_active_reminder_for_note(&note_id)
}

#[tauri::command]
pub fn list_missed_reminders(db: State<'_, Database>) -> AppResult<Vec<ReminderWithNote>> {
    db.list_missed_reminders()
}

#[tauri::command]
pub fn snooze_reminder(
    app: AppHandle,
    db: State<'_, Database>,
    reminder_id: String,
    minutes: i64,
) -> AppResult<NoteReminder> {
    let reminder = db.snooze_reminder(&reminder_id, minutes)?;
    if let Ok(missed) = db.list_missed_reminders() {
        let _ = app.emit(scheduler::EVENT_MISSED_REMINDERS, &missed);
    }
    Ok(reminder)
}

#[tauri::command]
pub fn complete_reminder(
    app: AppHandle,
    db: State<'_, Database>,
    reminder_id: String,
) -> AppResult<NoteReminder> {
    let reminder = db.update_reminder_status(&reminder_id, "completed")?;
    if let Ok(missed) = db.list_missed_reminders() {
        let _ = app.emit(scheduler::EVENT_MISSED_REMINDERS, &missed);
    }
    Ok(reminder)
}

#[tauri::command]
pub fn dismiss_reminder(
    app: AppHandle,
    db: State<'_, Database>,
    reminder_id: String,
) -> AppResult<NoteReminder> {
    let reminder = db.update_reminder_status(&reminder_id, "dismissed")?;
    if let Ok(missed) = db.list_missed_reminders() {
        let _ = app.emit(scheduler::EVENT_MISSED_REMINDERS, &missed);
    }
    Ok(reminder)
}

#[tauri::command]
pub fn focus_hub(app: AppHandle) -> AppResult<()> {
    windows::focus_hub_window(&app)
}

#[tauri::command]
pub fn gather_note_windows(app: AppHandle, db: State<'_, Database>) -> AppResult<usize> {
    windows::gather_note_windows(&app, &db)
}

#[tauri::command]
pub fn open_quick_capture(app: AppHandle) -> AppResult<()> {
    windows::open_quick_capture_window(&app)
}

#[tauri::command]
pub fn close_quick_capture(app: AppHandle) -> AppResult<()> {
    windows::close_quick_capture_window(&app)
}

#[tauri::command]
pub fn set_quick_capture_shortcut(
    app: AppHandle,
    db: State<'_, Database>,
    shortcut: String,
) -> AppResult<AppSettings> {
    let current = db.get_settings()?;
    shortcuts::update_quick_capture_shortcut(&app, &current.quick_capture_shortcut, &shortcut)?;
    let updated = db.update_settings(UpdateSettingsInput {
        quick_capture_shortcut: Some(shortcut),
        ..Default::default()
    })?;
    let _ = app.emit(EVENT_SETTINGS_CHANGED, &updated);
    Ok(updated)
}

#[tauri::command]
pub fn set_launch_on_startup(
    app: AppHandle,
    db: State<'_, Database>,
    enabled: bool,
) -> AppResult<AppSettings> {
    let autolaunch = app.autolaunch();
    if enabled {
        autolaunch
            .enable()
            .map_err(|e| PinfoldError::Window(e.to_string()))?;
    } else {
        let _ = autolaunch.disable();
    }

    let updated = db.update_settings(UpdateSettingsInput {
        launch_on_startup: Some(enabled),
        ..Default::default()
    })?;
    let _ = app.emit(EVENT_SETTINGS_CHANGED, &updated);
    Ok(updated)
}

#[tauri::command]
pub fn list_revisions(db: State<'_, Database>, note_id: String) -> AppResult<Vec<NoteRevision>> {
    db.list_revisions(&note_id)
}

#[tauri::command]
pub fn restore_revision(
    app: AppHandle,
    db: State<'_, Database>,
    note_id: String,
    revision_id: String,
) -> AppResult<Note> {
    let note = db.restore_revision(&note_id, &revision_id)?;
    let _ = app.emit(EVENT_NOTE_UPDATED, &note);
    let _ = app.emit(EVENT_NOTES_CHANGED, &note.id);
    Ok(note)
}

#[tauri::command]
pub fn list_tags(db: State<'_, Database>) -> AppResult<Vec<TagSummary>> {
    db.list_tags()
}

#[tauri::command]
pub fn add_tag_to_note(
    app: AppHandle,
    db: State<'_, Database>,
    note_id: String,
    tag: String,
) -> AppResult<Note> {
    let note = db.add_tag_to_note(&note_id, &tag)?;
    let _ = app.emit(EVENT_NOTE_UPDATED, &note);
    let _ = app.emit(EVENT_NOTES_CHANGED, &note.id);
    Ok(note)
}

#[tauri::command]
pub fn remove_tag_from_note(
    app: AppHandle,
    db: State<'_, Database>,
    note_id: String,
    tag: String,
) -> AppResult<Note> {
    let note = db.remove_tag_from_note(&note_id, &tag)?;
    let _ = app.emit(EVENT_NOTE_UPDATED, &note);
    let _ = app.emit(EVENT_NOTES_CHANGED, &note.id);
    Ok(note)
}

#[tauri::command]
pub fn save_attachment(
    db: State<'_, Database>,
    note_id: String,
    mime_type: String,
    bytes: Vec<u8>,
) -> AppResult<NoteAttachment> {
    db.save_attachment(&note_id, &mime_type, &bytes)
}

#[tauri::command]
pub fn export_backup(db: State<'_, Database>, dest_path: String) -> AppResult<()> {
    backup::export_backup_zip(&db, &PathBuf::from(dest_path))
}

#[tauri::command]
pub fn import_backup(
    app: AppHandle,
    db: State<'_, Database>,
    zip_path: String,
) -> AppResult<BackupImportResult> {
    windows::close_all_note_windows(&app);
    let result = backup::import_backup_zip(&db, &PathBuf::from(zip_path))?;
    windows::restore_open_notes(&app, &db);
    let _ = app.emit(EVENT_NOTES_CHANGED, "backup-restored");
    if let Ok(settings) = db.get_settings() {
        let _ = app.emit(EVENT_SETTINGS_CHANGED, &settings);
    }
    Ok(result)
}

#[tauri::command]
pub fn export_note(
    db: State<'_, Database>,
    note_id: String,
    format: ExportFormat,
    dest_path: String,
) -> AppResult<()> {
    let note = db.get_note(&note_id)?;
    backup::export_note_to_file(&note, format, &PathBuf::from(dest_path))
}

#[tauri::command]
pub fn get_settings(db: State<'_, Database>) -> AppResult<AppSettings> {
    db.get_settings()
}

#[tauri::command]
pub fn update_settings(
    app: AppHandle,
    db: State<'_, Database>,
    input: UpdateSettingsInput,
) -> AppResult<AppSettings> {
    let settings = db.update_settings(input)?;
    let _ = app.emit(EVENT_SETTINGS_CHANGED, &settings);
    Ok(settings)
}

#[tauri::command]
pub fn prepare_for_update(db: State<'_, Database>) -> AppResult<String> {
    updater::create_pre_update_backup(&db)
}
