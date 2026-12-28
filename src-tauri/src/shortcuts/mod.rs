use tauri::{AppHandle, Manager};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

use crate::capture;
use crate::domain::error::{AppResult, PinfoldError};
use crate::domain::models::AppSettings;
use crate::session::SessionManager;
use crate::windows;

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

fn register_clipboard_only(app: &AppHandle, shortcut_str: &str) -> AppResult<()> {
    let shortcut = parse_shortcut(shortcut_str)?;
    app.global_shortcut()
        .on_shortcut(shortcut, |app_handle, _shortcut, event| {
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
        })
        .map_err(|e| PinfoldError::Shortcut(format!("{} ({})", shortcut_str, e)))?;
    Ok(())
}

fn register_hub_only(app: &AppHandle, shortcut_str: &str) -> AppResult<()> {
    let shortcut = parse_shortcut(shortcut_str)?;
    app.global_shortcut()
        .on_shortcut(shortcut, |app_handle, _shortcut, event| {
            if event.state == ShortcutState::Pressed {
                let _ = windows::toggle_hub_window(app_handle);
            }
        })
        .map_err(|e| PinfoldError::Shortcut(format!("{} ({})", shortcut_str, e)))?;
    Ok(())
}

fn register_gather_only(app: &AppHandle, shortcut_str: &str) -> AppResult<()> {
    let shortcut = parse_shortcut(shortcut_str)?;
    app.global_shortcut()
        .on_shortcut(shortcut, |app_handle, _shortcut, event| {
            if event.state == ShortcutState::Pressed {
                if let Ok(db) = app_handle.state::<SessionManager>().active_db() {
                    let _ = windows::gather_note_windows(app_handle, &db);
                }
            }
        })
        .map_err(|e| PinfoldError::Shortcut(format!("{} ({})", shortcut_str, e)))?;
    Ok(())
}

pub fn register_all_shortcuts(app: &AppHandle, settings: &AppSettings) -> AppResult<()> {
    unregister_all_shortcuts(app);
    let _ = register_quick_capture_only(app, &settings.quick_capture_shortcut);
    let _ = register_screenshot_only(app, &settings.screenshot_shortcut);
    let _ = register_clipboard_only(app, &settings.clipboard_shortcut);
    let _ = register_hub_only(app, &settings.hub_shortcut);
    let _ = register_gather_only(app, &settings.gather_shortcut);
    Ok(())
}

pub fn update_global_shortcut(
    app: &AppHandle,
    current: &AppSettings,
    action: &str,
    next_shortcut: &str,
) -> AppResult<()> {
    let trimmed = next_shortcut.trim();
    if trimmed.is_empty() {
        return Err(PinfoldError::Shortcut("Kısayol boş olamaz.".to_string()));
    }

    let entries = [
        ("quickCapture", "Hızlı Not", current.quick_capture_shortcut.as_str()),
        ("screenshot", "Ekran Görüntüsü", current.screenshot_shortcut.as_str()),
        ("clipboard", "Pano Geçmişi", current.clipboard_shortcut.as_str()),
        ("hub", "Hub'ı Öne Getir", current.hub_shortcut.as_str()),
        ("gather", "Pencereleri Topla", current.gather_shortcut.as_str()),
    ];

    if !entries.iter().any(|(id, _, _)| *id == action) {
        return Err(PinfoldError::Validation(format!("Bilinmeyen kısayol: {}", action)));
    }

    for (id, label, existing) in entries {
        if id != action && trimmed.eq_ignore_ascii_case(existing.trim()) {
            return Err(PinfoldError::Shortcut(format!(
                "Bu kısayol zaten '{}' için kullanılıyor.",
                label
            )));
        }
    }

    let mut next_settings = current.clone();
    match action {
        "quickCapture" => next_settings.quick_capture_shortcut = trimmed.to_string(),
        "screenshot" => next_settings.screenshot_shortcut = trimmed.to_string(),
        "clipboard" => next_settings.clipboard_shortcut = trimmed.to_string(),
        "hub" => next_settings.hub_shortcut = trimmed.to_string(),
        "gather" => next_settings.gather_shortcut = trimmed.to_string(),
        _ => {}
    }

    unregister_all_shortcuts(app);
    let register_target = match action {
        "quickCapture" => register_quick_capture_only(app, trimmed),
        "screenshot" => register_screenshot_only(app, trimmed),
        "clipboard" => register_clipboard_only(app, trimmed),
        "hub" => register_hub_only(app, trimmed),
        "gather" => register_gather_only(app, trimmed),
        _ => Ok(()),
    };

    if let Err(err) = register_target {
        let _ = register_all_shortcuts(app, current);
        return Err(err);
    }

    if action != "quickCapture" {
        let _ = register_quick_capture_only(app, &next_settings.quick_capture_shortcut);
    }
    if action != "screenshot" {
        let _ = register_screenshot_only(app, &next_settings.screenshot_shortcut);
    }
    if action != "clipboard" {
        let _ = register_clipboard_only(app, &next_settings.clipboard_shortcut);
    }
    if action != "hub" {
        let _ = register_hub_only(app, &next_settings.hub_shortcut);
    }
    if action != "gather" {
        let _ = register_gather_only(app, &next_settings.gather_shortcut);
    }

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
        assert!(parse_shortcut("Alt+V").is_ok());
        assert!(parse_shortcut("F3").is_ok());
        assert!(parse_shortcut("F9").is_ok());
        assert!(parse_shortcut("Alt+Shift+S").is_ok());
    }
}
