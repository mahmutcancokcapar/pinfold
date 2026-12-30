pub mod ocr;

use std::borrow::Cow;
use std::io::Cursor;
use std::sync::Mutex;

use arboard::{Clipboard, ImageData};
use chrono::Local;
use serde::Serialize;
use serde_json::json;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_notification::NotificationExt;
use xcap::Monitor;

use crate::db::Database;
use crate::domain::error::{AppResult, PinfoldError};
use crate::domain::models::{CreateNoteInput, EditorMode, Note, UpdateNoteInput};
use crate::windows::{self, EVENT_NOTES_CHANGED};

pub const PENDING_SCREENSHOT_KEY: &str = "__pending_screenshot__.png";

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PendingScreenshotPayload {
    pub image_url: String,
    pub width: u32,
    pub height: u32,
}

struct StoredFrame {
    png_bytes: Vec<u8>,
    payload: PendingScreenshotPayload,
}

#[derive(Default)]
pub struct PendingCaptureState {
    frame: Mutex<Option<StoredFrame>>,
}

impl PendingCaptureState {
    pub fn set(&self, png_bytes: Vec<u8>, payload: PendingScreenshotPayload) {
        if let Ok(mut guard) = self.frame.lock() {
            *guard = Some(StoredFrame { png_bytes, payload });
        }
    }

    pub fn get_payload(&self) -> Option<PendingScreenshotPayload> {
        self.frame.lock().ok().and_then(|g| g.as_ref().map(|f| f.payload.clone()))
    }

    pub fn get_png_bytes(&self) -> Option<Vec<u8>> {
        self.frame.lock().ok().and_then(|g| g.as_ref().map(|f| f.png_bytes.clone()))
    }

    pub fn clear(&self) {
        if let Ok(mut guard) = self.frame.lock() {
            *guard = None;
        }
    }
}

