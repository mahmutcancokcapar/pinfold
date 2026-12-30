use std::path::PathBuf;

use tauri::{AppHandle, Emitter, State};
use tauri_plugin_autostart::ManagerExt;

use crate::accounts::{Account, AuthResult};
use crate::backup;
use crate::capture::{self, PendingCaptureState, PendingScreenshotPayload};
use crate::clipboard::{self, ClipboardWatcherState, EVENT_CLIPBOARD_CHANGED};
use crate::db::clipboard_repo::{ClipboardItem, ListClipboardFilter};
use crate::domain::error::{AppResult, PinfoldError};
use crate::domain::models::{
    AppSettings, BackupImportResult, CreateNoteInput, ExportFormat, ListNotesFilter, Note,
    NoteAttachment, NoteReminder, NoteRevision, PinSetupResult, ReminderWithNote, TagSummary,
    UpdateNoteInput, UpdateSettingsInput, UpsertReminderInput,
};
use crate::recorder::{
    PendingVideoPayload, RecorderState, RecordingConfig, RecordingStatusPayload,
    EVENT_RECORDING_DRAW_COMMAND,
};
use crate::scheduler;
use crate::session::SessionManager;
use crate::shortcuts;
use crate::updater;
use crate::windows::{self, EVENT_NOTES_CHANGED};

const EVENT_NOTE_UPDATED: &str = "pinfold:note-updated";
const EVENT_SETTINGS_CHANGED: &str = "pinfold:settings-changed";
const EVENT_AUTH_CHANGED: &str = "pinfold:auth-changed";

fn bootstrap_session_runtime(app: &AppHandle, sessions: &SessionManager) {
    if let Ok(db) = sessions.active_db() {
        if let Ok(settings) = db.get_settings() {
            let _ = shortcuts::register_all_shortcuts(app, &settings);
            let _ = app.emit(EVENT_SETTINGS_CHANGED, &settings);
        }
        windows::restore_open_notes(app, &db);
        scheduler::check_missed_for_active_session(app);
    }
}

#[tauri::command]
pub fn get_current_account(sessions: State<'_, SessionManager>) -> Option<Account> {
    sessions.current_account()
}

#[tauri::command]
pub async fn register_account(
    app: AppHandle,
    sessions: State<'_, SessionManager>,
    username: String,
    display_name: String,
    password: String,
) -> AppResult<AuthResult> {
    windows::close_all_note_windows(&app);
    let _ = windows::close_quick_capture_window(&app);
    let result = sessions.register(&username, &display_name, &password)?;
    bootstrap_session_runtime(&app, &sessions);
    let _ = app.emit(EVENT_AUTH_CHANGED, Some(&result.account));
    Ok(result)
}

#[tauri::command]
pub async fn login_account(
    app: AppHandle,
    sessions: State<'_, SessionManager>,
    username: String,
    password: String,
) -> AppResult<AuthResult> {
    windows::close_all_note_windows(&app);
    let _ = windows::close_quick_capture_window(&app);
    let result = sessions.login(&username, &password)?;
    bootstrap_session_runtime(&app, &sessions);
    let _ = app.emit(EVENT_AUTH_CHANGED, Some(&result.account));
    Ok(result)
}

#[tauri::command]
pub fn logout_account(
    app: AppHandle,
    sessions: State<'_, SessionManager>,
    pending: State<'_, PendingCaptureState>,
    recorder: State<'_, RecorderState>,
) -> AppResult<()> {
    let _ = recorder.cancel();
    windows::close_recording_windows(&app);
    windows::close_video_preview_window(&app);
    windows::close_all_note_windows(&app);
    let _ = windows::close_quick_capture_window(&app);
    let _ = windows::close_screenshot_overlay_window(&app);
    let _ = windows::close_clipboard_window(&app);
    pending.clear();
    shortcuts::unregister_all_shortcuts(&app);
    sessions.logout()?;
    let _ = app.emit(EVENT_AUTH_CHANGED, Option::<Account>::None);
    Ok(())
}

#[tauri::command]
pub fn change_account_password(
    sessions: State<'_, SessionManager>,
    current_password: String,
    new_password: String,
) -> AppResult<()> {
    sessions.change_password(&current_password, &new_password)
}

