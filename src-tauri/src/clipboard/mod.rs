use std::borrow::Cow;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use arboard::{Clipboard, ImageData};
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Emitter, Manager};

use crate::capture::{decode_png_to_rgba, encode_rgba_to_png, media_url_for_attachment};
use crate::db::clipboard_repo::ClipboardItem;
use crate::db::Database;
use crate::domain::error::{AppResult, PinfoldError};
use crate::domain::models::{CreateNoteInput, EditorMode, Note, UpdateNoteInput};
use crate::session::SessionManager;
use crate::windows::{self, EVENT_NOTES_CHANGED};

pub const EVENT_CLIPBOARD_CHANGED: &str = "pinfold:clipboard-changed";

#[derive(Default)]
pub struct ClipboardWatcherState {
    paused: AtomicBool,
}

impl ClipboardWatcherState {
    pub fn is_paused(&self) -> bool {
        self.paused.load(Ordering::Relaxed)
    }

    pub fn set_paused(&self, paused: bool) {
        self.paused.store(paused, Ordering::Relaxed);
    }
}

fn quick_hash(bytes: &[u8]) -> [u8; 32] {
    let mut h = Sha256::new();
    h.update(bytes);
    h.finalize().into()
}

pub fn start_clipboard_watcher(app: AppHandle) {
    std::thread::spawn(move || {
        let mut last_hash: Option<[u8; 32]> = None;

        loop {
            std::thread::sleep(Duration::from_millis(700));

            if app.state::<ClipboardWatcherState>().is_paused() {
                continue;
            }

            let Ok(db) = app.state::<SessionManager>().active_db() else {
                last_hash = None;
                continue;
            };

            let Ok(mut clipboard) = Clipboard::new() else {
                continue;
            };

            if let Ok(text) = clipboard.get_text() {
                if !text.trim().is_empty() {
                    let hash = quick_hash(text.as_bytes());
                    if last_hash != Some(hash) {
                        last_hash = Some(hash);
                        if let Ok(Some(item)) = db.record_clipboard_text(&text) {
                            let _ = app.emit(EVENT_CLIPBOARD_CHANGED, &item.id);
                        }
                    }
                    continue;
                }
            }

            if let Ok(img) = clipboard.get_image() {
                let hash = quick_hash(&img.bytes);
                if last_hash != Some(hash) {
                    last_hash = Some(hash);
                    if let Ok(png_bytes) =
                        encode_rgba_to_png(img.width as u32, img.height as u32, &img.bytes)
                    {
                        if let Ok(Some(item)) = db.record_clipboard_image(&png_bytes) {
                            let _ = app.emit(EVENT_CLIPBOARD_CHANGED, &item.id);
                        }
                    }
                }
            }
        }
    });
}

pub fn copy_item_to_os_clipboard(db: &Database, item: &ClipboardItem) -> AppResult<()> {
    let mut clipboard = Clipboard::new()
        .map_err(|e| PinfoldError::Window(format!("Panoya erişilemedi: {}", e)))?;

    if item.kind == "image" {
        let file_name = item
            .image_file
            .as_deref()
            .ok_or_else(|| PinfoldError::NotFound("Görsel dosyası bulunamadı.".to_string()))?;
        let (png_bytes, _) = db.read_attachment_bytes(file_name)?;
        let (width, height, rgba) = decode_png_to_rgba(&png_bytes)?;
        clipboard
            .set_image(ImageData {
                width: width as usize,
                height: height as usize,
                bytes: Cow::Owned(rgba),
            })
            .map_err(|e| PinfoldError::Window(format!("Görsel panoya kopyalanamadı: {}", e)))?;
    } else {
        clipboard
            .set_text(item.content.clone())
            .map_err(|e| PinfoldError::Window(format!("Metin panoya kopyalanamadı: {}", e)))?;
    }

    Ok(())
}

pub fn convert_item_to_note(app: &AppHandle, db: &Database, item: &ClipboardItem) -> AppResult<Note> {
    if item.kind == "image" {
        let file_name = item
            .image_file
            .as_deref()
            .ok_or_else(|| PinfoldError::NotFound("Görsel bulunamadı.".to_string()))?;
        let src = media_url_for_attachment(file_name);
        let note = db.create_note(CreateNoteInput {
            title: Some("Pano Görseli".to_string()),
            content_text: Some("Pano görseli".to_string()),
            editor_mode: Some(EditorMode::Rich),
            open_window: Some(true),
            ..Default::default()
        })?;
        let doc = serde_json::json!({
            "type": "doc",
            "content": [
                { "type": "image", "attrs": { "src": src, "alt": "Pano görseli" } },
                { "type": "paragraph" }
            ]
        });
        let updated = db.update_note(UpdateNoteInput {
            id: note.id.clone(),
            content_json: Some(doc.to_string()),
            content_text: Some("Pano görseli".to_string()),
            ..Default::default()
        })?;
        let _ = windows::open_or_focus_note_window(app, db, &updated);
        let _ = app.emit(EVENT_NOTES_CHANGED, &updated.id);
        return Ok(updated);
    }

    let editor_mode = if item.kind == "code" {
        EditorMode::Plain
    } else {
        EditorMode::Rich
    };
    let lines: Vec<&str> = item.content.lines().collect();
    let title = if lines.len() > 1 {
        lines[0].trim().chars().take(64).collect()
    } else {
        String::new()
    };

    let note = db.create_note(CreateNoteInput {
        title: Some(title),
        content_text: Some(item.content.clone()),
        editor_mode: Some(editor_mode),
        open_window: Some(true),
        ..Default::default()
    })?;
    let _ = windows::open_or_focus_note_window(app, db, &note);
    let _ = app.emit(EVENT_NOTES_CHANGED, &note.id);
    Ok(note)
}
