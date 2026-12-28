use tauri::{AppHandle, Manager};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

use crate::capture;
use crate::domain::error::{AppResult, PinfoldError};
use crate::session::SessionManager;
use crate::windows;

const HUB_TOGGLE_SHORTCUT: &str = "Alt+Shift+H";
const GATHER_WINDOWS_SHORTCUT: &str = "Alt+Shift+G";
const CLIPBOARD_SHORTCUT: &str = "Alt+Shift+V";

fn check_reserved_utility_shortcut(candidate: &str) -> AppResult<()> {
    let c = candidate.trim();
    if c.eq_ignore_ascii_case(HUB_TOGGLE_SHORTCUT)
        || c.eq_ignore_ascii_case(GATHER_WINDOWS_SHORTCUT)
        || c.eq_ignore_ascii_case(CLIPBOARD_SHORTCUT)
    {
        return Err(PinfoldError::Shortcut(format!(
            "{} sistem kısayolu olarak ayrılmış.",
            c
        )));
    }
    Ok(())
}

fn parse_shortcut(raw: &str) -> AppResult<Shortcut> {
    raw.trim()
        .parse()
        .map_err(|_| PinfoldError::Shortcut(format!("Geçersiz kısayol biçimi: {}", raw)))
}

fn register_quick_capture_only(app: &AppHandle, shortcut_str: &str) -> AppResult<()> {
    let shortcut = parse_shortcut(shortcut_str)?;
    app.global_shortcut()
        .on_shortcut(shortcut, |app_handle, _shortcut, event| {
            if event.state == ShortcutState::Pressed {
                let handle = app_handle.clone();
                std::thread::spawn(move || {
                    if handle.state::<SessionManager>().current_account().is_some() {
                        let _ = windows::toggle_quick_capture_window(&handle);
                    } else {
                        let _ = windows::focus_hub_window(&handle);
                    }
                });
            }
        })
        .map_err(|e| PinfoldError::Shortcut(format!("{} ({})", shortcut_str, e)))?;
    Ok(())
}

fn register_screenshot_only(app: &AppHandle, shortcut_str: &str) -> AppResult<()> {
    let shortcut = parse_shortcut(shortcut_str)?;
    app.global_shortcut()
        .on_shortcut(shortcut, |app_handle, _shortcut, event| {
            if event.state == ShortcutState::Pressed {
                let handle = app_handle.clone();
                std::thread::spawn(move || {
                    if handle.state::<SessionManager>().current_account().is_some() {
                        if let Err(err) = capture::start_screenshot_overlay(&handle) {
                            eprintln!("[pinfold] screenshot overlay error: {}", err);
                        }
                    } else {
                        let _ = windows::focus_hub_window(&handle);
                    }
                });
            }
        })
        .map_err(|e| PinfoldError::Shortcut(format!("{} ({})", shortcut_str, e)))?;
    Ok(())
}

fn register_utility_shortcuts(app: &AppHandle) {
    if let Ok(hub_shortcut) = parse_shortcut(HUB_TOGGLE_SHORTCUT) {
        let _ = app
            .global_shortcut()
            .on_shortcut(hub_shortcut, |app_handle, _shortcut, event| {
                if event.state == ShortcutState::Pressed {
                    let _ = windows::toggle_hub_window(app_handle);
                }
            });
    }

    if let Ok(gather_shortcut) = parse_shortcut(GATHER_WINDOWS_SHORTCUT) {
        let _ = app
            .global_shortcut()
            .on_shortcut(gather_shortcut, |app_handle, _shortcut, event| {
                if event.state == ShortcutState::Pressed {
                    if let Ok(db) = app_handle.state::<SessionManager>().active_db() {
                        let _ = windows::gather_note_windows(app_handle, &db);
                    }
                }
            });
    }

    if let Ok(clipboard_shortcut) = parse_shortcut(CLIPBOARD_SHORTCUT) {
        let _ = app
            .global_shortcut()
            .on_shortcut(clipboard_shortcut, |app_handle, _shortcut, event| {
                if event.state == ShortcutState::Pressed {
                    let handle = app_handle.clone();
                    std::thread::spawn(move || {
                        if handle.state::<SessionManager>().current_account().is_some() {
                            let _ = windows::toggle_clipboard_window(&handle);
                        } else {
                            let _ = windows::focus_hub_window(&handle);
                        }
                    });
                }
            });
    }
}

pub fn register_all_shortcuts(
    app: &AppHandle,
    quick_capture_shortcut: &str,
    screenshot_shortcut: &str,
) -> AppResult<()> {
    unregister_all_shortcuts(app);
    register_quick_capture_only(app, quick_capture_shortcut)?;
    if let Err(err) = register_screenshot_only(app, screenshot_shortcut) {
        eprintln!("[pinfold] screenshot shortcut register error: {}", err);
    }
    register_utility_shortcuts(app);
    Ok(())
}

pub fn update_quick_capture_shortcut(
    app: &AppHandle,
    previous_quick_capture: &str,
    next_quick_capture: &str,
    screenshot_shortcut: &str,
) -> AppResult<()> {
    let trimmed = next_quick_capture.trim();
    if trimmed.is_empty() {
        return Err(PinfoldError::Shortcut("Kısayol boş olamaz.".to_string()));
    }
    if trimmed.eq_ignore_ascii_case(screenshot_shortcut.trim()) {
        return Err(PinfoldError::Shortcut(
            "Bu kısayol ekran görüntüsü için kullanılıyor.".to_string(),
        ));
    }
    check_reserved_utility_shortcut(trimmed)?;

    unregister_all_shortcuts(app);
    if let Err(err) = register_quick_capture_only(app, trimmed) {
        let _ = register_all_shortcuts(app, previous_quick_capture, screenshot_shortcut);
        return Err(err);
    }
    let _ = register_screenshot_only(app, screenshot_shortcut);
    register_utility_shortcuts(app);
    Ok(())
}

pub fn update_screenshot_shortcut(
    app: &AppHandle,
    quick_capture_shortcut: &str,
    previous_screenshot: &str,
    next_screenshot: &str,
) -> AppResult<()> {
    let trimmed = next_screenshot.trim();
    if trimmed.is_empty() {
        return Err(PinfoldError::Shortcut("Kısayol boş olamaz.".to_string()));
    }
    if trimmed.eq_ignore_ascii_case(quick_capture_shortcut.trim()) {
        return Err(PinfoldError::Shortcut(
            "Bu kısayol Quick Capture için kullanılıyor.".to_string(),
        ));
    }
    check_reserved_utility_shortcut(trimmed)?;

    unregister_all_shortcuts(app);
    if let Err(err) = register_screenshot_only(app, trimmed) {
        let _ = register_all_shortcuts(app, quick_capture_shortcut, previous_screenshot);
        return Err(err);
    }
    let _ = register_quick_capture_only(app, quick_capture_shortcut);
    register_utility_shortcuts(app);
    Ok(())
}

pub fn unregister_all_shortcuts(app: &AppHandle) {
    let _ = app.global_shortcut().unregister_all();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_common_single_and_combo_shortcuts() {
        assert!(parse_shortcut("Alt+Shift+N").is_ok());
        assert!(parse_shortcut("F3").is_ok());
        assert!(parse_shortcut("F9").is_ok());
        assert!(parse_shortcut("Alt+Shift+S").is_ok());
    }
}