#[tauri::command]
pub async fn reset_account_password(
    app: AppHandle,
    sessions: State<'_, SessionManager>,
    username: String,
    recovery_code: String,
    new_password: String,
) -> AppResult<AuthResult> {
    windows::close_all_note_windows(&app);
    let _ = windows::close_quick_capture_window(&app);
    let result = sessions.reset_password_with_recovery(&username, &recovery_code, &new_password)?;
    bootstrap_session_runtime(&app, &sessions);
    let _ = app.emit(EVENT_AUTH_CHANGED, Some(&result.account));
    Ok(result)
}

#[tauri::command]
pub fn delete_current_account(
    app: AppHandle,
    sessions: State<'_, SessionManager>,
    pending: State<'_, PendingCaptureState>,
    recorder: State<'_, RecorderState>,
    password: String,
) -> AppResult<()> {
    let _ = recorder.cancel();
    windows::close_recording_windows(&app);
    windows::close_video_preview_window(&app);
    windows::close_all_note_windows(&app);
    let _ = windows::close_quick_capture_window(&app);
    let _ = windows::close_screenshot_overlay_window(&app);
    let _ = windows::close_clipboard_window(&app);
    pending.clear();
    shortcuts::unregister_all_shortcuts(&app);
    sessions.delete_current_account(&password)?;
    let _ = app.emit(EVENT_AUTH_CHANGED, Option::<Account>::None);
    Ok(())
}

#[tauri::command]
pub fn list_notes(
    sessions: State<'_, SessionManager>,
    filter: ListNotesFilter,
) -> AppResult<Vec<Note>> {
    sessions.active_db()?.list_notes(filter)
}

#[tauri::command]
pub fn get_note(sessions: State<'_, SessionManager>, id: String) -> AppResult<Note> {
    sessions.active_db()?.get_note(&id)
}

#[tauri::command]
pub async fn create_note(
    app: AppHandle,
    sessions: State<'_, SessionManager>,
    input: CreateNoteInput,
) -> AppResult<Note> {
    let db = sessions.active_db()?;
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
    sessions: State<'_, SessionManager>,
    input: UpdateNoteInput,
) -> AppResult<Note> {
    let note = sessions.active_db()?.update_note(input)?;
    let _ = app.emit(EVENT_NOTE_UPDATED, &note);
    let _ = app.emit(EVENT_NOTES_CHANGED, &note.id);
    Ok(note)
}

#[tauri::command]
pub fn archive_note(
    app: AppHandle,
    sessions: State<'_, SessionManager>,
    id: String,
) -> AppResult<Note> {
    let db = sessions.active_db()?;
    windows::close_note_window(&app, &db, &id)?;
    let note = db.set_archived(&id, true)?;
    let _ = app.emit(EVENT_NOTES_CHANGED, &note.id);
    Ok(note)
}

#[tauri::command]
pub fn unarchive_note(
    app: AppHandle,
    sessions: State<'_, SessionManager>,
    id: String,
) -> AppResult<Note> {
    let note = sessions.active_db()?.set_archived(&id, false)?;
    let _ = app.emit(EVENT_NOTES_CHANGED, &note.id);
    Ok(note)
}

#[tauri::command]
pub fn trash_note(
    app: AppHandle,
    sessions: State<'_, SessionManager>,
    id: String,
) -> AppResult<Note> {
    let db = sessions.active_db()?;
    windows::close_note_window(&app, &db, &id)?;
    let note = db.move_to_trash(&id)?;
    let _ = app.emit(EVENT_NOTES_CHANGED, &note.id);
    Ok(note)
}

#[tauri::command]
pub fn restore_note(
    app: AppHandle,
    sessions: State<'_, SessionManager>,
    id: String,
) -> AppResult<Note> {
    let note = sessions.active_db()?.restore_from_trash(&id)?;
    let _ = app.emit(EVENT_NOTES_CHANGED, &note.id);
    Ok(note)
}

