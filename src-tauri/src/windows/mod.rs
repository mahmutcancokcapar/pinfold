use std::sync::{Arc, Mutex};
use std::time::Duration;

use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent};

use crate::db::Database;
use crate::domain::error::{AppResult, PinfoldError};
use crate::domain::models::{Note, UpdateWindowStateInput};
use crate::session::SessionManager;

pub const HUB_WINDOW_LABEL: &str = "hub";
pub const QUICK_CAPTURE_LABEL: &str = "quick-capture";
pub const SCREENSHOT_OVERLAY_LABEL: &str = "screenshot-overlay";
pub const IMAGE_VIEWER_LABEL: &str = "image-viewer";
pub const CLIPBOARD_WINDOW_LABEL: &str = "clipboard";
pub const RECORDING_OVERLAY_LABEL: &str = "recording-overlay";
pub const RECORDING_CONTROLS_LABEL: &str = "recording-controls";
pub const VIDEO_PREVIEW_LABEL: &str = "video-preview";
pub const EVENT_NOTES_CHANGED: &str = "pinfold:notes-changed";
const COLLAPSED_HEIGHT: f64 = 40.0;

#[cfg(target_os = "windows")]
fn apply_os_opacity(window: &tauri::WebviewWindow, opacity: f64) {
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        GetWindowLongW, SetLayeredWindowAttributes, SetWindowLongW, GWL_EXSTYLE, LWA_ALPHA,
        WS_EX_LAYERED,
    };

    if let Ok(hwnd) = window.hwnd() {
        let raw = hwnd.0;
        let alpha = (opacity.clamp(0.45, 1.0) * 255.0).round() as u8;
        unsafe {
            let style = GetWindowLongW(raw, GWL_EXSTYLE);
            if (style & WS_EX_LAYERED as i32) == 0 {
                SetWindowLongW(raw, GWL_EXSTYLE, style | WS_EX_LAYERED as i32);
            }
            SetLayeredWindowAttributes(raw, 0, alpha, LWA_ALPHA);
        }
    }
}

#[cfg(target_os = "macos")]
fn apply_os_opacity(window: &tauri::WebviewWindow, opacity: f64) {
    if let Ok(ns_win) = window.ns_window() {
        let alpha = opacity.clamp(0.45, 1.0);
        if !ns_win.is_null() {
            unsafe {
                let obj = &*(ns_win as *const objc2::runtime::AnyObject);
                let _: () = objc2::msg_send![obj, setAlphaValue: alpha];
            }
        }
    }
}

#[cfg(not(any(target_os = "windows", target_os = "macos")))]
fn apply_os_opacity(_window: &tauri::WebviewWindow, _opacity: f64) {}

#[cfg(target_os = "windows")]
pub fn exclude_window_from_capture(window: &tauri::WebviewWindow) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{SetWindowDisplayAffinity, WDA_EXCLUDEFROMCAPTURE};

    if let Ok(hwnd) = window.hwnd() {
        unsafe {
            let _ = SetWindowDisplayAffinity(HWND(hwnd.0), WDA_EXCLUDEFROMCAPTURE);
        }
    }
}

#[cfg(target_os = "macos")]
pub fn exclude_window_from_capture(window: &tauri::WebviewWindow) {
    if let Ok(ns_win) = window.ns_window() {
        if !ns_win.is_null() {
            unsafe {
                let obj = &*(ns_win as *const objc2::runtime::AnyObject);
                let sharing_none: usize = 0;
                let _: () = objc2::msg_send![obj, setSharingType: sharing_none];
            }
        }
    }
}

#[cfg(not(any(target_os = "windows", target_os = "macos")))]
pub fn exclude_window_from_capture(_window: &tauri::WebviewWindow) {}

pub fn note_window_label(note_id: &str) -> String {
    format!("note-{}", note_id)
}

#[derive(Debug, Clone, Copy)]
struct Rect {
    x: i32,
    y: i32,
    width: i32,
    height: i32,
}

fn intersects_visible_area(window: Rect, monitor: Rect) -> bool {
    let overlap_x = (window.x + window.width).min(monitor.x + monitor.width) - window.x.max(monitor.x);
    let overlap_y = (window.y + window.height).min(monitor.y + monitor.height) - window.y.max(monitor.y);
    overlap_x >= 80 && overlap_y >= 48
}

