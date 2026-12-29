use std::fs;

use chrono::Utc;
use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::db::Database;
use crate::domain::error::{AppResult, PinfoldError};
use crate::domain::turkish::normalize_turkish;

const MAX_UNPINNED_ITEMS: i64 = 200;
const MAX_TEXT_BYTES: usize = 256 * 1024;
const MAX_IMAGE_BYTES: usize = 10 * 1024 * 1024;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClipboardItem {
    pub id: String,
    pub kind: String,
    pub content: String,
    pub preview: String,
    pub label: String,
    pub image_file: Option<String>,
    pub is_pinned: bool,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ListClipboardFilter {
    pub query: Option<String>,
    pub kind: Option<String>,
    pub pinned_only: Option<bool>,
}

fn sha256_hex(bytes: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(bytes);
    hasher
        .finalize()
        .iter()
        .map(|b| format!("{:02x}", b))
        .collect()
}

pub fn classify_text(raw: &str) -> &'static str {
    let trimmed = raw.trim();
    if is_hex_color(trimmed) {
        return "color";
    }
    if !trimmed.contains('\n')
        && !trimmed.contains(' ')
        && (trimmed.starts_with("http://") || trimmed.starts_with("https://"))
    {
        return "link";
    }
    let looks_like_code = trimmed.contains("fn ")
        || trimmed.contains("const ")
        || trimmed.contains("function ")
        || trimmed.contains("import ")
        || trimmed.contains("SELECT ")
        || trimmed.contains("=>")
        || (trimmed.contains('{') && trimmed.contains('}'))
        || (trimmed.lines().count() >= 2 && trimmed.contains(';'));
    if looks_like_code {
        return "code";
    }
    "text"
}

fn is_hex_color(s: &str) -> bool {
    let Some(hex) = s.strip_prefix('#') else {
        return false;
    };
    matches!(hex.len(), 3 | 6 | 8) && hex.chars().all(|c| c.is_ascii_hexdigit())
}

fn make_preview(raw: &str) -> String {
    let collapsed = raw
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty())
        .collect::<Vec<_>>()
        .join(" ");
    collapsed.chars().take(180).collect()
}

impl Database {
    pub fn record_clipboard_text(&self, raw_text: &str) -> AppResult<Option<ClipboardItem>> {
        if raw_text.trim().is_empty() || raw_text.len() > MAX_TEXT_BYTES {
            return Ok(None);
        }

        let hash = sha256_hex(raw_text.as_bytes());
        let now = Utc::now().to_rfc3339();
        let kind = classify_text(raw_text);
        let preview = make_preview(raw_text);
        let stored_content = self.encrypt_field(raw_text)?;
        let stored_preview = self.encrypt_field(&preview)?;

        let id = self.with_conn(|conn| {
            let existing_id: Option<String> = conn
                .query_row(
                    "SELECT id FROM clipboard_items WHERE content_hash = ?1",
                    params![hash],
                    |r| r.get(0),
                )
                .optional()?;

            if let Some(id) = existing_id {
                conn.execute(
                    "UPDATE clipboard_items SET updated_at = ?1 WHERE id = ?2",
                    params![now, id],
                )?;
                return Ok(id);
            }

            let id = Uuid::new_v4().to_string();
            conn.execute(
                "INSERT INTO clipboard_items (
                    id, kind, content, preview, image_file, content_hash, is_pinned, created_at, updated_at
                ) VALUES (?1, ?2, ?3, ?4, NULL, ?5, 0, ?6, ?6)",
                params![id, kind, stored_content, stored_preview, hash, now],
            )?;
            conn.execute(
                "DELETE FROM clipboard_items
                 WHERE is_pinned = 0
                   AND id NOT IN (
                       SELECT id FROM clipboard_items
                       WHERE is_pinned = 0
                       ORDER BY updated_at DESC
                       LIMIT ?1
                   )",
                params![MAX_UNPINNED_ITEMS],
            )?;
            Ok(id)
        })?;