#[tauri::command]
pub fn delete_note_permanently(
    app: AppHandle,
    sessions: State<'_, SessionManager>,
    id: String,
) -> AppResult<()> {
    let db = sessions.active_db()?;
    windows::close_note_window(&app, &db, &id)?;
    db.delete_permanently(&id)?;
    let _ = app.emit(EVENT_NOTES_CHANGED, &id);
    Ok(())
}

#[tauri::command]
pub fn empty_trash(app: AppHandle, sessions: State<'_, SessionManager>) -> AppResult<usize> {
    let removed = sessions.active_db()?.empty_trash()?;
    let _ = app.emit(EVENT_NOTES_CHANGED, "trash-emptied");
    Ok(removed)
}

#[tauri::command]
pub async fn open_note_window(
    app: AppHandle,
    sessions: State<'_, SessionManager>,
    id: String,
) -> AppResult<()> {
    let db = sessions.active_db()?;
    let note = db.get_note(&id)?;
    windows::open_or_focus_note_window(&app, &db, &note)
}

#[tauri::command]
pub fn close_note_window(
    app: AppHandle,
    sessions: State<'_, SessionManager>,
    id: String,
) -> AppResult<()> {
    let db = sessions.active_db()?;
    windows::close_note_window(&app, &db, &id)
}

#[tauri::command]
pub fn set_note_always_on_top(
    app: AppHandle,
    sessions: State<'_, SessionManager>,
    id: String,
    always_on_top: bool,
) -> AppResult<Note> {
    let db = sessions.active_db()?;
    windows::set_note_always_on_top(&app, &db, &id, always_on_top)
}

#[tauri::command]
pub fn set_note_opacity(
    app: AppHandle,
    sessions: State<'_, SessionManager>,
    id: String,
    opacity: f64,
) -> AppResult<Note> {
    let db = sessions.active_db()?;
    windows::set_note_opacity(&app, &db, &id, opacity)
}

#[tauri::command]
pub fn set_note_collapsed(
    app: AppHandle,
    sessions: State<'_, SessionManager>,
    id: String,
    collapsed: bool,
) -> AppResult<Note> {
    let db = sessions.active_db()?;
    windows::set_note_collapsed(&app, &db, &id, collapsed)
}

#[tauri::command]
pub fn setup_pin(
    app: AppHandle,
    sessions: State<'_, SessionManager>,
    pin: String,
) -> AppResult<PinSetupResult> {
    let db = sessions.active_db()?;
    let res = db.setup_pin(&pin)?;
    if let Ok(settings) = db.get_settings() {
        let _ = app.emit(EVENT_SETTINGS_CHANGED, &settings);
    }
    Ok(res)
}

#[tauri::command]
pub fn verify_pin(sessions: State<'_, SessionManager>, pin: String) -> AppResult<bool> {
    sessions.active_db()?.verify_pin(&pin)
}

#[tauri::command]
pub fn change_pin(
    app: AppHandle,
    sessions: State<'_, SessionManager>,
    current_pin: String,
    new_pin: String,
) -> AppResult<PinSetupResult> {
    let db = sessions.active_db()?;
    let res = db.change_pin(&current_pin, &new_pin)?;
    if let Ok(settings) = db.get_settings() {
        let _ = app.emit(EVENT_SETTINGS_CHANGED, &settings);
    }
    Ok(res)
}

#[tauri::command]
pub fn reset_pin_with_recovery(
    app: AppHandle,
    sessions: State<'_, SessionManager>,
    recovery_code: String,
    new_pin: String,
) -> AppResult<PinSetupResult> {
    let db = sessions.active_db()?;
    let res = db.reset_pin_with_recovery(&recovery_code, &new_pin)?;
    if let Ok(settings) = db.get_settings() {
        let _ = app.emit(EVENT_SETTINGS_CHANGED, &settings);
    }
    Ok(res)
}

#[tauri::command]
pub fn set_note_locked(
    app: AppHandle,
    sessions: State<'_, SessionManager>,
    id: String,
    locked: bool,
) -> AppResult<Note> {
    let note = sessions.active_db()?.set_note_locked(&id, locked)?;
    let _ = app.emit(EVENT_NOTE_UPDATED, &note);
    let _ = app.emit(EVENT_NOTES_CHANGED, &note.id);
    Ok(note)
}