fn clamp_position_to_monitors(
    saved_x: Option<i32>,
    saved_y: Option<i32>,
    width: i32,
    height: i32,
    monitors: &[Rect],
    cascade_index: usize,
) -> (i32, i32) {
    if let (Some(x), Some(y)) = (saved_x, saved_y) {
        let candidate = Rect {
            x,
            y,
            width,
            height,
        };
        if monitors.is_empty() || monitors.iter().any(|m| intersects_visible_area(candidate, *m)) {
            return (x, y);
        }
    }

    let primary = monitors.first().copied().unwrap_or(Rect {
        x: 0,
        y: 0,
        width: 1440,
        height: 900,
    });

    let step = ((cascade_index % 8) as i32) * 32;
    let base_x = primary.x + 96 + step;
    let base_y = primary.y + 84 + step;
    let max_x = (primary.x + primary.width - width).max(primary.x);
    let max_y = (primary.y + primary.height - height).max(primary.y);

    (base_x.clamp(primary.x, max_x), base_y.clamp(primary.y, max_y))
}

fn collect_monitor_rects(app: &AppHandle) -> Vec<Rect> {
    let Ok(monitors) = app.available_monitors() else {
        return Vec::new();
    };

    monitors
        .into_iter()
        .map(|m| {
            let scale = m.scale_factor();
            let pos = m.position();
            let size = m.size();
            Rect {
                x: (pos.x as f64 / scale).round() as i32,
                y: (pos.y as f64 / scale).round() as i32,
                width: (size.width as f64 / scale).round() as i32,
                height: (size.height as f64 / scale).round() as i32,
            }
        })
        .collect()
}

#[derive(Debug, Default)]
struct PendingGeometry {
    x: Option<i32>,
    y: Option<i32>,
    width: Option<i32>,
    height: Option<i32>,
    revision: u64,
}

fn flush_pending_geometry(
    app: &AppHandle,
    note_id: &str,
    pending: &Arc<Mutex<PendingGeometry>>,
    expected_revision: Option<u64>,
) {
    let snapshot = {
        let Ok(mut guard) = pending.lock() else {
            return;
        };
        if let Some(rev) = expected_revision {
            if guard.revision != rev {
                return;
            }
        }
        if guard.x.is_none() && guard.width.is_none() {
            return;
        }
        let data = (guard.x, guard.y, guard.width, guard.height);
        guard.x = None;
        guard.y = None;
        guard.width = None;
        guard.height = None;
        data
    };

    if let Ok(db) = app.state::<SessionManager>().active_db() {
        let _ = db.update_window_state(UpdateWindowStateInput {
            note_id: note_id.to_string(),
            x: snapshot.0,
            y: snapshot.1,
            width: snapshot.2,
            height: snapshot.3,
            ..Default::default()
        });
    }
}

fn schedule_geometry_flush(
    app: &AppHandle,
    note_id: &str,
    pending: &Arc<Mutex<PendingGeometry>>,
    revision: u64,
) {
    let app_clone = app.clone();
    let id_clone = note_id.to_string();
    let pending_clone = Arc::clone(pending);

    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(250));
        flush_pending_geometry(&app_clone, &id_clone, &pending_clone, Some(revision));
    });
}

