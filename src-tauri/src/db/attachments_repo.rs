use std::fs;

use chrono::Utc;
use rusqlite::{params, OptionalExtension};
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::db::notes_repo::fetch_note_by_id;
use crate::db::Database;
use crate::domain::error::{AppResult, PinfoldError};
use crate::domain::models::NoteAttachment;

const MAX_IMAGE_ATTACHMENT_BYTES: usize = 15 * 1024 * 1024;
const MAX_VIDEO_ATTACHMENT_BYTES: usize = 100 * 1024 * 1024;

fn extension_for_mime(mime: &str) -> AppResult<&'static str> {
    match mime.to_ascii_lowercase().as_str() {
        "image/png" => Ok("png"),
        "image/jpeg" | "image/jpg" => Ok("jpg"),
        "image/webp" => Ok("webp"),
        "image/gif" => Ok("gif"),
        "video/mp4" => Ok("mp4"),
        _ => Err(PinfoldError::Validation(format!(
            "Desteklenmeyen medya biçimi: {}",
            mime
        ))),
    }
}

fn sha256_hex(bytes: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(bytes);
    let digest = hasher.finalize();
    digest.iter().map(|b| format!("{:02x}", b)).collect()
}

impl Database {
    pub fn save_attachment(
        &self,
        note_id: &str,
        mime_type: &str,
        bytes: &[u8],
    ) -> AppResult<NoteAttachment> {
        let ext = extension_for_mime(mime_type)?;
        let max_bytes = if ext == "mp4" {
            MAX_VIDEO_ATTACHMENT_BYTES
        } else {
            MAX_IMAGE_ATTACHMENT_BYTES
        };
        if bytes.is_empty() || bytes.len() > max_bytes {
            return Err(PinfoldError::Validation(
                "Ek dosya boyutu izin verilen sınırı aşıyor veya boş.".to_string(),
            ));
        }
        let hash = sha256_hex(bytes);
        let file_name = if self.vault_key().is_some() {
            format!("{}.{}.enc", hash, ext)
        } else {
            format!("{}.{}", hash, ext)
        };
        let full_path = self.attachments_dir().join(&file_name);

        if !full_path.exists() {
            match self.vault_key() {
                Some(key) => {
                    let encrypted = key.encrypt_bytes(bytes)?;
                    fs::write(&full_path, encrypted)?;
                }
                None => {
                    fs::write(&full_path, bytes)?;
                }
            }
        }

        let full_path_str = full_path.to_string_lossy().into_owned();
        let size_bytes = bytes.len() as i64;
        let now = Utc::now().to_rfc3339();

        self.with_conn(|conn| {
            let _ = fetch_note_by_id(conn, note_id)?;
            let existing: Option<NoteAttachment> = conn
                .query_row(
                    "SELECT id, note_id, sha256, mime_type, file_name, size_bytes, created_at
                     FROM note_attachments
                     WHERE note_id = ?1 AND sha256 = ?2",
                    params![note_id, hash],
                    |row| {
                        Ok(NoteAttachment {
                            id: row.get(0)?,
                            note_id: row.get(1)?,
                            sha256: row.get(2)?,
                            mime_type: row.get(3)?,
                            file_name: row.get(4)?,
                            file_path: full_path_str.clone(),
                            size_bytes: row.get(5)?,
                            created_at: row.get(6)?,
                        })
                    },
                )
                .optional()?;

            if let Some(attachment) = existing {
                return Ok(attachment);
            }

            let id = Uuid::new_v4().to_string();
            conn.execute(
                "INSERT INTO note_attachments (
                    id, note_id, sha256, mime_type, file_name, size_bytes, created_at
                ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                params![id, note_id, hash, mime_type, file_name, size_bytes, now],
            )?;

            Ok(NoteAttachment {
                id,
                note_id: note_id.to_string(),
                sha256: hash,
                mime_type: mime_type.to_string(),
                file_name,
                file_path: full_path_str,
                size_bytes,
                created_at: now,
            })
        })
    }

    pub fn read_attachment_bytes(&self, file_name: &str) -> AppResult<(Vec<u8>, String)> {
        if file_name.is_empty()
            || file_name.contains('/')
            || file_name.contains('\\')
            || file_name.contains("..")
        {
            return Err(PinfoldError::Validation("Geçersiz ek dosya adı.".to_string()));
        }

        let path = self.attachments_dir().join(file_name);
        if !path.exists() {
            return Err(PinfoldError::NotFound(file_name.to_string()));
        }

        let raw = fs::read(&path)?;
        let bytes = if file_name.ends_with(".enc") {
            let key = self
                .vault_key()
                .ok_or_else(|| PinfoldError::Security("Kasa anahtarı bulunamadı.".to_string()))?;
            key.decrypt_bytes(&raw)?
        } else {
            raw
        };

        let mime = if file_name.contains(".png") {
            "image/png"
        } else if file_name.contains(".jpg") || file_name.contains(".jpeg") {
            "image/jpeg"
        } else if file_name.contains(".webp") {
            "image/webp"
        } else if file_name.contains(".gif") {
            "image/gif"
        } else if file_name.contains(".mp4") {
            "video/mp4"
        } else {
            "application/octet-stream"
        };

        Ok((bytes, mime.to_string()))
    }
}
