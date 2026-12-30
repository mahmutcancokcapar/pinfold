mod accounts;
mod backup;
mod capture;
mod clipboard;
mod commands;
mod db;
mod domain;
mod recorder;
mod scheduler;
mod security;
mod session;
mod shortcuts;
mod tray;
mod updater;
mod windows;

use tauri::http::Response;
use tauri::Manager;
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};

use crate::capture::{PendingCaptureState, PENDING_SCREENSHOT_KEY};
use crate::clipboard::ClipboardWatcherState;
use crate::recorder::{RecorderState, PENDING_VIDEO_KEY};
use crate::session::SessionManager;

fn parse_byte_range(header: &str, total: usize) -> Option<(usize, usize)> {
    if total == 0 {
        return None;
    }
    let spec = header.strip_prefix("bytes=")?.split(',').next()?.trim();
    let (start_str, end_str) = spec.split_once('-')?;
    if start_str.is_empty() {
        let suffix = end_str.parse::<usize>().ok()?;
        let start = total.saturating_sub(suffix);
        return Some((start, total - 1));
    }
    let start = start_str.parse::<usize>().ok()?;
    if start >= total {
        return None;
    }
    let end = if end_str.is_empty() {
        total - 1
    } else {
        end_str.parse::<usize>().ok()?.min(total - 1)
    };
    if start > end {
        return None;
    }
    Some((start, end))
}