pub(crate) fn encode_rgba_to_png(width: u32, height: u32, rgba: &[u8]) -> AppResult<Vec<u8>> {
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

pub(crate) fn decode_png_to_rgba(png_bytes: &[u8]) -> AppResult<(u32, u32, Vec<u8>)> {
    let mut decoder = png::Decoder::new(Cursor::new(png_bytes));
    decoder.set_transformations(png::Transformations::EXPAND | png::Transformations::ALPHA);
    let mut reader = decoder
        .read_info()
        .map_err(|e| PinfoldError::Window(format!("PNG çözülemedi: {}", e)))?;
    let mut buf = vec![0; reader.output_buffer_size()];
    let info = reader
        .next_frame(&mut buf)
        .map_err(|e| PinfoldError::Window(format!("PNG karesi okunamadı: {}", e)))?;
    buf.truncate(info.buffer_size());

    let rgba = match info.color_type {
        png::ColorType::Rgba => buf,
        png::ColorType::Rgb => {
            let mut out = Vec::with_capacity((info.width * info.height * 4) as usize);
            for chunk in buf.as_chunks::<3>().0 {
                out.extend_from_slice(&[chunk[0], chunk[1], chunk[2], 255]);
            }
            out
        }
        _ => {
            return Err(PinfoldError::Window(
                "Desteklenmeyen PNG renk biçimi.".to_string(),
            ))
        }
    };
    Ok((info.width, info.height, rgba))
}

pub(crate) fn media_url_for_attachment(file_name: &str) -> String {
    #[cfg(target_os = "windows")]
    {
        format!("http://pinfold-media.localhost/{}", file_name)
    }
    #[cfg(not(target_os = "windows"))]
    {
        format!("pinfold-media://localhost/{}", file_name)
    }
}

pub fn start_screenshot_overlay(app: &AppHandle) -> AppResult<()> {
    start_screenshot_overlay_with_mode(app, None)
}

pub fn start_screenshot_overlay_with_mode(app: &AppHandle, mode: Option<&str>) -> AppResult<()> {
    if app
        .get_webview_window(windows::SCREENSHOT_OVERLAY_LABEL)
        .is_some()
    {
        app.state::<PendingCaptureState>().clear();
        return windows::close_screenshot_overlay_window(app);
    }

    let monitors = Monitor::all()
        .map_err(|e| PinfoldError::Window(format!("Ekran bilgisi alınamadı: {}", e)))?;
    let monitor = monitors
        .iter()
        .find(|m| m.is_primary().unwrap_or(false))
        .or_else(|| monitors.first())
        .ok_or_else(|| PinfoldError::Window("Yakalanacak ekran bulunamadı.".to_string()))?;

    let image = monitor
        .capture_image()
        .map_err(|e| PinfoldError::Window(format!("Ekran görüntüsü alınamadı: {}", e)))?;
    let width = image.width();
    let height = image.height();
    let rgba = image.into_raw();
    let png_bytes = encode_rgba_to_png(width, height, &rgba)?;
    let nonce = Local::now().timestamp_millis();
    let image_url = format!(
        "{}?t={}",
        media_url_for_attachment(PENDING_SCREENSHOT_KEY),
        nonce
    );

    app.state::<PendingCaptureState>().set(
        png_bytes,
        PendingScreenshotPayload {
            image_url,
            width,
            height,
        },
    );

    windows::open_screenshot_overlay_window_with_mode(app, mode)
}

pub fn copy_text_and_close_overlay(app: &AppHandle, text: &str) -> AppResult<()> {
    let mut clipboard = Clipboard::new()
        .map_err(|e| PinfoldError::Window(format!("Panoya erişilemedi: {}", e)))?;
    clipboard
        .set_text(text.to_string())
        .map_err(|e| PinfoldError::Window(format!("Metin panoya kopyalanamadı: {}", e)))?;

    app.state::<PendingCaptureState>().clear();
    let _ = windows::close_screenshot_overlay_window(app);
    Ok(())
}

pub fn create_note_from_ocr_text(app: &AppHandle, db: &Database, text: &str) -> AppResult<Note> {
    let trimmed = text.trim();
    if trimmed.is_empty() {
        return Err(PinfoldError::Validation("Kaydedilecek metin boş.".to_string()));
    }
    let paragraphs: Vec<serde_json::Value> = trimmed
        .lines()
        .map(|line| {
            if line.is_empty() {
                json!({ "type": "paragraph" })
            } else {
                json!({
                    "type": "paragraph",
                    "content": [{ "type": "text", "text": line }]
                })
            }
        })
        .collect();
    let doc = json!({
        "type": "doc",
        "content": paragraphs
    });
    let title = format!("OCR Metni — {}", Local::now().format("%d.%m.%Y %H:%M"));
    let note = db.create_note(CreateNoteInput {
        title: Some(title),
        content_json: Some(doc.to_string()),
        content_text: Some(trimmed.to_string()),
        editor_mode: Some(EditorMode::Rich),
        open_window: Some(true),
        ..Default::default()
    })?;

    app.state::<PendingCaptureState>().clear();
    let _ = windows::close_screenshot_overlay_window(app);
    let _ = windows::open_or_focus_note_window(app, db, &note);
    let _ = app.emit(EVENT_NOTES_CHANGED, &note.id);
    Ok(note)
}

pub fn copy_png_to_clipboard_only(app: &AppHandle, png_bytes: &[u8]) -> AppResult<()> {
    if png_bytes.is_empty() {
        return Err(PinfoldError::Validation(
            "Ekran görüntüsü verisi boş.".to_string(),
        ));
    }

    let (width, height, rgba) = decode_png_to_rgba(png_bytes)?;
    let mut clipboard = Clipboard::new()
        .map_err(|e| PinfoldError::Window(format!("Panoya erişilemedi: {}", e)))?;
    clipboard
        .set_image(ImageData {
            width: width as usize,
            height: height as usize,
            bytes: Cow::Owned(rgba),
        })
        .map_err(|e| PinfoldError::Window(format!("Panoya kopyalanamadı: {}", e)))?;

    app.state::<PendingCaptureState>().clear();
    let _ = windows::close_screenshot_overlay_window(app);
    let _ = app
        .notification()
        .builder()
        .title("Ekran Görüntüsü Kopyalandı")
        .body("Seçilen alan panoya kopyalandı.")
        .show();

    Ok(())
}

pub fn commit_png_to_note_and_clipboard(
    app: &AppHandle,
    db: &Database,
    png_bytes: &[u8],
) -> AppResult<Note> {
    if png_bytes.is_empty() {
        return Err(PinfoldError::Validation(
            "Ekran görüntüsü verisi boş.".to_string(),
        ));
    }

    if let Ok((width, height, rgba)) = decode_png_to_rgba(png_bytes) {
        if let Ok(mut clipboard) = Clipboard::new() {
            let _ = clipboard.set_image(ImageData {
                width: width as usize,
                height: height as usize,
                bytes: Cow::Owned(rgba),
            });
        }
    }

    let timestamp = Local::now().format("%d.%m.%Y %H:%M").to_string();
    let title = format!("Ekran Görüntüsü — {}", timestamp);

    let note = db.create_note(CreateNoteInput {
        title: Some(title),
        content_text: Some("Ekran görüntüsü".to_string()),
        editor_mode: Some(EditorMode::Rich),
        open_window: Some(true),
        ..Default::default()
    })?;

    let attachment = db.save_attachment(&note.id, "image/png", png_bytes)?;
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

    app.state::<PendingCaptureState>().clear();
    let _ = windows::close_screenshot_overlay_window(app);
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
