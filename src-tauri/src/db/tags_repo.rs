use rusqlite::{params, OptionalExtension};
use uuid::Uuid;

use crate::db::notes_repo::fetch_note_by_id_with_key;
use crate::db::Database;
use crate::domain::error::{AppResult, PinfoldError};
use crate::domain::models::{Note, TagSummary};

fn normalize_tag_name(raw: &str) -> AppResult<String> {
    let trimmed = raw.trim().trim_start_matches('#').trim();
    if trimmed.is_empty() {
        return Err(PinfoldError::Validation("Etiket boş olamaz.".to_string()));
    }
    if trimmed.chars().count() > 32 {
        return Err(PinfoldError::Validation("Etiket en fazla 32 karakter olabilir.".to_string()));
    }
    Ok(trimmed.to_string())
}

impl Database {
    pub fn list_tags(&self) -> AppResult<Vec<TagSummary>> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT t.name, COUNT(n.id) AS note_count
                 FROM tags t
                 JOIN note_tags nt ON nt.tag_id = t.id
                 JOIN notes n ON n.id = nt.note_id
                 WHERE n.deleted_at IS NULL
                 GROUP BY t.id, t.name
                 ORDER BY note_count DESC, t.name ASC",
            )?;
            let rows = stmt.query_map([], |row| {
                Ok(TagSummary {
                    name: row.get(0)?,
                    count: row.get(1)?,
                })
            })?;

            let mut tags = Vec::new();
            for row in rows {
                tags.push(row?);
            }
            Ok(tags)
        })
    }

    pub fn add_tag_to_note(&self, note_id: &str, raw_tag: &str) -> AppResult<Note> {
        let name = normalize_tag_name(raw_tag)?;
        let key = self.vault_key().cloned();
        self.with_conn(|conn| {
            let _ = fetch_note_by_id_with_key(conn, note_id, key.as_ref())?;
            let tx = conn.transaction()?;
            let existing_id: Option<String> = tx
                .query_row(
                    "SELECT id FROM tags WHERE name = ?1",
                    params![name],
                    |row| row.get(0),
                )
                .optional()?;

            let tag_id = match existing_id {
                Some(id) => id,
                None => {
                    let id = Uuid::new_v4().to_string();
                    tx.execute(
                        "INSERT INTO tags (id, name) VALUES (?1, ?2)",
                        params![id, name],
                    )?;
                    id
                }
            };

            tx.execute(
                "INSERT OR IGNORE INTO note_tags (note_id, tag_id) VALUES (?1, ?2)",
                params![note_id, tag_id],
            )?;
            tx.commit()?;
            fetch_note_by_id_with_key(conn, note_id, key.as_ref())
        })
    }

    pub fn remove_tag_from_note(&self, note_id: &str, raw_tag: &str) -> AppResult<Note> {
        let name = raw_tag.trim();
        let key = self.vault_key().cloned();
        self.with_conn(|conn| {
            let tx = conn.transaction()?;
            tx.execute(
                "DELETE FROM note_tags
                 WHERE note_id = ?1
                   AND tag_id IN (SELECT id FROM tags WHERE name = ?2)",
                params![note_id, name],
            )?;
            tx.execute(
                "DELETE FROM tags
                 WHERE id NOT IN (SELECT DISTINCT tag_id FROM note_tags)",
                [],
            )?;
            tx.commit()?;
            fetch_note_by_id_with_key(conn, note_id, key.as_ref())
        })
    }
}