pub fn open_or_focus_note_window(app: &AppHandle, db: &Database, note: &Note) -> AppResult<()> {
    let label = note_window_label(&note.id);

    if let Some(existing) = app.get_webview_window(&label) {
        let _ = existing.unminimize();
        let _ = existing.show();
        let _ = existing.set_focus();
        let _ = db.update_window_state(UpdateWindowStateInput {
            note_id: note.id.clone(),
            is_open: Some(true),
            ..Default::default()
        });
        let _ = app.emit(EVENT_NOTES_CHANGED, &note.id);
        return Ok(());
    }

    let open_count = app
        .webview_windows()
        .keys()
        .filter(|k| k.starts_with("note-"))
        .count();

    let monitors = collect_monitor_rects(app);
    let (safe_x, safe_y) = clamp_position_to_monitors(
        note.window.x,
        note.window.y,
        note.window.width,
        note.window.height,
        &monitors,
        open_count,
    );

    let title = if note.title.trim().is_empty() {
        "Pinfold Not"
    } else {
        note.title.trim()
    };

    let initial_height = if note.window.is_collapsed {
        COLLAPSED_HEIGHT
    } else {
        note.window.height as f64
    };
    let min_height = if note.window.is_collapsed {
        COLLAPSED_HEIGHT
    } else {
        200.0
    };

    let url = WebviewUrl::App(format!("note.html?id={}", note.id).into());
    let window = WebviewWindowBuilder::new(app, &label, url)
        .title(title)
        .inner_size(note.window.width as f64, initial_height)
        .min_inner_size(260.0, min_height)
        .position(safe_x as f64, safe_y as f64)
        .decorations(false)
        .shadow(true)
        .resizable(!note.window.is_collapsed)
        .always_on_top(note.window.always_on_top)
        .visible(false)
        .build()
        .map_err(|e| PinfoldError::Window(e.to_string()))?;

    apply_os_opacity(&window, note.window.opacity);

    let _ = db.update_window_state(UpdateWindowStateInput {
        note_id: note.id.clone(),
        is_open: Some(true),
        x: Some(safe_x),
        y: Some(safe_y),
        ..Default::default()
    });

    let app_handle = app.clone();
    let note_id = note.id.clone();
    let window_ref = window.clone();
    let pending_geometry = Arc::new(Mutex::new(PendingGeometry::default()));

    window.on_window_event(move |event| match event {
        WindowEvent::Moved(pos) => {
            if let Ok(scale) = window_ref.scale_factor() {
                let x = (pos.x as f64 / scale).round() as i32;
                let y = (pos.y as f64 / scale).round() as i32;
                if let Ok(mut guard) = pending_geometry.lock() {
                    guard.x = Some(x);
                    guard.y = Some(y);
                    guard.revision += 1;
                    let rev = guard.revision;
                    drop(guard);
                    schedule_geometry_flush(&app_handle, &note_id, &pending_geometry, rev);
                }
            }
        }
        WindowEvent::Resized(size) => {
            if size.width > 0 && size.height > 0 {
                if let Ok(scale) = window_ref.scale_factor() {
                    let width = (size.width as f64 / scale).round() as i32;
                    let height = (size.height as f64 / scale).round() as i32;
                    if let Ok(mut guard) = pending_geometry.lock() {
                        guard.width = Some(width);
                        guard.height = Some(height);
                        guard.revision += 1;
                        let rev = guard.revision;
                        drop(guard);
                        schedule_geometry_flush(&app_handle, &note_id, &pending_geometry, rev);
                    }
                }
            }
        }
        WindowEvent::CloseRequested { .. } => {
            flush_pending_geometry(&app_handle, &note_id, &pending_geometry, None);
            if let Ok(db) = app_handle.state::<SessionManager>().active_db() {
                let _ = db.update_window_state(UpdateWindowStateInput {
                    note_id: note_id.clone(),
                    is_open: Some(false),
                    ..Default::default()
                });
            }
            let _ = app_handle.emit(EVENT_NOTES_CHANGED, &note_id);
        }
        _ => {}
    });

    let _ = app.emit(EVENT_NOTES_CHANGED, &note.id);
    Ok(())
}

pub fn close_note_window(app: &AppHandle, db: &Database, note_id: &str) -> AppResult<()> {
    let label = note_window_label(note_id);
    if let Some(window) = app.get_webview_window(&label) {
        let _ = window.close();
    }
    let _ = db.update_window_state(UpdateWindowStateInput {
        note_id: note_id.to_string(),
        is_open: Some(false),
        ..Default::default()
    });
    let _ = app.emit(EVENT_NOTES_CHANGED, note_id);
    Ok(())
}

pub fn set_note_always_on_top(
    app: &AppHandle,
    db: &Database,
    note_id: &str,
    always_on_top: bool,
) -> AppResult<Note> {
    let label = note_window_label(note_id);
    if let Some(window) = app.get_webview_window(&label) {
        window
            .set_always_on_top(always_on_top)
            .map_err(|e| PinfoldError::Window(e.to_string()))?;
    }
    let updated = db.update_window_state(UpdateWindowStateInput {
        note_id: note_id.to_string(),
        always_on_top: Some(always_on_top),
        ..Default::default()
    })?;
    let _ = app.emit(EVENT_NOTES_CHANGED, note_id);
    Ok(updated)
}

