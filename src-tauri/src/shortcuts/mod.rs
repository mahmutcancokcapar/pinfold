use tauri::AppHandle;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

use crate::domain::error::{AppResult, PinfoldError};
use crate::windows;

pub fn register_quick_capture_shortcut(app: &AppHandle, shortcut_str: &str) -> AppResult<()> {
    let shortcut: Shortcut = shortcut_str
        .parse()
        .map_err(|_| PinfoldError::Shortcut(format!("Geçersiz kısayol biçimi: {}", shortcut_str)))?;

    app.global_shortcut()
        .on_shortcut(shortcut, |app_handle, _shortcut, event| {
            if event.state == ShortcutState::Pressed {
                let _ = windows::toggle_quick_capture_window(app_handle);
            }
        })
        .map_err(|e| PinfoldError::Shortcut(format!("{} ({})", shortcut_str, e)))?;

    Ok(())
}

pub fn update_quick_capture_shortcut(
    app: &AppHandle,
    previous_shortcut: &str,
    next_shortcut: &str,
) -> AppResult<()> {
    let trimmed = next_shortcut.trim();
    if trimmed.is_empty() {
        return Err(PinfoldError::Shortcut("Kısayol boş olamaz.".to_string()));
    }

    let _ = app.global_shortcut().unregister_all();

    if let Err(err) = register_quick_capture_shortcut(app, trimmed) {
        let _ = register_quick_capture_shortcut(app, previous_shortcut);
        return Err(err);
    }

    Ok(())
}