fn build_media_response(
    bytes: Vec<u8>,
    mime: &str,
    cache_control: &str,
    range_header: Option<&str>,
) -> Response<Vec<u8>> {
    let total = bytes.len();
    if let Some(range) = range_header {
        if let Some((start, end)) = parse_byte_range(range, total) {
            let slice = bytes[start..=end].to_vec();
            return Response::builder()
                .status(206)
                .header("Content-Type", mime)
                .header("Accept-Ranges", "bytes")
                .header("Content-Range", format!("bytes {}-{}/{}", start, end, total))
                .header("Content-Length", slice.len().to_string())
                .header("Cache-Control", cache_control)
                .header("Access-Control-Allow-Origin", "*")
                .body(slice)
                .unwrap_or_else(|_| Response::builder().status(500).body(Vec::new()).unwrap());
        }
    }

    Response::builder()
        .status(200)
        .header("Content-Type", mime)
        .header("Accept-Ranges", "bytes")
        .header("Content-Length", total.to_string())
        .header("Cache-Control", cache_control)
        .header("Access-Control-Allow-Origin", "*")
        .body(bytes)
        .unwrap_or_else(|_| Response::builder().status(500).body(Vec::new()).unwrap())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let started_from_autostart = std::env::args().any(|arg| arg == "--autostart");

    tauri::Builder::default()
        .register_uri_scheme_protocol("pinfold-media", |ctx, request| {
            let file_name = request.uri().path().trim_start_matches('/');
            let range_header = request
                .headers()
                .get("range")
                .and_then(|v| v.to_str().ok())
                .map(str::to_string);

            if file_name == PENDING_SCREENSHOT_KEY {
                let pending = ctx.app_handle().state::<PendingCaptureState>();
                return match pending.get_png_bytes() {
                    Some(bytes) => build_media_response(
                        bytes,
                        "image/png",
                        "no-store",
                        range_header.as_deref(),
                    ),
                    None => Response::builder()
                        .status(404)
                        .header("Access-Control-Allow-Origin", "*")
                        .body(Vec::new())
                        .unwrap_or_else(|_| Response::new(Vec::new())),
                };
            }

            if file_name == PENDING_VIDEO_KEY {
                let rec = ctx.app_handle().state::<RecorderState>();
                return match rec.get_pending_video_bytes() {
                    Some(bytes) => build_media_response(
                        bytes,
                        "video/mp4",
                        "no-store",
                        range_header.as_deref(),
                    ),
                    None => Response::builder()
                        .status(404)
                        .header("Access-Control-Allow-Origin", "*")
                        .body(Vec::new())
                        .unwrap_or_else(|_| Response::new(Vec::new())),
                };
            }

            let sessions = ctx.app_handle().state::<SessionManager>();
            let result = sessions
                .active_db()
                .and_then(|db| db.read_attachment_bytes(file_name));

            match result {
                Ok((bytes, mime)) => build_media_response(
                    bytes,
                    &mime,
                    "private, max-age=3600",
                    range_header.as_deref(),
                ),
                Err(_) => Response::builder()
                    .status(404)
                    .body(Vec::new())
                    .unwrap_or_else(|_| Response::new(Vec::new())),
            }
        })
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
            let sessions = SessionManager::open(&app_data_dir)
                .expect("oturum yöneticisi başlatılamadı");
            app.manage(sessions);
            app.manage(PendingCaptureState::default());
            app.manage(ClipboardWatcherState::default());
            app.manage(RecorderState::default());

            let session_state = app.state::<SessionManager>();
            let has_session = session_state.current_account().is_some();
            windows::configure_hub_window(app.handle(), started_from_autostart && has_session);
            let _ = tray::setup_tray(app.handle());

            if let Ok(db) = session_state.active_db() {
                if let Ok(settings) = db.get_settings() {
                    let _ = shortcuts::register_all_shortcuts(app.handle(), &settings);
                    if settings.launch_on_startup && !cfg!(debug_assertions) {
                        let autolaunch = app.autolaunch();
                        if matches!(autolaunch.is_enabled(), Ok(false)) {
                            let _ = autolaunch.enable();
                        }
                    }
                }
                windows::restore_open_notes(app.handle(), &db);
            }

            scheduler::start_reminder_scheduler(app.handle().clone());
            clipboard::start_clipboard_watcher(app.handle().clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_current_account,
            commands::register_account,
            commands::login_account,
            commands::logout_account,
            commands::change_account_password,
            commands::reset_account_password,
            commands::delete_current_account,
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
            commands::set_global_shortcut,
            commands::set_quick_capture_shortcut,
            commands::set_screenshot_shortcut,
            commands::capture_screenshot_note,
            commands::get_pending_screenshot,
            commands::commit_screenshot_note,
            commands::copy_screenshot_to_clipboard,
            commands::cancel_screenshot_overlay,
            commands::open_image_viewer,
            commands::open_clipboard_window,
            commands::close_clipboard_window,
            commands::list_clipboard_items,
            commands::copy_clipboard_item,
            commands::toggle_clipboard_pin,
            commands::set_clipboard_label,
            commands::delete_clipboard_item,
            commands::clear_clipboard_history,
            commands::convert_clipboard_to_note,
            commands::get_clipboard_paused,
            commands::set_clipboard_paused,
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
            commands::launch_uninstaller,
            commands::start_screen_recording,
            commands::get_recording_status,
            commands::pause_screen_recording,
            commands::resume_screen_recording,
            commands::stop_screen_recording,
            commands::cancel_screen_recording,
            commands::set_recording_draw_mode,
            commands::set_recording_mic_muted,
            commands::emit_recording_draw_command,
            commands::get_pending_video,
            commands::save_recorded_video,
            commands::attach_recorded_video_to_note,
            commands::close_video_preview,
            commands::extract_text_from_png,
            commands::copy_text_and_close_overlay,
            commands::create_note_from_ocr_text,
            commands::open_color_picker,
        ])
        .run(tauri::generate_context!())
        .expect("Pinfold başlatılırken hata oluştu");
}

#[cfg(test)]
mod tests {
    use super::parse_byte_range;

    #[test]
    fn parses_http_byte_ranges() {
        assert_eq!(parse_byte_range("bytes=0-99", 1000), Some((0, 99)));
        assert_eq!(parse_byte_range("bytes=500-", 1000), Some((500, 999)));
        assert_eq!(parse_byte_range("bytes=-100", 1000), Some((900, 999)));
        assert_eq!(parse_byte_range("bytes=2000-", 1000), None);
    }
}