pub fn set_note_opacity(
    app: &AppHandle,
    db: &Database,
    note_id: &str,
    opacity: f64,
) -> AppResult<Note> {
    let clamped = opacity.clamp(0.45, 1.0);
    let label = note_window_label(note_id);
    if let Some(window) = app.get_webview_window(&label) {
        apply_os_opacity(&window, clamped);
    }
    let updated = db.update_window_state(UpdateWindowStateInput {
        note_id: note_id.to_string(),
        opacity: Some(clamped),
        ..Default::default()
    })?;
    let _ = app.emit(EVENT_NOTES_CHANGED, note_id);
    Ok(updated)
}

pub fn set_note_collapsed(
    app: &AppHandle,
    db: &Database,
    note_id: &str,
    collapsed: bool,
) -> AppResult<Note> {
    let current = db.get_note(note_id)?;
    let label = note_window_label(note_id);

    let (next_height, next_expanded) = if collapsed {
        let saved_expanded = if current.window.is_collapsed {
            current.window.expanded_height.unwrap_or(380)
        } else {
            current.window.height.max(200)
        };
        (COLLAPSED_HEIGHT as i32, Some(saved_expanded))
    } else {
        let restore_h = current.window.expanded_height.unwrap_or(380).max(200);
        (restore_h, Some(restore_h))
    };

    if let Some(window) = app.get_webview_window(&label) {
        let min_h = if collapsed { COLLAPSED_HEIGHT } else { 200.0 };
        let _ = window.set_resizable(!collapsed);
        let _ = window.set_min_size(Some(tauri::LogicalSize::new(260.0, min_h)));
        let _ = window.set_size(tauri::LogicalSize::new(
            current.window.width as f64,
            next_height as f64,
        ));
    }

    let updated = db.update_window_state(UpdateWindowStateInput {
        note_id: note_id.to_string(),
        height: Some(next_height),
        is_collapsed: Some(collapsed),
        expanded_height: next_expanded,
        ..Default::default()
    })?;
    let _ = app.emit(EVENT_NOTES_CHANGED, note_id);
    Ok(updated)
}

pub fn focus_hub_window(app: &AppHandle) -> AppResult<()> {
    if let Some(hub) = app.get_webview_window(HUB_WINDOW_LABEL) {
        let _ = hub.unminimize();
        let _ = hub.show();
        let _ = hub.set_focus();
    }
    Ok(())
}

pub fn toggle_hub_window(app: &AppHandle) -> AppResult<()> {
    if let Some(hub) = app.get_webview_window(HUB_WINDOW_LABEL) {
        if hub.is_visible().unwrap_or(false) && hub.is_focused().unwrap_or(false) {
            let _ = hub.hide();
            return Ok(());
        }
    }
    focus_hub_window(app)
}

pub fn open_quick_capture_window(app: &AppHandle) -> AppResult<()> {
    if let Some(existing) = app.get_webview_window(QUICK_CAPTURE_LABEL) {
        let _ = existing.unminimize();
        let _ = existing.show();
        let _ = existing.set_focus();
        return Ok(());
    }

    let monitors = collect_monitor_rects(app);
    let primary = monitors.first().copied().unwrap_or(Rect {
        x: 0,
        y: 0,
        width: 1440,
        height: 900,
    });
    let width = 460;
    let height = 230;
    let x = primary.x + (primary.width - width) / 2;
    let y = primary.y + 120;

    let _window = WebviewWindowBuilder::new(
        app,
        QUICK_CAPTURE_LABEL,
        WebviewUrl::App("quick-capture.html".into()),
    )
    .title("Pinfold Hızlı Not")
    .inner_size(width as f64, height as f64)
    .min_inner_size(360.0, 180.0)
    .position(x as f64, y as f64)
    .decorations(false)
    .shadow(true)
    .resizable(false)
    .always_on_top(true)
    .skip_taskbar(true)
    .visible(false)
    .build()
    .map_err(|e| PinfoldError::Window(e.to_string()))?;

    Ok(())
}

pub fn close_quick_capture_window(app: &AppHandle) -> AppResult<()> {
    if let Some(window) = app.get_webview_window(QUICK_CAPTURE_LABEL) {
        let _ = window.close();
    }
    Ok(())
}

