mod backup;
mod commands;
mod db;
mod domain;
mod scheduler;
mod security;
mod shortcuts;
mod tray;
mod updater;
mod windows;

use tauri::Manager;
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};

use crate::db::Database;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let started_from_autostart = std::env::args().any(|arg| arg == "--autostart");

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            let _ = windows::focus_hub_window(app);
        }))
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec!["--autostart"]),
        ))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(move |app| {
            let app_data_dir = app
                .path()
                .app_data_dir()
                .expect("uygulama veri klasörü alınamadı");
            let database = Database::open(&app_data_dir)
                .expect("veritabanı başlatılamadı");
            app.manage(database);

            let db_state = app.state::<Database>();
            windows::configure_hub_window(app.handle(), started_from_autostart);
            let _ = tray::setup_tray(app.handle());

            if let Ok(settings) = db_state.get_settings() {
                let _ = shortcuts::register_quick_capture_shortcut(
                    app.handle(),
                    &settings.quick_capture_shortcut,
                );
                if settings.launch_on_startup && !cfg!(debug_assertions) {
                    let autolaunch = app.autolaunch();
                    if matches!(autolaunch.is_enabled(), Ok(false)) {
                        let _ = autolaunch.enable();
                    }
                }
            }

            windows::restore_open_notes(app.handle(), &db_state);
            scheduler::start_reminder_scheduler(app.handle().clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::list_notes,
            commands::get_note,
            commands::create_note,
            commands::update_note,
            commands::archive_note,
            commands::unarchive_note,
            commands::trash_note,
            commands::restore_note,
            commands::delete_note_permanently,
            commands::empty_trash,
            commands::open_note_window,
            commands::close_note_window,
            commands::set_note_always_on_top,
            commands::set_note_opacity,
            commands::set_note_collapsed,
            commands::setup_pin,
            commands::verify_pin,
            commands::change_pin,
            commands::reset_pin_with_recovery,
            commands::set_note_locked,
            commands::upsert_reminder,
            commands::get_active_reminder,
            commands::list_missed_reminders,
            commands::snooze_reminder,
            commands::complete_reminder,
            commands::dismiss_reminder,
            commands::focus_hub,
            commands::gather_note_windows,
            commands::open_quick_capture,
            commands::close_quick_capture,
            commands::set_quick_capture_shortcut,
            commands::set_launch_on_startup,
            commands::list_revisions,
            commands::restore_revision,
            commands::list_tags,
            commands::add_tag_to_note,
            commands::remove_tag_from_note,
            commands::save_attachment,
            commands::export_backup,
            commands::import_backup,
            commands::export_note,
            commands::get_settings,
            commands::update_settings,
            commands::prepare_for_update,
        ])
        .run(tauri::generate_context!())
        .expect("Pinfold başlatılırken hata oluştu");
}
