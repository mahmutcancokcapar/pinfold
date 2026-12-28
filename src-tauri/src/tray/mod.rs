use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager};

use crate::domain::error::{AppResult, PinfoldError};
use crate::domain::models::CreateNoteInput;
use crate::session::SessionManager;
use crate::windows;

const MENU_OPEN_HUB: &str = "tray_open_hub";
const MENU_QUICK_CAPTURE: &str = "tray_quick_capture";
const MENU_CLIPBOARD: &str = "tray_clipboard";
const MENU_NEW_NOTE: &str = "tray_new_note";
const MENU_GATHER: &str = "tray_gather";
const MENU_QUIT: &str = "tray_quit";

pub fn setup_tray(app: &AppHandle) -> AppResult<()> {
    let open_hub = MenuItem::with_id(app, MENU_OPEN_HUB, "Hub'ı Aç", true, None::<&str>)
        .map_err(|e| PinfoldError::Window(e.to_string()))?;
    let quick_capture = MenuItem::with_id(app, MENU_QUICK_CAPTURE, "Hızlı Not (Quick Capture)", true, None::<&str>)
        .map_err(|e| PinfoldError::Window(e.to_string()))?;
    let clipboard_item = MenuItem::with_id(app, MENU_CLIPBOARD, "Pano Geçmişi (Alt+Shift+V)", true, None::<&str>)
        .map_err(|e| PinfoldError::Window(e.to_string()))?;
    let new_note = MenuItem::with_id(app, MENU_NEW_NOTE, "Yeni Yapışkan Not", true, None::<&str>)
        .map_err(|e| PinfoldError::Window(e.to_string()))?;
    let gather = MenuItem::with_id(app, MENU_GATHER, "Pencereleri Topla", true, None::<&str>)
        .map_err(|e| PinfoldError::Window(e.to_string()))?;
    let separator = PredefinedMenuItem::separator(app)
        .map_err(|e| PinfoldError::Window(e.to_string()))?;
    let quit = MenuItem::with_id(app, MENU_QUIT, "Pinfold'dan Çık", true, None::<&str>)
        .map_err(|e| PinfoldError::Window(e.to_string()))?;

    let menu = Menu::with_items(
        app,
        &[&open_hub, &quick_capture, &clipboard_item, &new_note, &gather, &separator, &quit],
    )
    .map_err(|e| PinfoldError::Window(e.to_string()))?;

    let mut builder = TrayIconBuilder::with_id("pinfold-tray")
        .menu(&menu)
        .tooltip("Pinfold")
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            MENU_OPEN_HUB => {
                let _ = windows::focus_hub_window(app);
            }
            MENU_QUICK_CAPTURE => {
                let handle = app.clone();
                std::thread::spawn(move || {
                    if handle.state::<SessionManager>().current_account().is_some() {
                        let _ = windows::open_quick_capture_window(&handle);
                    } else {
                        let _ = windows::focus_hub_window(&handle);
                    }
                });
            }
            MENU_CLIPBOARD => {
                let handle = app.clone();
                std::thread::spawn(move || {
                    if handle.state::<SessionManager>().current_account().is_some() {
                        let _ = windows::open_clipboard_window(&handle);
                    } else {
                        let _ = windows::focus_hub_window(&handle);
                    }
                });
            }
            MENU_NEW_NOTE => {
                let handle = app.clone();
                std::thread::spawn(move || {
                    if let Ok(db) = handle.state::<SessionManager>().active_db() {
                        if let Ok(note) = db.create_note(CreateNoteInput {
                            open_window: Some(true),
                            ..Default::default()
                        }) {
                            let _ = windows::open_or_focus_note_window(&handle, &db, &note);
                        }
                    } else {
                        let _ = windows::focus_hub_window(&handle);
                    }
                });
            }
            MENU_GATHER => {
                if let Ok(db) = app.state::<SessionManager>().active_db() {
                    let _ = windows::gather_note_windows(app, &db);
                }
            }
            MENU_QUIT => {
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                let _ = windows::focus_hub_window(tray.app_handle());
            }
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    builder
        .build(app)
        .map_err(|e| PinfoldError::Window(e.to_string()))?;

    Ok(())
}