pub fn open_screenshot_overlay_window_with_mode(
    app: &AppHandle,
    mode: Option<&str>,
) -> AppResult<()> {
    if let Some(existing) = app.get_webview_window(SCREENSHOT_OVERLAY_LABEL) {
        let _ = existing.close();
    }

    let monitors = collect_monitor_rects(app);
    let primary = monitors.first().copied().unwrap_or(Rect {
        x: 0,
        y: 0,
        width: 1920,
        height: 1080,
    });

    let url_str = match mode {
        Some(m) if !m.is_empty() => format!("screenshot-overlay.html?mode={}", m),
        _ => "screenshot-overlay.html".to_string(),
    };

    let window = WebviewWindowBuilder::new(
        app,
        SCREENSHOT_OVERLAY_LABEL,
        WebviewUrl::App(url_str.into()),
    )
    .title("Pinfold Ekran Yakalama")
    .position(primary.x as f64, primary.y as f64)
    .inner_size(primary.width as f64, primary.height as f64)
    .decorations(false)
    .resizable(false)
    .always_on_top(true)
    .skip_taskbar(true)
    .shadow(false)
    .visible(true)
    .build()
    .map_err(|e| PinfoldError::Window(e.to_string()))?;

    let _ = window.set_focus();
    Ok(())
}

pub fn close_screenshot_overlay_window(app: &AppHandle) -> AppResult<()> {
    if let Some(window) = app.get_webview_window(SCREENSHOT_OVERLAY_LABEL) {
        let _ = window.close();
    }
    Ok(())
}

pub fn open_image_viewer_window(app: &AppHandle, src: &str) -> AppResult<()> {
    if let Some(existing) = app.get_webview_window(IMAGE_VIEWER_LABEL) {
        let _ = existing.close();
    }

    let monitors = collect_monitor_rects(app);
    let primary = monitors.first().copied().unwrap_or(Rect {
        x: 0,
        y: 0,
        width: 1920,
        height: 1080,
    });

    let encoded: String = src
        .bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                (b as char).to_string()
            }
            _ => format!("%{:02X}", b),
        })
        .collect();

    let url = WebviewUrl::App(format!("image-viewer.html?src={}", encoded).into());
    let window = WebviewWindowBuilder::new(app, IMAGE_VIEWER_LABEL, url)
        .title("Pinfold Görsel Önizleme")
        .position(primary.x as f64, primary.y as f64)
        .inner_size(primary.width as f64, primary.height as f64)
        .decorations(false)
        .resizable(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .shadow(false)
        .build()
        .map_err(|e| PinfoldError::Window(e.to_string()))?;

    let _ = window.set_focus();
    Ok(())
}

pub fn open_clipboard_window(app: &AppHandle) -> AppResult<()> {
    if let Some(existing) = app.get_webview_window(CLIPBOARD_WINDOW_LABEL) {
        if !existing.is_focused().unwrap_or(false) {
            app.state::<crate::clipboard::ClipboardWatcherState>()
                .capture_foreground_window();
        }
        let _ = existing.unminimize();
        let _ = existing.show();
        let _ = existing.set_focus();
        return Ok(());
    }

    app.state::<crate::clipboard::ClipboardWatcherState>()
        .capture_foreground_window();

    let monitors = collect_monitor_rects(app);
    let primary = monitors.first().copied().unwrap_or(Rect {
        x: 0,
        y: 0,
        width: 1440,
        height: 900,
    });
    let width = 520;
    let height = 560;
    let x = primary.x + (primary.width - width) / 2;
    let y = primary.y + 90;

    let _window = WebviewWindowBuilder::new(
        app,
        CLIPBOARD_WINDOW_LABEL,
        WebviewUrl::App("clipboard.html".into()),
    )
    .title("Pinfold Pano")
    .inner_size(width as f64, height as f64)
    .min_inner_size(400.0, 380.0)
    .position(x as f64, y as f64)
    .decorations(false)
    .shadow(true)
    .resizable(true)
    .always_on_top(true)
    .skip_taskbar(true)
    .visible(false)
    .build()
    .map_err(|e| PinfoldError::Window(e.to_string()))?;

    Ok(())
}

pub fn close_clipboard_window(app: &AppHandle) -> AppResult<()> {
    if let Some(window) = app.get_webview_window(CLIPBOARD_WINDOW_LABEL) {
        let _ = window.close();
    }
    Ok(())
}