#[tauri::command]
pub fn upsert_reminder(
    app: AppHandle,
    sessions: State<'_, SessionManager>,
    input: UpsertReminderInput,
) -> AppResult<NoteReminder> {
    let db = sessions.active_db()?;
    let reminder = db.upsert_reminder(input)?;
    if let Ok(missed) = db.list_missed_reminders() {
        let _ = app.emit(scheduler::EVENT_MISSED_REMINDERS, &missed);
    }
    Ok(reminder)
}

#[tauri::command]
pub fn get_active_reminder(
    sessions: State<'_, SessionManager>,
    note_id: String,
) -> AppResult<Option<NoteReminder>> {
    sessions.active_db()?.get_active_reminder_for_note(&note_id)
}

#[tauri::command]
pub fn list_missed_reminders(
    sessions: State<'_, SessionManager>,
) -> AppResult<Vec<ReminderWithNote>> {
    sessions.active_db()?.list_missed_reminders()
}

#[tauri::command]
pub fn snooze_reminder(
    app: AppHandle,
    sessions: State<'_, SessionManager>,
    reminder_id: String,
    minutes: i64,
) -> AppResult<NoteReminder> {
    let db = sessions.active_db()?;
    let reminder = db.snooze_reminder(&reminder_id, minutes)?;
    if let Ok(missed) = db.list_missed_reminders() {
        let _ = app.emit(scheduler::EVENT_MISSED_REMINDERS, &missed);
    }
    Ok(reminder)
}

#[tauri::command]
pub fn complete_reminder(
    app: AppHandle,
    sessions: State<'_, SessionManager>,
    reminder_id: String,
) -> AppResult<NoteReminder> {
    let db = sessions.active_db()?;
    let reminder = db.complete_reminder(&reminder_id)?;
    if let Ok(missed) = db.list_missed_reminders() {
        let _ = app.emit(scheduler::EVENT_MISSED_REMINDERS, &missed);
    }
    Ok(reminder)
}

