use chrono::{DateTime, Duration, Utc};
use rusqlite::{params, Connection, OptionalExtension};
use uuid::Uuid;

use crate::db::notes_repo::{fetch_note_by_id_with_key, sync_fts_entry};
use crate::db::Database;
use crate::domain::error::{AppResult, PinfoldError};
use crate::domain::models::{EditorMode, Note, NoteRevision};
use crate::domain::turkish::normalize_turkish;
use crate::security::vault::VaultKey;

const MAX_REVISIONS_PER_NOTE: i64 = 50;
const MIN_INTERVAL_MINUTES: i64 = 5;

fn insert_revision_row(
    conn: &Connection,
    note: &Note,
    reason: &str,
    key: Option<&VaultKey>,
) -> AppResult<()> {
    let id = Uuid::new_v4().to_string();
    let now = Utc::now().to_rfc3339();
    let title = match key {
        Some(k) => k.encrypt_string(&note.title)?,
        None => note.title.clone(),
    };
    let cjson = match key {
        Some(k) => k.encrypt_string(&note.content_json)?,
        None => note.content_json.clone(),
    };
    let ctext = match key {
        Some(k) => k.encrypt_string(&note.content_text)?,
        None => note.content_text.clone(),
    };

    conn.execute(
        "INSERT INTO note_revisions (
            id, note_id, title, content_json, content_text, editor_mode, reason, created_at
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![
            id,
            note.id,
            title,
            cjson,
            ctext,
            note.editor_mode.as_str(),
            reason,
            now
        ],
    )?;

    conn.execute(
        "DELETE FROM note_revisions
         WHERE note_id = ?1
           AND id NOT IN (
               SELECT id FROM note_revisions
               WHERE note_id = ?1
               ORDER BY created_at DESC
               LIMIT ?2
           )",
        params![note.id, MAX_REVISIONS_PER_NOTE],
    )?;
    Ok(())
}

pub(crate) fn maybe_snapshot_before_update(
    conn: &Connection,
    existing: &Note,
    new_title: &str,
    new_content_text: &str,
    key: Option<&VaultKey>,
) -> AppResult<()> {
    let content_changed = existing.title != new_title || existing.content_text != new_content_text;
    if !content_changed {
        return Ok(());
    }

    let old_len = existing.content_text.chars().count();
    let new_len = new_content_text.chars().count();
    if old_len >= 40 && new_len < old_len {
        let removed = old_len - new_len;
        if removed >= 40 && removed * 100 >= old_len * 30 {
            return insert_revision_row(conn, existing, "large_delete", key);
        }
    }

    if old_len < 10 && existing.title.trim().is_empty() {
        return Ok(());
    }

    let latest_created: Option<String> = conn
        .query_row(
            "SELECT created_at FROM note_revisions
             WHERE note_id = ?1
             ORDER BY created_at DESC
             LIMIT 1",
            params![existing.id],
            |row| row.get(0),
        )
        .optional()?;

    let should_snapshot = match latest_created {
        None => true,
        Some(ts) => DateTime::parse_from_rfc3339(&ts)
            .map(|dt| Utc::now() - dt.with_timezone(&Utc) >= Duration::minutes(MIN_INTERVAL_MINUTES))
            .unwrap_or(true),
    };

    if should_snapshot {
        insert_revision_row(conn, existing, "interval", key)?;
    }

    Ok(())
}

impl Database {
    pub fn list_revisions(&self, note_id: &str) -> AppResult<Vec<NoteRevision>> {
        let key = self.vault_key().cloned();
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, note_id, title, content_json, content_text, editor_mode, reason, created_at
                 FROM note_revisions
                 WHERE note_id = ?1
                 ORDER BY created_at DESC",
            )?;
            let rows = stmt.query_map(params![note_id], |row| {
                let mode_str: String = row.get(5)?;
                Ok(NoteRevision {
                    id: row.get(0)?,
                    note_id: row.get(1)?,
                    title: row.get(2)?,
                    content_json: row.get(3)?,
                    content_text: row.get(4)?,
                    editor_mode: EditorMode::from_db(&mode_str),
                    reason: row.get(6)?,
                    created_at: row.get(7)?,
                })
            })?;

            let mut revisions = Vec::new();
            for row in rows {
                let mut rev = row?;
                if let Some(k) = &key {
                    rev.title = k.decrypt_string(&rev.title)?;
                    rev.content_json = k.decrypt_string(&rev.content_json)?;
                    rev.content_text = k.decrypt_string(&rev.content_text)?;
                }
                revisions.push(rev);
            }
            Ok(revisions)
        })
    }

    pub fn restore_revision(&self, note_id: &str, revision_id: &str) -> AppResult<Note> {
        let key = self.vault_key().cloned();
        self.with_conn(|conn| {
            let current = fetch_note_by_id_with_key(conn, note_id, key.as_ref())?;
            let mut revision: NoteRevision = conn
                .query_row(
                    "SELECT id, note_id, title, content_json, content_text, editor_mode, reason, created_at
                     FROM note_revisions
                     WHERE id = ?1 AND note_id = ?2",
                    params![revision_id, note_id],
                    |row| {
                        let mode_str: String = row.get(5)?;
                        Ok(NoteRevision {
                            id: row.get(0)?,
                            note_id: row.get(1)?,
                            title: row.get(2)?,
                            content_json: row.get(3)?,
                            content_text: row.get(4)?,
                            editor_mode: EditorMode::from_db(&mode_str),
                            reason: row.get(6)?,
                            created_at: row.get(7)?,
                        })
                    },
                )
                .optional()?
                .ok_or_else(|| PinfoldError::NotFound(revision_id.to_string()))?;

            if let Some(k) = &key {
                revision.title = k.decrypt_string(&revision.title)?;
                revision.content_json = k.decrypt_string(&revision.content_json)?;
                revision.content_text = k.decrypt_string(&revision.content_text)?;
            }

            let stored_title = match &key {
                Some(k) => k.encrypt_string(&revision.title)?,
                None => revision.title.clone(),
            };
            let stored_json = match &key {
                Some(k) => k.encrypt_string(&revision.content_json)?,
                None => revision.content_json.clone(),
            };
            let stored_text = match &key {
                Some(k) => k.encrypt_string(&revision.content_text)?,
                None => revision.content_text.clone(),
            };

            let now = Utc::now().to_rfc3339();
            let search_text = if key.is_some() {
                String::new()
            } else {
                normalize_turkish(&format!("{} {}", revision.title, revision.content_text))
            };

            let tx = conn.transaction()?;
            insert_revision_row(&tx, &current, "before_restore", key.as_ref())?;
            tx.execute(
                "UPDATE notes SET
                    title = ?1,
                    content_json = ?2,
                    content_text = ?3,
                    search_text = ?4,
                    editor_mode = ?5,
                    updated_at = ?6
                 WHERE id = ?7",
                params![
                    stored_title,
                    stored_json,
                    stored_text,
                    search_text,
                    revision.editor_mode.as_str(),
                    now,
                    note_id
                ],
            )?;
            sync_fts_entry(
                &tx,
                note_id,
                &revision.title,
                &revision.content_text,
                current.is_locked,
                current.deleted_at.as_deref(),
            )?;
            tx.commit()?;

            fetch_note_by_id_with_key(conn, note_id, key.as_ref())
        })
    }
}