pub fn toggle_clipboard_window(app: &AppHandle) -> AppResult<()> {
    if let Some(existing) = app.get_webview_window(CLIPBOARD_WINDOW_LABEL) {
        if existing.is_visible().unwrap_or(false) && existing.is_focused().unwrap_or(false) {
            let _ = existing.close();
            return Ok(());
        }
    }
    open_clipboard_window(app)
}

pub fn toggle_quick_capture_window(app: &AppHandle) -> AppResult<()> {
    if let Some(existing) = app.get_webview_window(QUICK_CAPTURE_LABEL) {
        if existing.is_visible().unwrap_or(false) && existing.is_focused().unwrap_or(false) {
            let _ = existing.close();
            return Ok(());
        }
    }
    open_quick_capture_window(app)
}

pub fn close_all_note_windows(app: &AppHandle) {
    for (label, window) in app.webview_windows() {
        if label.starts_with("note-") {
            let _ = window.close();
        }
    }
}

pub fn configure_hub_window(app: &AppHandle, start_hidden: bool) {
    let Some(hub) = app.get_webview_window(HUB_WINDOW_LABEL) else {
        return;
    };

    if start_hidden {
        let _ = hub.hide();
    }

    let app_handle = app.clone();
    let hub_ref = hub.clone();
    hub.on_window_event(move |event| {
        if let WindowEvent::CloseRequested { api, .. } = event {
            let minimize_to_tray = app_handle
                .state::<SessionManager>()
                .active_db()
                .ok()
                .and_then(|db| db.get_settings().ok())
                .map(|s| s.minimize_to_tray)
                .unwrap_or(false);
            if minimize_to_tray {
                api.prevent_close();
                let _ = hub_ref.hide();
            }
        }
    });
}

pub fn gather_note_windows(app: &AppHandle, db: &Database) -> AppResult<usize> {
    let monitors = collect_monitor_rects(app);
    let mut gathered = 0usize;

    for (label, window) in app.webview_windows() {
        let Some(note_id) = label.strip_prefix("note-") else {
            continue;
        };
        let Ok(note) = db.get_note(note_id) else {
            continue;
        };
        let (x, y) = clamp_position_to_monitors(
            None,
            None,
            note.window.width,
            note.window.height,
            &monitors,
            gathered,
        );
        let _ = window.set_position(tauri::LogicalPosition::new(x as f64, y as f64));
        let _ = window.unminimize();
        let _ = window.show();
        let _ = db.update_window_state(UpdateWindowStateInput {
            note_id: note_id.to_string(),
            x: Some(x),
            y: Some(y),
            ..Default::default()
        });
        gathered += 1;
    }

    Ok(gathered)
}

pub fn restore_open_notes(app: &AppHandle, db: &Database) {
    let Ok(settings) = db.get_settings() else {
        return;
    };
    if !settings.restore_open_notes {
        return;
    }
    if let Ok(open_notes) = db.list_open_window_notes() {
        for note in open_notes {
            let _ = open_or_focus_note_window(app, db, &note);
        }
    }
}

pub fn open_recording_windows(app: &AppHandle) -> AppResult<()> {
    close_recording_windows(app);

    let monitors = collect_monitor_rects(app);
    let primary = monitors.first().copied().unwrap_or(Rect {
        x: 0,
        y: 0,
        width: 1920,
        height: 1080,
    });

    let overlay = WebviewWindowBuilder::new(
        app,
        RECORDING_OVERLAY_LABEL,
        WebviewUrl::App("recording-overlay.html".into()),
    )
    .title("Pinfold Kayıt Katmanı")
    .position(primary.x as f64, primary.y as f64)
    .inner_size(primary.width as f64, primary.height as f64)
    .decorations(false)
    .transparent(true)
    .resizable(false)
    .always_on_top(true)
    .skip_taskbar(true)
    .shadow(false)
    .build()
    .map_err(|e| PinfoldError::Window(e.to_string()))?;

    let _ = overlay.set_ignore_cursor_events(true);

    let app_for_overlay = app.clone();
    overlay.on_window_event(move |event| {
        if matches!(event, WindowEvent::Focused(true)) {
            bring_recording_controls_to_front(&app_for_overlay);
        }
    });

    let bar_w = 720;
    let bar_h = 56;
    let bar_x = primary.x + (primary.width - bar_w) / 2;
    let bar_y = primary.y + primary.height - bar_h - 48;

    let controls = WebviewWindowBuilder::new(
        app,
        RECORDING_CONTROLS_LABEL,
        WebviewUrl::App("recording-controls.html".into()),
    )
    .title("Pinfold Kayıt Kontrolleri")
    .position(bar_x as f64, bar_y as f64)
    .inner_size(bar_w as f64, bar_h as f64)
    .decorations(false)
    .transparent(true)
    .resizable(false)
    .always_on_top(true)
    .skip_taskbar(true)
    .shadow(false)
    .build()
    .map_err(|e| PinfoldError::Window(e.to_string()))?;

    exclude_window_from_capture(&controls);
    Ok(())
}