        self.get_clipboard_item(&id).map(Some)
    }

    pub fn record_clipboard_image(&self, png_bytes: &[u8]) -> AppResult<Option<ClipboardItem>> {
        if png_bytes.is_empty() || png_bytes.len() > MAX_IMAGE_BYTES {
            return Ok(None);
        }

        let hash = sha256_hex(png_bytes);
        let now = Utc::now().to_rfc3339();
        let file_name = if self.vault_key().is_some() {
            format!("clip-{}.png.enc", hash)
        } else {
            format!("clip-{}.png", hash)
        };
        let full_path = self.attachments_dir().join(&file_name);
        if !full_path.exists() {
            match self.vault_key() {
                Some(key) => {
                    let encrypted = key.encrypt_bytes(png_bytes)?;
                    fs::write(&full_path, encrypted)?;
                }
                None => {
                    fs::write(&full_path, png_bytes)?;
                }
            }
        }

        let preview = self.encrypt_field("Görsel")?;

        let id = self.with_conn(|conn| {
            let existing_id: Option<String> = conn
                .query_row(
                    "SELECT id FROM clipboard_items WHERE content_hash = ?1",
                    params![hash],
                    |r| r.get(0),
                )
                .optional()?;

            if let Some(id) = existing_id {
                conn.execute(
                    "UPDATE clipboard_items SET updated_at = ?1 WHERE id = ?2",
                    params![now, id],
                )?;
                return Ok(id);
            }

            let id = Uuid::new_v4().to_string();
            conn.execute(
                "INSERT INTO clipboard_items (
                    id, kind, content, preview, image_file, content_hash, is_pinned, created_at, updated_at
                ) VALUES (?1, 'image', '', ?2, ?3, ?4, 0, ?5, ?5)",
                params![id, preview, file_name, hash, now],
            )?;
            conn.execute(
                "DELETE FROM clipboard_items
                 WHERE is_pinned = 0
                   AND id NOT IN (
                       SELECT id FROM clipboard_items
                       WHERE is_pinned = 0
                       ORDER BY updated_at DESC
                       LIMIT ?1
                   )",
                params![MAX_UNPINNED_ITEMS],
            )?;
            Ok(id)
        })?;

        self.get_clipboard_item(&id).map(Some)
    }

    pub fn get_clipboard_item(&self, id: &str) -> AppResult<ClipboardItem> {
        let key = self.vault_key().cloned();
        self.with_conn(|conn| {
            let mut item = conn
                .query_row(
                    "SELECT id, kind, content, preview, label, image_file, is_pinned, created_at, updated_at
                     FROM clipboard_items WHERE id = ?1",
                    params![id],
                    |r| {
                        Ok(ClipboardItem {
                            id: r.get(0)?,
                            kind: r.get(1)?,
                            content: r.get(2)?,
                            preview: r.get(3)?,
                            label: r.get(4)?,
                            image_file: r.get(5)?,
                            is_pinned: r.get::<_, i64>(6)? != 0,
                            created_at: r.get(7)?,
                            updated_at: r.get(8)?,
                        })
                    },
                )
                .optional()?
                .ok_or_else(|| PinfoldError::NotFound(id.to_string()))?;

            if let Some(k) = &key {
                item.content = k.decrypt_string(&item.content)?;
                item.preview = k.decrypt_string(&item.preview)?;
                item.label = k.decrypt_string(&item.label)?;
            }
            Ok(item)
        })
    }

    pub fn list_clipboard_items(&self, filter: ListClipboardFilter) -> AppResult<Vec<ClipboardItem>> {
        let key = self.vault_key().cloned();
        let query_norm = filter
            .query
            .as_deref()
            .map(normalize_turkish)
            .filter(|q| !q.is_empty());

        self.with_conn(|conn| {
            let mut sql = String::from(
                "SELECT id, kind, content, preview, label, image_file, is_pinned, created_at, updated_at
                 FROM clipboard_items ",
            );
            let mut conds = Vec::new();
            let mut bound = Vec::new();

            if filter.pinned_only.unwrap_or(false) {
                conds.push("is_pinned = 1".to_string());
            }
            if let Some(kind) = filter.kind.filter(|k| !k.trim().is_empty()) {
                bound.push(kind);
                conds.push(format!("kind = ?{}", bound.len()));
            }
            if !conds.is_empty() {
                sql.push_str("WHERE ");
                sql.push_str(&conds.join(" AND "));
                sql.push(' ');
            }
            sql.push_str("ORDER BY is_pinned DESC, updated_at DESC LIMIT 250");

            let mut stmt = conn.prepare(&sql)?;
            let rows = stmt.query_map(rusqlite::params_from_iter(bound.iter()), |r| {
                Ok(ClipboardItem {
                    id: r.get(0)?,
                    kind: r.get(1)?,
                    content: r.get(2)?,
                    preview: r.get(3)?,
                    label: r.get(4)?,
                    image_file: r.get(5)?,
                    is_pinned: r.get::<_, i64>(6)? != 0,
                    created_at: r.get(7)?,
                    updated_at: r.get(8)?,
                })
            })?;

            let mut items = Vec::new();
            for row in rows {
                let mut item = row?;
                if let Some(k) = &key {
                    item.content = k.decrypt_string(&item.content)?;
                    item.preview = k.decrypt_string(&item.preview)?;
                    item.label = k.decrypt_string(&item.label)?;
                }
                if let Some(ref q) = query_norm {
                    let hay = normalize_turkish(&format!("{} {} {}", item.label, item.content, item.preview));
                    if !hay.contains(q) {
                        continue;
                    }
                }
                items.push(item);
            }
            Ok(items)
        })
    }

    pub fn set_clipboard_label(&self, id: &str, raw_label: &str) -> AppResult<ClipboardItem> {
        let trimmed: String = raw_label.trim().chars().take(80).collect();
        let stored = if trimmed.is_empty() {
            String::new()
        } else {
            self.encrypt_field(&trimmed)?
        };
        self.with_conn(|conn| {
            let affected = conn.execute(
                "UPDATE clipboard_items SET label = ?1 WHERE id = ?2",
                params![stored, id],
            )?;
            if affected == 0 {
                return Err(PinfoldError::NotFound(id.to_string()));
            }
            Ok(())
        })?;
        self.get_clipboard_item(id)
    }

    pub fn toggle_clipboard_pin(&self, id: &str) -> AppResult<ClipboardItem> {
        let now = Utc::now().to_rfc3339();
        self.with_conn(|conn| {
            let affected = conn.execute(
                "UPDATE clipboard_items SET is_pinned = 1 - is_pinned, updated_at = ?1 WHERE id = ?2",
                params![now, id],
            )?;
            if affected == 0 {
                return Err(PinfoldError::NotFound(id.to_string()));
            }
            Ok(())
        })?;
        self.get_clipboard_item(id)
    }

    pub fn delete_clipboard_item(&self, id: &str) -> AppResult<()> {
        let orphan_file: Option<String> = self.with_conn(|conn| {
            let file: Option<String> = conn
                .query_row(
                    "SELECT image_file FROM clipboard_items WHERE id = ?1",
                    params![id],
                    |r| r.get(0),
                )
                .optional()?
                .flatten();
            conn.execute("DELETE FROM clipboard_items WHERE id = ?1", params![id])?;
            Ok(file)
        })?;
        if let Some(file_name) = orphan_file {
            if file_name.starts_with("clip-") {
                let _ = fs::remove_file(self.attachments_dir().join(file_name));
            }
        }
        Ok(())
    }

    pub fn clear_unpinned_clipboard(&self) -> AppResult<usize> {
        let (removed, orphan_files) = self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT image_file FROM clipboard_items WHERE is_pinned = 0 AND image_file IS NOT NULL",
            )?;
            let files: Vec<String> = stmt
                .query_map([], |r| r.get::<_, String>(0))?
                .filter_map(Result::ok)
                .collect();
            let removed = conn.execute("DELETE FROM clipboard_items WHERE is_pinned = 0", [])?;
            Ok((removed, files))
        })?;
        for file_name in orphan_files {
            if file_name.starts_with("clip-") {
                let _ = fs::remove_file(self.attachments_dir().join(file_name));
            }
        }
        Ok(removed)
    }
}

#[cfg(test)]
mod tests {
    use tempfile::tempdir;

    use super::*;

    #[test]
    fn classifies_and_deduplicates_clipboard_entries() {
        assert_eq!(classify_text("#e58e3c"), "color");
        assert_eq!(classify_text("https://pinfold.app/docs"), "link");
        assert_eq!(classify_text("const x = () => { return 1; };"), "code");
        assert_eq!(classify_text("Merhaba dünya"), "text");

        let dir = tempdir().expect("dir");
        let db = Database::open(dir.path()).expect("db");

        let first = db
            .record_clipboard_text("İstanbul notu")
            .expect("rec1")
            .expect("item1");
        let dup = db
            .record_clipboard_text("İstanbul notu")
            .expect("rec2")
            .expect("item2");
        assert_eq!(first.id, dup.id);

        let labeled = db
            .set_clipboard_label(&first.id, "Sunucu Şifresi")
            .expect("label");
        assert_eq!(labeled.label, "Sunucu Şifresi");

        let hits = db
            .list_clipboard_items(ListClipboardFilter {
                query: Some("sifresi".to_string()),
                ..Default::default()
            })
            .expect("list");
        assert_eq!(hits.len(), 1);
    }
}
