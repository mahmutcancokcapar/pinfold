use std::borrow::Cow;

use arboard::{Clipboard, ImageData};
use chrono::Local;
use serde_json::json;
use tauri::{AppHandle, Emitter};
use tauri_plugin_notification::NotificationExt;
use xcap::Monitor;

use crate::db::Database;
use crate::domain::error::{AppResult, PinfoldError};
use crate::domain::models::{CreateNoteInput, EditorMode, Note, UpdateNoteInput};
use crate::windows::{self, EVENT_NOTES_CHANGED};

fn encode_rgba_to_png(width: u32, height: u32, rgba: &[u8]) -> AppResult<Vec<u8>> {
    let mut out = Vec::new();
    {
        let mut encoder = png::Encoder::new(&mut out, width, height);
        encoder.set_color(png::ColorType::Rgba);
        encoder.set_depth(png::BitDepth::Eight);
        let mut writer = encoder
            .write_header()
            .map_err(|e| PinfoldError::Window(format!("PNG başlığı yazılamadı: {}", e)))?;
        writer
            .write_image_data(rgba)
            .map_err(|e| PinfoldError::Window(format!("PNG verisi yazılamadı: {}", e)))?;
    }
    Ok(out)
}

fn media_url_for_attachment(file_name: &str) -> String {
    #[cfg(target_os = "windows")]
    {
        format!("http://pinfold-media.localhost/{}", file_name)
    }
    #[cfg(not(target_os = "windows"))]
    {
        format!("pinfold-media://localhost/{}", file_name)
    }
}

pub fn capture_screen_to_note_and_clipboard(app: &AppHandle, db: &Database) -> AppResult<Note> {
    let monitors = Monitor::all()
        .map_err(|e| PinfoldError::Window(format!("Ekran bilgisi alınamadı: {}", e)))?;
    let monitor = monitors
        .iter()
        .find(|m| m.is_primary())
        .or_else(|| monitors.first())
        .ok_or_else(|| PinfoldError::Window("Yakalanacak ekran bulunamadı.".to_string()))?;

    let image = monitor
        .capture_image()
        .map_err(|e| PinfoldError::Window(format!("Ekran görüntüsü alınamadı: {}", e)))?;
    let width = image.width();
    let height = image.height();
    let rgba = image.into_raw();

    if let Ok(mut clipboard) = Clipboard::new() {
        let _ = clipboard.set_image(ImageData {
            width: width as usize,
            height: height as usize,
            bytes: Cow::Borrowed(&rgba),
        });
    }

    let png_bytes = encode_rgba_to_png(width, height, &rgba)?;
    let timestamp = Local::now().format("%d.%m.%Y %H:%M").to_string();
    let title = format!("Ekran Görüntüsü — {}", timestamp);

    let note = db.create_note(CreateNoteInput {
        title: Some(title),
        content_text: Some("Ekran görüntüsü".to_string()),
        editor_mode: Some(EditorMode::Rich),
        open_window: Some(true),
        ..Default::default()
    })?;

    let attachment = db.save_attachment(&note.id, "image/png", &png_bytes)?;
    let src = media_url_for_attachment(&attachment.file_name);
    let doc = json!({
        "type": "doc",
        "content": [
            {
                "type": "image",
                "attrs": {
                    "src": src,
                    "alt": "Ekran görüntüsü"
                }
            },
            {
                "type": "paragraph"
            }
        ]
    });

    let updated = db.update_note(UpdateNoteInput {
        id: note.id.clone(),
        content_json: Some(doc.to_string()),
        content_text: Some("Ekran görüntüsü".to_string()),
        ..Default::default()
    })?;

    let _ = windows::open_or_focus_note_window(app, db, &updated);
    let _ = app.emit(EVENT_NOTES_CHANGED, &updated.id);
    let _ = app
        .notification()
        .builder()
        .title("Ekran Görüntüsü Kaydedildi")
        .body("Yeni nota eklendi ve panoya kopyalandı.")
        .show();

    Ok(updated)
}