fn bring_recording_controls_to_front(app: &AppHandle) {
    if let Some(controls) = app.get_webview_window(RECORDING_CONTROLS_LABEL) {
        let _ = controls.set_always_on_top(true);
        #[cfg(target_os = "windows")]
        {
            use windows::Win32::Foundation::HWND;
            use windows::Win32::UI::WindowsAndMessaging::{
                SetWindowPos, HWND_TOPMOST, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE,
            };
            if let Ok(hwnd) = controls.hwnd() {
                unsafe {
                    let _ = SetWindowPos(
                        HWND(hwnd.0),
                        Some(HWND_TOPMOST),
                        0,
                        0,
                        0,
                        0,
                        SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
                    );
                }
            }
        }
    }
}

pub fn set_recording_overlay_interactive(app: &AppHandle, interactive: bool) -> AppResult<()> {
    if let Some(overlay) = app.get_webview_window(RECORDING_OVERLAY_LABEL) {
        overlay
            .set_ignore_cursor_events(!interactive)
            .map_err(|e| PinfoldError::Window(e.to_string()))?;
        if interactive {
            let _ = overlay.set_focus();
        }
    }
    bring_recording_controls_to_front(app);
    Ok(())
}

pub fn close_recording_windows(app: &AppHandle) {
    if let Some(w) = app.get_webview_window(RECORDING_OVERLAY_LABEL) {
        let _ = w.close();
    }
    if let Some(w) = app.get_webview_window(RECORDING_CONTROLS_LABEL) {
        let _ = w.close();
    }
}

pub fn open_video_preview_window(app: &AppHandle) -> AppResult<()> {
    close_video_preview_window(app);

    let monitors = collect_monitor_rects(app);
    let primary = monitors.first().copied().unwrap_or(Rect {
        x: 0,
        y: 0,
        width: 1440,
        height: 900,
    });
    let width = 760;
    let height = 560;
    let x = primary.x + (primary.width - width) / 2;
    let y = primary.y + (primary.height - height) / 2;

    let _window = WebviewWindowBuilder::new(
        app,
        VIDEO_PREVIEW_LABEL,
        WebviewUrl::App("video-preview.html".into()),
    )
    .title("Pinfold Video Önizleme")
    .position(x as f64, y as f64)
    .inner_size(width as f64, height as f64)
    .min_inner_size(520.0, 420.0)
    .decorations(false)
    .shadow(true)
    .resizable(true)
    .visible(false)
    .build()
    .map_err(|e| PinfoldError::Window(e.to_string()))?;

    Ok(())
}

pub fn close_video_preview_window(app: &AppHandle) {
    if let Some(w) = app.get_webview_window(VIDEO_PREVIEW_LABEL) {
        let _ = w.close();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_valid_position_inside_monitor() {
        let monitors = vec![Rect {
            x: 0,
            y: 0,
            width: 1920,
            height: 1080,
        }];
        let pos = clamp_position_to_monitors(Some(400), Some(200), 340, 380, &monitors, 0);
        assert_eq!(pos, (400, 200));
    }

    #[test]
    fn pulls_offscreen_window_back_to_primary_monitor() {
        let monitors = vec![Rect {
            x: 0,
            y: 0,
            width: 1920,
            height: 1080,
        }];
        let pos = clamp_position_to_monitors(Some(3200), Some(120), 340, 380, &monitors, 1);
        assert!(pos.0 >= 0 && pos.0 <= 1920 - 340);
        assert!(pos.1 >= 0 && pos.1 <= 1080 - 380);
    }
}
