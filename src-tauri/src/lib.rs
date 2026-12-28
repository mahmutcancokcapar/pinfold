mod commands;
mod db;
mod domain;
mod updater;
mod windows;

use tauri::Manager;

use crate::db::Database;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            let _ = windows::focus_hub_window(app);
        }))
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            let app_data_dir = app
                .path()
                .app_data_dir()
                .expect("uygulama veri klasörü alınamadı");
            let database = Database::open(&app_data_dir)
                .expect("veritabanı başlatılamadı");
            app.manage(database);

            let db_state = app.state::<Database>();
            windows::restore_open_notes(app.handle(), &db_state);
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
            commands::focus_hub,
            commands::gather_note_windows,
            commands::get_settings,
            commands::update_settings,
            commands::prepare_for_update,
        ])
        .run(tauri::generate_context!())
        .expect("Pinfold başlatılırken hata oluştu");
}