#[tauri::command]
pub fn dismiss_reminder(
    app: AppHandle,
    sessions: State<'_, SessionManager>,
    reminder_id: String,
) -> AppResult<NoteReminder> {
    let db = sessions.active_db()?;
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
pub fn gather_note_windows(app: AppHandle, sessions: State<'_, SessionManager>) -> AppResult<usize> {
    let db = sessions.active_db()?;
    windows::gather_note_windows(&app, &db)
}

#[tauri::command]
pub async fn open_quick_capture(app: AppHandle) -> AppResult<()> {
    windows::open_quick_capture_window(&app)
}

#[tauri::command]
pub fn close_quick_capture(app: AppHandle) -> AppResult<()> {
    windows::close_quick_capture_window(&app)
}

#[tauri::command]
pub fn set_global_shortcut(
    app: AppHandle,
    sessions: State<'_, SessionManager>,
    action: String,
    shortcut: String,
) -> AppResult<AppSettings> {
    let db = sessions.active_db()?;
    let current = db.get_settings()?;
    shortcuts::update_global_shortcut(&app, &current, &action, &shortcut)?;
    let trimmed = shortcut.trim().to_string();
    let patch = match action.as_str() {
        "quickCapture" => UpdateSettingsInput {
            quick_capture_shortcut: Some(trimmed),
            ..Default::default()
        },
        "screenshot" => UpdateSettingsInput {
            screenshot_shortcut: Some(trimmed),
            ..Default::default()
        },
        "clipboard" => UpdateSettingsInput {
            clipboard_shortcut: Some(trimmed),
            ..Default::default()
        },
        "hub" => UpdateSettingsInput {
            hub_shortcut: Some(trimmed),
            ..Default::default()
        },
        "gather" => UpdateSettingsInput {
            gather_shortcut: Some(trimmed),
            ..Default::default()
        },
        _ => return Err(PinfoldError::Validation(format!("Bilinmeyen kısayol: {}", action))),
    };
    let updated = db.update_settings(patch)?;
    let _ = app.emit(EVENT_SETTINGS_CHANGED, &updated);
    Ok(updated)
}

#[tauri::command]
pub fn set_quick_capture_shortcut(
    app: AppHandle,
    sessions: State<'_, SessionManager>,
    shortcut: String,
) -> AppResult<AppSettings> {
    set_global_shortcut(app, sessions, "quickCapture".to_string(), shortcut)
}

#[tauri::command]
pub fn set_screenshot_shortcut(
    app: AppHandle,
    sessions: State<'_, SessionManager>,
    shortcut: String,
) -> AppResult<AppSettings> {
    set_global_shortcut(app, sessions, "screenshot".to_string(), shortcut)
}

#[tauri::command]
pub async fn capture_screenshot_note(
    app: AppHandle,
    sessions: State<'_, SessionManager>,
) -> AppResult<()> {
    let _ = sessions.active_db()?;
    capture::start_screenshot_overlay(&app)
}

#[tauri::command]
pub fn get_pending_screenshot(
    pending: State<'_, PendingCaptureState>,
) -> Option<PendingScreenshotPayload> {
    pending.get_payload()
}

#[tauri::command]
pub async fn commit_screenshot_note(
    app: AppHandle,
    sessions: State<'_, SessionManager>,
    png_bytes: Vec<u8>,
) -> AppResult<Note> {
    let db = sessions.active_db()?;
    capture::commit_png_to_note_and_clipboard(&app, &db, &png_bytes)
}

#[tauri::command]
pub async fn copy_screenshot_to_clipboard(
    app: AppHandle,
    png_bytes: Vec<u8>,
) -> AppResult<()> {
    capture::copy_png_to_clipboard_only(&app, &png_bytes)
}

#[tauri::command]
pub fn cancel_screenshot_overlay(
    app: AppHandle,
    pending: State<'_, PendingCaptureState>,
) -> AppResult<()> {
    pending.clear();
    windows::close_screenshot_overlay_window(&app)
}

#[tauri::command]
pub async fn open_image_viewer(app: AppHandle, src: String) -> AppResult<()> {
    windows::open_image_viewer_window(&app, &src)
}

#[tauri::command]
pub async fn open_clipboard_window(app: AppHandle) -> AppResult<()> {
    windows::open_clipboard_window(&app)
}

#[tauri::command]
pub fn close_clipboard_window(app: AppHandle) -> AppResult<()> {
    windows::close_clipboard_window(&app)
}

#[tauri::command]
pub fn list_clipboard_items(
    sessions: State<'_, SessionManager>,
    filter: ListClipboardFilter,
) -> AppResult<Vec<ClipboardItem>> {
    sessions.active_db()?.list_clipboard_items(filter)
}

#[tauri::command]
pub fn copy_clipboard_item(
    app: AppHandle,
    sessions: State<'_, SessionManager>,
    watcher: State<'_, ClipboardWatcherState>,
    id: String,
    auto_paste: Option<bool>,
) -> AppResult<()> {
    let db = sessions.active_db()?;
    let item = db.get_clipboard_item(&id)?;
    clipboard::copy_item_to_os_clipboard(&db, &item)?;
    let _ = app.emit(EVENT_CLIPBOARD_CHANGED, &id);
    if auto_paste.unwrap_or(false) {
        let prev_hwnd = watcher.take_previous_hwnd();
        let _ = windows::close_clipboard_window(&app);
        clipboard::paste_to_previous_window(prev_hwnd);
    }
    Ok(())
}

#[tauri::command]
pub fn toggle_clipboard_pin(
    app: AppHandle,
    sessions: State<'_, SessionManager>,
    id: String,
) -> AppResult<ClipboardItem> {
    let item = sessions.active_db()?.toggle_clipboard_pin(&id)?;
    let _ = app.emit(EVENT_CLIPBOARD_CHANGED, &id);
    Ok(item)
}

#[tauri::command]
pub fn set_clipboard_label(
    app: AppHandle,
    sessions: State<'_, SessionManager>,
    id: String,
    label: String,
) -> AppResult<ClipboardItem> {
    let item = sessions.active_db()?.set_clipboard_label(&id, &label)?;
    let _ = app.emit(EVENT_CLIPBOARD_CHANGED, &id);
    Ok(item)
}

#[tauri::command]
pub fn delete_clipboard_item(
    app: AppHandle,
    sessions: State<'_, SessionManager>,
    id: String,
) -> AppResult<()> {
    sessions.active_db()?.delete_clipboard_item(&id)?;
    let _ = app.emit(EVENT_CLIPBOARD_CHANGED, &id);
    Ok(())
}

#[tauri::command]
pub fn clear_clipboard_history(
    app: AppHandle,
    sessions: State<'_, SessionManager>,
) -> AppResult<usize> {
    let removed = sessions.active_db()?.clear_unpinned_clipboard()?;
    let _ = app.emit(EVENT_CLIPBOARD_CHANGED, "cleared");
    Ok(removed)
}

#[tauri::command]
pub async fn convert_clipboard_to_note(
    app: AppHandle,
    sessions: State<'_, SessionManager>,
    id: String,
) -> AppResult<Note> {
    let db = sessions.active_db()?;
    let item = db.get_clipboard_item(&id)?;
    clipboard::convert_item_to_note(&app, &db, &item)
}

#[tauri::command]
pub fn get_clipboard_paused(watcher: State<'_, ClipboardWatcherState>) -> bool {
    watcher.is_paused()
}

#[tauri::command]
pub fn set_clipboard_paused(watcher: State<'_, ClipboardWatcherState>, paused: bool) -> bool {
    watcher.set_paused(paused);
    paused
}

#[tauri::command]
pub fn set_launch_on_startup(
    app: AppHandle,
    sessions: State<'_, SessionManager>,
    enabled: bool,
) -> AppResult<AppSettings> {
    let db = sessions.active_db()?;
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
pub fn list_revisions(
    sessions: State<'_, SessionManager>,
    note_id: String,
) -> AppResult<Vec<NoteRevision>> {
    sessions.active_db()?.list_revisions(&note_id)
}

#[tauri::command]
pub fn restore_revision(
    app: AppHandle,
    sessions: State<'_, SessionManager>,
    note_id: String,
    revision_id: String,
) -> AppResult<Note> {
    let note = sessions.active_db()?.restore_revision(&note_id, &revision_id)?;
    let _ = app.emit(EVENT_NOTE_UPDATED, &note);
    let _ = app.emit(EVENT_NOTES_CHANGED, &note.id);
    Ok(note)
}

#[tauri::command]
pub fn list_tags(sessions: State<'_, SessionManager>) -> AppResult<Vec<TagSummary>> {
    sessions.active_db()?.list_tags()
}

#[tauri::command]
pub fn add_tag_to_note(
    app: AppHandle,
    sessions: State<'_, SessionManager>,
    note_id: String,
    tag: String,
) -> AppResult<Note> {
    let note = sessions.active_db()?.add_tag_to_note(&note_id, &tag)?;
    let _ = app.emit(EVENT_NOTE_UPDATED, &note);
    let _ = app.emit(EVENT_NOTES_CHANGED, &note.id);
    Ok(note)
}

#[tauri::command]
pub fn remove_tag_from_note(
    app: AppHandle,
    sessions: State<'_, SessionManager>,
    note_id: String,
    tag: String,
) -> AppResult<Note> {
    let note = sessions.active_db()?.remove_tag_from_note(&note_id, &tag)?;
    let _ = app.emit(EVENT_NOTE_UPDATED, &note);
    let _ = app.emit(EVENT_NOTES_CHANGED, &note.id);
    Ok(note)
}

#[tauri::command]
pub fn save_attachment(
    sessions: State<'_, SessionManager>,
    note_id: String,
    mime_type: String,
    bytes: Vec<u8>,
) -> AppResult<NoteAttachment> {
    sessions
        .active_db()?
        .save_attachment(&note_id, &mime_type, &bytes)
}

#[tauri::command]
pub fn export_backup(sessions: State<'_, SessionManager>, dest_path: String) -> AppResult<()> {
    let db = sessions.active_db()?;
    backup::export_backup_zip(&db, &PathBuf::from(dest_path))
}

#[tauri::command]
pub async fn import_backup(
    app: AppHandle,
    sessions: State<'_, SessionManager>,
    zip_path: String,
) -> AppResult<BackupImportResult> {
    let db = sessions.active_db()?;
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
    sessions: State<'_, SessionManager>,
    note_id: String,
    format: ExportFormat,
    dest_path: String,
) -> AppResult<()> {
    let note = sessions.active_db()?.get_note(&note_id)?;
    backup::export_note_to_file(&note, format, &PathBuf::from(dest_path))
}

#[tauri::command]
pub fn get_settings(sessions: State<'_, SessionManager>) -> AppResult<AppSettings> {
    match sessions.active_db() {
        Ok(db) => db.get_settings(),
        Err(_) => Ok(AppSettings::default()),
    }
}

#[tauri::command]
pub fn update_settings(
    app: AppHandle,
    sessions: State<'_, SessionManager>,
    input: UpdateSettingsInput,
) -> AppResult<AppSettings> {
    let settings = sessions.active_db()?.update_settings(input)?;
    let _ = app.emit(EVENT_SETTINGS_CHANGED, &settings);
    Ok(settings)
}

#[tauri::command]
pub fn prepare_for_update(sessions: State<'_, SessionManager>) -> AppResult<String> {
    let db = sessions.active_db()?;
    updater::create_pre_update_backup(&db)
}

#[tauri::command]
pub fn launch_uninstaller(app: AppHandle) -> AppResult<()> {
    #[cfg(target_os = "windows")]
    {
        let exe_path = std::env::current_exe()?;
        let uninstaller = exe_path
            .parent()
            .map(|dir| dir.join("uninstall.exe"))
            .filter(|p| p.exists())
            .ok_or_else(|| {
                PinfoldError::Window(
                    "Kaldırıcı bulunamadı (yalnızca kurulu sürümde çalışır).".to_string(),
                )
            })?;

        std::process::Command::new(&uninstaller)
            .spawn()
            .map_err(|e| PinfoldError::Window(format!("Kaldırıcı başlatılamadı: {}", e)))?;
        app.exit(0);
        Ok(())
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = app;
        Err(PinfoldError::Window(
            "Otomatik kaldırıcı yalnızca Windows'ta desteklenir.".to_string(),
        ))
    }
}

#[tauri::command]
pub async fn start_screen_recording(
    app: AppHandle,
    sessions: State<'_, SessionManager>,
    pending: State<'_, PendingCaptureState>,
    recorder: State<'_, RecorderState>,
    config: RecordingConfig,
) -> AppResult<()> {
    let _ = sessions.active_db()?;
    pending.clear();
    let _ = windows::close_screenshot_overlay_window(&app);
    recorder.start(&app, config)?;
    windows::open_recording_windows(&app)?;
    Ok(())
}

#[tauri::command]
pub fn get_recording_status(recorder: State<'_, RecorderState>) -> Option<RecordingStatusPayload> {
    recorder.get_status()
}

#[tauri::command]
pub fn pause_screen_recording(
    app: AppHandle,
    recorder: State<'_, RecorderState>,
) -> AppResult<RecordingStatusPayload> {
    recorder.set_paused(&app, true)
}

#[tauri::command]
pub fn resume_screen_recording(
    app: AppHandle,
    recorder: State<'_, RecorderState>,
) -> AppResult<RecordingStatusPayload> {
    recorder.set_paused(&app, false)
}

#[tauri::command]
pub async fn stop_screen_recording(
    app: AppHandle,
    recorder: State<'_, RecorderState>,
) -> AppResult<PendingVideoPayload> {
    windows::close_recording_windows(&app);
    let payload = recorder.stop()?;
    windows::open_video_preview_window(&app)?;
    Ok(payload)
}

#[tauri::command]
pub fn cancel_screen_recording(
    app: AppHandle,
    recorder: State<'_, RecorderState>,
) -> AppResult<()> {
    windows::close_recording_windows(&app);
    windows::close_video_preview_window(&app);
    recorder.cancel()
}

#[tauri::command]
pub fn set_recording_draw_mode(
    app: AppHandle,
    recorder: State<'_, RecorderState>,
    enabled: bool,
) -> AppResult<RecordingStatusPayload> {
    windows::set_recording_overlay_interactive(&app, enabled)?;
    recorder.set_draw_mode(&app, enabled)
}

#[tauri::command]
pub fn set_recording_mic_muted(
    app: AppHandle,
    recorder: State<'_, RecorderState>,
    muted: bool,
) -> AppResult<RecordingStatusPayload> {
    recorder.set_mic_muted(&app, muted)
}

#[tauri::command]
pub fn emit_recording_draw_command(app: AppHandle, command: String) -> AppResult<()> {
    let _ = app.emit(EVENT_RECORDING_DRAW_COMMAND, command);
    Ok(())
}

#[tauri::command]
pub fn get_pending_video(recorder: State<'_, RecorderState>) -> Option<PendingVideoPayload> {
    recorder.get_pending_video()
}

#[tauri::command]
pub fn save_recorded_video(
    recorder: State<'_, RecorderState>,
    dest_path: String,
) -> AppResult<()> {
    let pending = recorder
        .get_pending_video()
        .ok_or_else(|| PinfoldError::NotFound("Kaydedilecek video bulunamadı.".to_string()))?;
    std::fs::copy(&pending.file_path, &dest_path)?;
    Ok(())
}

#[tauri::command]
pub async fn attach_recorded_video_to_note(
    app: AppHandle,
    sessions: State<'_, SessionManager>,
    recorder: State<'_, RecorderState>,
) -> AppResult<Note> {
    let db = sessions.active_db()?;
    let bytes = recorder
        .get_pending_video_bytes()
        .ok_or_else(|| PinfoldError::NotFound("Kaydedilecek video bulunamadı.".to_string()))?;

    let title = format!(
        "Ekran Kaydı — {}",
        chrono::Local::now().format("%d.%m.%Y %H:%M")
    );
    let note = db.create_note(CreateNoteInput {
        title: Some(title),
        content_text: Some("Ekran kaydı (MP4)".to_string()),
        editor_mode: Some(crate::domain::models::EditorMode::Rich),
        open_window: Some(true),
        ..Default::default()
    })?;

    let attachment = db.save_attachment(&note.id, "video/mp4", &bytes)?;
    let src = capture::media_url_for_attachment(&attachment.file_name);
    let doc = serde_json::json!({
        "type": "doc",
        "content": [
            { "type": "video", "attrs": { "src": src } },
            { "type": "paragraph" }
        ]
    });

    let updated = db.update_note(UpdateNoteInput {
        id: note.id.clone(),
        content_json: Some(doc.to_string()),
        content_text: Some("Ekran kaydı (MP4)".to_string()),
        ..Default::default()
    })?;

    recorder.clear_pending_video();
    windows::close_video_preview_window(&app);
    let _ = windows::open_or_focus_note_window(&app, &db, &updated);
    let _ = app.emit(EVENT_NOTES_CHANGED, &updated.id);
    Ok(updated)
}

#[tauri::command]
pub fn close_video_preview(app: AppHandle, recorder: State<'_, RecorderState>) -> AppResult<()> {
    recorder.clear_pending_video();
    windows::close_video_preview_window(&app);
    Ok(())
}

#[tauri::command]
pub async fn extract_text_from_png(png_bytes: Vec<u8>) -> AppResult<String> {
    tauri::async_runtime::spawn_blocking(move || capture::ocr::extract_text_from_png(&png_bytes))
        .await
        .map_err(|e| PinfoldError::Window(format!("OCR görevi başarısız: {}", e)))?
}

#[tauri::command]
pub fn copy_text_and_close_overlay(app: AppHandle, text: String) -> AppResult<()> {
    capture::copy_text_and_close_overlay(&app, &text)
}

#[tauri::command]
pub async fn create_note_from_ocr_text(
    app: AppHandle,
    sessions: State<'_, SessionManager>,
    text: String,
) -> AppResult<Note> {
    let db = sessions.active_db()?;
    capture::create_note_from_ocr_text(&app, &db, &text)
}

#[tauri::command]
pub async fn open_color_picker(
    app: AppHandle,
    sessions: State<'_, SessionManager>,
) -> AppResult<()> {
    let _ = sessions.active_db()?;
    let _ = windows::close_clipboard_window(&app);
    std::thread::sleep(std::time::Duration::from_millis(80));
    capture::start_screenshot_overlay_with_mode(&app, Some("eyedropper"))
}
