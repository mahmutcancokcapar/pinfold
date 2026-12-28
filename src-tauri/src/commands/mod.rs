use tauri::{AppHandle, Emitter, State};

use crate::db::Database;
use crate::domain::error::AppResult;
use crate::domain::models::{
    AppSettings, CreateNoteInput, ListNotesFilter, Note, UpdateNoteInput, UpdateSettingsInput,
};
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
pub fn focus_hub(app: AppHandle) -> AppResult<()> {
    windows::focus_hub_window(&app)
}

#[tauri::command]
pub fn gather_note_windows(app: AppHandle, db: State<'_, Database>) -> AppResult<usize> {
    windows::gather_note_windows(&app, &db)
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
