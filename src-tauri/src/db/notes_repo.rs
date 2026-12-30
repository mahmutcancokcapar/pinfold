use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension, Row};
use uuid::Uuid;

use crate::db::revisions_repo::maybe_snapshot_before_update;
use crate::db::Database;
use crate::domain::error::{AppResult, PinfoldError};
use crate::domain::models::{
    sanitize_color, AppSettings, CreateNoteInput, EditorMode, ListNotesFilter, Note, NoteView,
    NoteWindowState, PinSetupResult, UpdateNoteInput, UpdateSettingsInput, UpdateWindowStateInput,
};
use crate::domain::turkish::{build_fts_query, normalize_turkish};
use crate::security;
use crate::security::vault::VaultKey;

const SELECT_NOTE_COLUMNS: &str = "
    n.id, n.title, n.content_json, n.content_text, n.editor_mode, n.color,
    n.is_pinned, n.is_archived, n.is_locked, n.tasks_completed, n.tasks_total,
    n.deleted_at, n.created_at, n.updated_at,
    w.is_open, w.x, w.y, w.width, w.height, w.always_on_top, w.opacity, w.is_collapsed, w.expanded_height
";

fn map_note_row(row: &Row<'_>) -> rusqlite::Result<Note> {
    let id: String = row.get(0)?;
    let editor_mode_str: String = row.get(4)?;
    Ok(Note {
        id: id.clone(),
        title: row.get(1)?,
        content_json: row.get(2)?,
        content_text: row.get(3)?,
        editor_mode: EditorMode::from_db(&editor_mode_str),
        color: row.get(5)?,
        is_pinned: row.get::<_, i64>(6)? != 0,
        is_archived: row.get::<_, i64>(7)? != 0,
        is_locked: row.get::<_, i64>(8)? != 0,
        tasks_completed: row.get(9)?,
        tasks_total: row.get(10)?,
        tags: Vec::new(),
        deleted_at: row.get(11)?,
        created_at: row.get(12)?,
        updated_at: row.get(13)?,
        window: NoteWindowState {
            note_id: id,
            is_open: row.get::<_, i64>(14)? != 0,
            x: row.get(15)?,
            y: row.get(16)?,
            width: row.get(17)?,
            height: row.get(18)?,
            always_on_top: row.get::<_, i64>(19)? != 0,
            opacity: row.get(20)?,
            is_collapsed: row.get::<_, i64>(21)? != 0,
            expanded_height: row.get(22)?,
        },
    })
}

fn load_tags_for_note(conn: &Connection, note_id: &str) -> AppResult<Vec<String>> {
    let mut stmt = conn.prepare(
        "SELECT t.name
         FROM tags t
         JOIN note_tags nt ON nt.tag_id = t.id
         WHERE nt.note_id = ?1
         ORDER BY t.name ASC",
    )?;
    let rows = stmt.query_map(params![note_id], |row| row.get::<_, String>(0))?;
    let mut tags = Vec::new();
    for row in rows {
        tags.push(row?);
    }
    Ok(tags)
}

pub(crate) fn sync_fts_entry(
    conn: &Connection,
    note_id: &str,
    title: &str,
    content_text: &str,
    is_locked: bool,
    deleted_at: Option<&str>,
) -> AppResult<()> {
    conn.execute("DELETE FROM notes_fts WHERE note_id = ?1", params![note_id])?;
    if !is_locked && deleted_at.is_none() {
        let title_norm = normalize_turkish(title);
        let body_norm = normalize_turkish(content_text);
        conn.execute(
            "INSERT INTO notes_fts (note_id, title_norm, body_norm) VALUES (?1, ?2, ?3)",
            params![note_id, title_norm, body_norm],
        )?;
    }
    Ok(())
}

pub(crate) fn decrypt_note_fields(note: &mut Note, key: Option<&VaultKey>) -> AppResult<()> {
    if let Some(k) = key {
        note.title = k.decrypt_string(&note.title)?;
        note.content_json = k.decrypt_string(&note.content_json)?;
        note.content_text = k.decrypt_string(&note.content_text)?;
    }
    Ok(())
}

pub(crate) fn fetch_note_by_id_with_key(
    conn: &Connection,
    id: &str,
    key: Option<&VaultKey>,
) -> AppResult<Note> {
    let sql = format!(
        "SELECT {} FROM notes n JOIN note_windows w ON w.note_id = n.id WHERE n.id = ?1",
        SELECT_NOTE_COLUMNS
    );
    let mut note = conn
        .query_row(&sql, params![id], map_note_row)
        .optional()?
        .ok_or_else(|| PinfoldError::NotFound(id.to_string()))?;
    decrypt_note_fields(&mut note, key)?;
    note.tags = load_tags_for_note(conn, &note.id)?;
    Ok(note)
}

pub(crate) fn fetch_note_by_id(conn: &Connection, id: &str) -> AppResult<Note> {
    fetch_note_by_id_with_key(conn, id, None)
}

fn count_tasks_in_tiptap_json(raw: &str) -> (i64, i64) {
    if raw.trim().is_empty() {
        return (0, 0);
    }
    let Ok(val) = serde_json::from_str::<serde_json::Value>(raw) else {
        return (0, 0);
    };
    fn visit(node: &serde_json::Value, completed: &mut i64, total: &mut i64) {
        if node.get("type").and_then(|v| v.as_str()) == Some("taskItem") {
            *total += 1;
            if node
                .get("attrs")
                .and_then(|a| a.get("checked"))
                .and_then(|c| c.as_bool())
                == Some(true)
            {
                *completed += 1;
            }
        }
        if let Some(children) = node.get("content").and_then(|c| c.as_array()) {
            for child in children {
                visit(child, completed, total);
            }
        }
    }
    let mut completed = 0;
    let mut total = 0;
    visit(&val, &mut completed, &mut total);
    (completed, total)
}

impl Database {
    pub fn create_note(&self, input: CreateNoteInput) -> AppResult<Note> {
        let settings = self.get_settings()?;
        let id = Uuid::new_v4().to_string();
        let now = Utc::now().to_rfc3339();
        let title = input.title.unwrap_or_default();
        let content_json = input.content_json.unwrap_or_default();
        let content_text = input.content_text.unwrap_or_default();
        let (tasks_completed, tasks_total) = count_tasks_in_tiptap_json(&content_json);
        let stored_title = self.encrypt_field(&title)?;
        let stored_json = self.encrypt_field(&content_json)?;
        let stored_text = self.encrypt_field(&content_text)?;
        let search_text = if self.vault_key().is_some() {
            String::new()
        } else {
            normalize_turkish(&format!("{} {}", title, content_text))
        };
        let editor_mode = input.editor_mode.unwrap_or(EditorMode::Rich);
        let color = sanitize_color(input.color.as_deref().unwrap_or(&settings.default_color));
        let is_open = i64::from(input.open_window.unwrap_or(true));
        let key = self.vault_key().cloned();

        self.with_conn(|conn| {
            let tx = conn.transaction()?;
            tx.execute(
                "INSERT INTO notes (
                    id, title, content_json, content_text, search_text, editor_mode, color,
                    is_pinned, is_archived, is_locked, tasks_completed, tasks_total,
                    deleted_at, created_at, updated_at
                ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 0, 0, 0, ?8, ?9, NULL, ?10, ?11)",
                params![
                    id,
                    stored_title,
                    stored_json,
                    stored_text,
                    search_text,
                    editor_mode.as_str(),
                    color,
                    tasks_completed,
                    tasks_total,
                    now,
                    now
                ],
            )?;
            tx.execute(
                "INSERT INTO note_windows (
                    note_id, is_open, width, height, always_on_top, opacity, is_collapsed
                ) VALUES (?1, ?2, 340, 380, 0, ?3, 0)",
                params![id, is_open, settings.default_opacity.clamp(0.45, 1.0)],
            )?;
            sync_fts_entry(&tx, &id, &title, &content_text, false, None)?;
            tx.commit()?;
            fetch_note_by_id_with_key(conn, &id, key.as_ref())
        })
    }

    pub fn get_note(&self, id: &str) -> AppResult<Note> {
        let key = self.vault_key().cloned();
        self.with_conn(|conn| fetch_note_by_id_with_key(conn, id, key.as_ref()))
    }

    pub fn list_notes(&self, filter: ListNotesFilter) -> AppResult<Vec<Note>> {
        let key = self.vault_key().cloned();
        self.with_conn(|conn| {
            let fts_query = filter.query.as_deref().and_then(build_fts_query);
            let mut sql = String::from("SELECT ");
            sql.push_str(SELECT_NOTE_COLUMNS);
            sql.push_str(" FROM notes n JOIN note_windows w ON w.note_id = n.id ");

            let mut conditions: Vec<String> = Vec::new();
            let mut bound: Vec<String> = Vec::new();

            if let Some(fts) = fts_query {
                sql.push_str("JOIN notes_fts f ON f.note_id = n.id ");
                bound.push(fts);
                conditions.push(format!("notes_fts MATCH ?{}", bound.len()));
            }

            if let Some(tag) = filter.tag.filter(|t| !t.trim().is_empty()) {
                sql.push_str("JOIN note_tags nt ON nt.note_id = n.id JOIN tags t ON t.id = nt.tag_id ");
                bound.push(tag.trim().to_string());
                conditions.push(format!("t.name = ?{}", bound.len()));
            }

            match filter.view {
                NoteView::Active => {
                    conditions.push("n.deleted_at IS NULL AND n.is_archived = 0".to_string());
                }
                NoteView::Archived => {
                    conditions.push("n.deleted_at IS NULL AND n.is_archived = 1".to_string());
                }
                NoteView::Trash => {
                    conditions.push("n.deleted_at IS NOT NULL".to_string());
                }
            }

            if let Some(color) = filter.color.filter(|c| !c.trim().is_empty()) {
                bound.push(sanitize_color(&color));
                conditions.push(format!("n.color = ?{}", bound.len()));
            }

            if !conditions.is_empty() {
                sql.push_str("WHERE ");
                sql.push_str(&conditions.join(" AND "));
                sql.push(' ');
            }

            sql.push_str("ORDER BY n.is_pinned DESC, n.updated_at DESC");

            let mut stmt = conn.prepare(&sql)?;
            let rows = stmt.query_map(rusqlite::params_from_iter(bound.iter()), map_note_row)?;

            let mut notes = Vec::new();
            for row in rows {
                let mut note = row?;
                decrypt_note_fields(&mut note, key.as_ref())?;
                note.tags = load_tags_for_note(conn, &note.id)?;
                notes.push(note);
            }
            Ok(notes)
        })
    }

    pub fn update_note(&self, input: UpdateNoteInput) -> AppResult<Note> {
        let key = self.vault_key().cloned();
        self.with_conn(|conn| {
            let existing = fetch_note_by_id_with_key(conn, &input.id, key.as_ref())?;
            let title = input.title.unwrap_or_else(|| existing.title.clone());
            let content_json = input
                .content_json
                .unwrap_or_else(|| existing.content_json.clone());
            let content_text = input
                .content_text
                .unwrap_or_else(|| existing.content_text.clone());
            let editor_mode = input.editor_mode.unwrap_or(existing.editor_mode);
            let color = input
                .color
                .map(|c| sanitize_color(&c))
                .unwrap_or_else(|| existing.color.clone());
            let is_pinned = input.is_pinned.unwrap_or(existing.is_pinned);
            let tasks_completed = input.tasks_completed.unwrap_or(existing.tasks_completed).max(0);
            let tasks_total = input
                .tasks_total
                .unwrap_or(existing.tasks_total)
                .max(tasks_completed);

            let stored_title = match &key {
                Some(k) => k.encrypt_string(&title)?,
                None => title.clone(),
            };
            let stored_json = match &key {
                Some(k) => k.encrypt_string(&content_json)?,
                None => content_json.clone(),
            };
            let stored_text = match &key {
                Some(k) => k.encrypt_string(&content_text)?,
                None => content_text.clone(),
            };
            let search_text = if key.is_some() {
                String::new()
            } else {
                normalize_turkish(&format!("{} {}", title, content_text))
            };
            let now = Utc::now().to_rfc3339();

            let tx = conn.transaction()?;
            maybe_snapshot_before_update(&tx, &existing, &title, &content_text, key.as_ref())?;
            tx.execute(
                "UPDATE notes SET
                    title = ?1,
                    content_json = ?2,
                    content_text = ?3,
                    search_text = ?4,
                    editor_mode = ?5,
                    color = ?6,
                    is_pinned = ?7,
                    tasks_completed = ?8,
                    tasks_total = ?9,
                    updated_at = ?10
                 WHERE id = ?11",
                params![
                    stored_title,
                    stored_json,
                    stored_text,
                    search_text,
                    editor_mode.as_str(),
                    color,
                    i64::from(is_pinned),
                    tasks_completed,
                    tasks_total,
                    now,
                    input.id
                ],
            )?;
            sync_fts_entry(
                &tx,
                &input.id,
                &title,
                &content_text,
                existing.is_locked,
                existing.deleted_at.as_deref(),
            )?;
            tx.commit()?;
            fetch_note_by_id_with_key(conn, &input.id, key.as_ref())
        })
    }

    pub fn set_archived(&self, id: &str, archived: bool) -> AppResult<Note> {
        let key = self.vault_key().cloned();
        self.with_conn(|conn| {
            let existing = fetch_note_by_id_with_key(conn, id, key.as_ref())?;
            let now = Utc::now().to_rfc3339();
            let tx = conn.transaction()?;
            tx.execute(
                "UPDATE notes SET is_archived = ?1, updated_at = ?2 WHERE id = ?3",
                params![i64::from(archived), now, id],
            )?;
            if archived {
                tx.execute(
                    "UPDATE note_windows SET is_open = 0 WHERE note_id = ?1",
                    params![id],
                )?;
            }
            sync_fts_entry(
                &tx,
                id,
                &existing.title,
                &existing.content_text,
                existing.is_locked,
                existing.deleted_at.as_deref(),
            )?;
            tx.commit()?;
            fetch_note_by_id_with_key(conn, id, key.as_ref())
        })
    }

    pub fn move_to_trash(&self, id: &str) -> AppResult<Note> {
        let key = self.vault_key().cloned();
        self.with_conn(|conn| {
            let existing = fetch_note_by_id_with_key(conn, id, key.as_ref())?;
            let now = Utc::now().to_rfc3339();
            let tx = conn.transaction()?;
            tx.execute(
                "UPDATE notes SET deleted_at = ?1, updated_at = ?1 WHERE id = ?2",
                params![now, id],
            )?;
            tx.execute(
                "UPDATE note_windows SET is_open = 0 WHERE note_id = ?1",
                params![id],
            )?;
            sync_fts_entry(
                &tx,
                id,
                &existing.title,
                &existing.content_text,
                existing.is_locked,
                Some(&now),
            )?;
            tx.commit()?;
            fetch_note_by_id_with_key(conn, id, key.as_ref())
        })
    }

    pub fn restore_from_trash(&self, id: &str) -> AppResult<Note> {
        let key = self.vault_key().cloned();
        self.with_conn(|conn| {
            let existing = fetch_note_by_id_with_key(conn, id, key.as_ref())?;
            let now = Utc::now().to_rfc3339();
            let tx = conn.transaction()?;
            tx.execute(
                "UPDATE notes SET deleted_at = NULL, is_archived = 0, updated_at = ?1 WHERE id = ?2",
                params![now, id],
            )?;
            sync_fts_entry(
                &tx,
                id,
                &existing.title,
                &existing.content_text,
                existing.is_locked,
                None,
            )?;
            tx.commit()?;
            fetch_note_by_id_with_key(conn, id, key.as_ref())
        })
    }

    pub fn delete_permanently(&self, id: &str) -> AppResult<()> {
        self.with_conn(|conn| {
            let tx = conn.transaction()?;
            tx.execute("DELETE FROM notes_fts WHERE note_id = ?1", params![id])?;
            let affected = tx.execute("DELETE FROM notes WHERE id = ?1", params![id])?;
            tx.commit()?;
            if affected == 0 {
                return Err(PinfoldError::NotFound(id.to_string()));
            }
            Ok(())
        })
    }

    pub fn empty_trash(&self) -> AppResult<usize> {
        self.with_conn(|conn| {
            let tx = conn.transaction()?;
            tx.execute(
                "DELETE FROM notes_fts WHERE note_id IN (SELECT id FROM notes WHERE deleted_at IS NOT NULL)",
                [],
            )?;
            let removed = tx.execute("DELETE FROM notes WHERE deleted_at IS NOT NULL", [])?;
            tx.commit()?;
            Ok(removed)
        })
    }

    pub fn update_window_state(&self, input: UpdateWindowStateInput) -> AppResult<Note> {
        let key = self.vault_key().cloned();
        self.with_conn(|conn| {
            let existing = fetch_note_by_id_with_key(conn, &input.note_id, key.as_ref())?;
            let w = existing.window;
            let is_open = input.is_open.unwrap_or(w.is_open);
            let x = input.x.or(w.x);
            let y = input.y.or(w.y);
            let width = input.width.unwrap_or(w.width).clamp(240, 1400);
            let height = input.height.unwrap_or(w.height).clamp(36, 1200);
            let always_on_top = input.always_on_top.unwrap_or(w.always_on_top);
            let opacity = input.opacity.unwrap_or(w.opacity).clamp(0.45, 1.0);
            let is_collapsed = input.is_collapsed.unwrap_or(w.is_collapsed);
            let expanded_height = input.expanded_height.or(w.expanded_height);

            conn.execute(
                "UPDATE note_windows SET
                    is_open = ?1,
                    x = ?2,
                    y = ?3,
                    width = ?4,
                    height = ?5,
                    always_on_top = ?6,
                    opacity = ?7,
                    is_collapsed = ?8,
                    expanded_height = ?9
                 WHERE note_id = ?10",
                params![
                    i64::from(is_open),
                    x,
                    y,
                    width,
                    height,
                    i64::from(always_on_top),
                    opacity,
                    i64::from(is_collapsed),
                    expanded_height,
                    input.note_id
                ],
            )?;
            fetch_note_by_id_with_key(conn, &input.note_id, key.as_ref())
        })
    }

    pub fn list_open_window_notes(&self) -> AppResult<Vec<Note>> {
        let key = self.vault_key().cloned();
        self.with_conn(|conn| {
            let sql = format!(
                "SELECT {} FROM notes n
                 JOIN note_windows w ON w.note_id = n.id
                 WHERE w.is_open = 1 AND n.deleted_at IS NULL AND n.is_archived = 0
                 ORDER BY n.updated_at ASC",
                SELECT_NOTE_COLUMNS
            );
            let mut stmt = conn.prepare(&sql)?;
            let rows = stmt.query_map([], map_note_row)?;
            let mut notes = Vec::new();
            for row in rows {
                let mut note = row?;
                decrypt_note_fields(&mut note, key.as_ref())?;
                note.tags = load_tags_for_note(conn, &note.id)?;
                notes.push(note);
            }
            Ok(notes)
        })
    }

    pub fn get_settings(&self) -> AppResult<AppSettings> {
        self.with_conn(|conn| {
            let mut settings = AppSettings::default();
            let mut stmt = conn.prepare("SELECT key, value FROM app_settings")?;
            let rows = stmt.query_map([], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
            })?;

            for entry in rows {
                let (key, value) = entry?;
                match key.as_str() {
                    "theme" if matches!(value.as_str(), "light" | "dark" | "system") => {
                        settings.theme = value;
                    }
                    "default_color" => {
                        settings.default_color = sanitize_color(&value);
                    }
                    "restore_open_notes" => {
                        settings.restore_open_notes = value == "true";
                    }
                    "auto_check_updates" => {
                        settings.auto_check_updates = value == "true";
                    }
                    "hub_layout" if matches!(value.as_str(), "grid" | "list") => {
                        settings.hub_layout = value;
                    }
                    "quick_capture_shortcut" if !value.trim().is_empty() => {
                        settings.quick_capture_shortcut = value;
                    }
                    "screenshot_shortcut" if !value.trim().is_empty() => {
                        settings.screenshot_shortcut = value;
                    }
                    "clipboard_shortcut" if !value.trim().is_empty() => {
                        settings.clipboard_shortcut = value;
                    }
                    "hub_shortcut" if !value.trim().is_empty() => {
                        settings.hub_shortcut = value;
                    }
                    "gather_shortcut" if !value.trim().is_empty() => {
                        settings.gather_shortcut = value;
                    }
                    "launch_on_startup" => {
                        settings.launch_on_startup = value == "true";
                    }
                    "minimize_to_tray" => {
                        settings.minimize_to_tray = value == "true";
                    }
                    "pin_hash" if !value.trim().is_empty() => {
                        settings.has_pin = true;
                    }
                    "auto_lock_minutes" => {
                        if let Ok(mins) = value.parse::<i32>() {
                            settings.auto_lock_minutes = mins.clamp(1, 60);
                        }
                    }
                    "default_opacity" => {
                        if let Ok(op) = value.parse::<f64>() {
                            settings.default_opacity = op.clamp(0.45, 1.0);
                        }
                    }
                    "reminder_sound_enabled" => {
                        settings.reminder_sound_enabled = value == "true";
                    }
                    _ => {}
                }
            }
            Ok(settings)
        })
    }

    pub fn update_settings(&self, input: UpdateSettingsInput) -> AppResult<AppSettings> {
        self.with_conn(|conn| {
            let tx = conn.transaction()?;
            if let Some(theme) = input.theme.filter(|t| matches!(t.as_str(), "light" | "dark" | "system")) {
                tx.execute(
                    "INSERT OR REPLACE INTO app_settings (key, value) VALUES ('theme', ?1)",
                    params![theme],
                )?;
            }
            if let Some(color) = input.default_color {
                tx.execute(
                    "INSERT OR REPLACE INTO app_settings (key, value) VALUES ('default_color', ?1)",
                    params![sanitize_color(&color)],
                )?;
            }
            if let Some(restore) = input.restore_open_notes {
                tx.execute(
                    "INSERT OR REPLACE INTO app_settings (key, value) VALUES ('restore_open_notes', ?1)",
                    params![if restore { "true" } else { "false" }],
                )?;
            }
            if let Some(auto_updates) = input.auto_check_updates {
                tx.execute(
                    "INSERT OR REPLACE INTO app_settings (key, value) VALUES ('auto_check_updates', ?1)",
                    params![if auto_updates { "true" } else { "false" }],
                )?;
            }
            if let Some(layout) = input.hub_layout.filter(|l| matches!(l.as_str(), "grid" | "list")) {
                tx.execute(
                    "INSERT OR REPLACE INTO app_settings (key, value) VALUES ('hub_layout', ?1)",
                    params![layout],
                )?;
            }
            if let Some(shortcut) = input.quick_capture_shortcut.filter(|s| !s.trim().is_empty()) {
                tx.execute(
                    "INSERT OR REPLACE INTO app_settings (key, value) VALUES ('quick_capture_shortcut', ?1)",
                    params![shortcut.trim()],
                )?;
            }
            if let Some(shortcut) = input.screenshot_shortcut.filter(|s| !s.trim().is_empty()) {
                tx.execute(
                    "INSERT OR REPLACE INTO app_settings (key, value) VALUES ('screenshot_shortcut', ?1)",
                    params![shortcut.trim()],
                )?;
            }
            if let Some(shortcut) = input.clipboard_shortcut.filter(|s| !s.trim().is_empty()) {
                tx.execute(
                    "INSERT OR REPLACE INTO app_settings (key, value) VALUES ('clipboard_shortcut', ?1)",
                    params![shortcut.trim()],
                )?;
            }
            if let Some(shortcut) = input.hub_shortcut.filter(|s| !s.trim().is_empty()) {
                tx.execute(
                    "INSERT OR REPLACE INTO app_settings (key, value) VALUES ('hub_shortcut', ?1)",
                    params![shortcut.trim()],
                )?;
            }
            if let Some(shortcut) = input.gather_shortcut.filter(|s| !s.trim().is_empty()) {
                tx.execute(
                    "INSERT OR REPLACE INTO app_settings (key, value) VALUES ('gather_shortcut', ?1)",
                    params![shortcut.trim()],
                )?;
            }
            if let Some(launch) = input.launch_on_startup {
                tx.execute(
                    "INSERT OR REPLACE INTO app_settings (key, value) VALUES ('launch_on_startup', ?1)",
                    params![if launch { "true" } else { "false" }],
                )?;
            }
            if let Some(tray) = input.minimize_to_tray {
                tx.execute(
                    "INSERT OR REPLACE INTO app_settings (key, value) VALUES ('minimize_to_tray', ?1)",
                    params![if tray { "true" } else { "false" }],
                )?;
            }
            if let Some(mins) = input.auto_lock_minutes {
                tx.execute(
                    "INSERT OR REPLACE INTO app_settings (key, value) VALUES ('auto_lock_minutes', ?1)",
                    params![mins.clamp(1, 60).to_string()],
                )?;
            }
            if let Some(opacity) = input.default_opacity {
                tx.execute(
                    "INSERT OR REPLACE INTO app_settings (key, value) VALUES ('default_opacity', ?1)",
                    params![format!("{:.2}", opacity.clamp(0.45, 1.0))],
                )?;
            }
            if let Some(sound) = input.reminder_sound_enabled {
                tx.execute(
                    "INSERT OR REPLACE INTO app_settings (key, value) VALUES ('reminder_sound_enabled', ?1)",
                    params![if sound { "true" } else { "false" }],
                )?;
            }
            tx.commit()?;
            Ok(())
        })?;
        self.get_settings()
    }

    pub fn setup_pin(&self, pin: &str) -> AppResult<PinSetupResult> {
        security::validate_pin(pin)?;
        let pin_hash = security::hash_secret(pin)?;
        let recovery_code = security::generate_recovery_code();
        let recovery_hash = security::hash_secret(&recovery_code)?;

        self.with_conn(|conn| {
            let tx = conn.transaction()?;
            tx.execute(
                "INSERT OR REPLACE INTO app_settings (key, value) VALUES ('pin_hash', ?1)",
                params![pin_hash],
            )?;
            tx.execute(
                "INSERT OR REPLACE INTO app_settings (key, value) VALUES ('recovery_code_hash', ?1)",
                params![recovery_hash],
            )?;
            tx.commit()?;
            Ok(())
        })?;

        Ok(PinSetupResult { recovery_code })
    }

    pub fn verify_pin(&self, pin: &str) -> AppResult<bool> {
        self.with_conn(|conn| {
            let stored: Option<String> = conn
                .query_row(
                    "SELECT value FROM app_settings WHERE key = 'pin_hash'",
                    [],
                    |row| row.get(0),
                )
                .optional()?;
            Ok(stored.is_some_and(|hash| security::verify_secret(pin, &hash)))
        })
    }

    pub fn change_pin(&self, current_pin: &str, new_pin: &str) -> AppResult<PinSetupResult> {
        if !self.verify_pin(current_pin)? {
            return Err(PinfoldError::Security("Mevcut PIN hatalı.".to_string()));
        }
        self.setup_pin(new_pin)
    }

    pub fn reset_pin_with_recovery(
        &self,
        recovery_code: &str,
        new_pin: &str,
    ) -> AppResult<PinSetupResult> {
        let valid = self.with_conn(|conn| {
            let stored: Option<String> = conn
                .query_row(
                    "SELECT value FROM app_settings WHERE key = 'recovery_code_hash'",
                    [],
                    |row| row.get(0),
                )
                .optional()?;
            Ok(stored.is_some_and(|hash| {
                security::verify_secret(&recovery_code.to_ascii_uppercase(), &hash)
            }))
        })?;

        if !valid {
            return Err(PinfoldError::Security("Kurtarma kodu geçersiz.".to_string()));
        }
        self.setup_pin(new_pin)
    }

    pub fn set_note_locked(&self, note_id: &str, locked: bool) -> AppResult<Note> {
        let settings = self.get_settings()?;
        if locked && !settings.has_pin {
            return Err(PinfoldError::Security(
                "Not kilitlemek için önce Ayarlar'dan bir PIN oluşturmalısın.".to_string(),
            ));
        }

        let key = self.vault_key().cloned();
        self.with_conn(|conn| {
            let existing = fetch_note_by_id_with_key(conn, note_id, key.as_ref())?;
            let now = Utc::now().to_rfc3339();
            let tx = conn.transaction()?;
            tx.execute(
                "UPDATE notes SET is_locked = ?1, updated_at = ?2 WHERE id = ?3",
                params![i64::from(locked), now, note_id],
            )?;
            sync_fts_entry(
                &tx,
                note_id,
                &existing.title,
                &existing.content_text,
                locked,
                existing.deleted_at.as_deref(),
            )?;
            tx.commit()?;
            fetch_note_by_id_with_key(conn, note_id, key.as_ref())
        })
    }
}

#[cfg(test)]
mod tests {
    use tempfile::tempdir;

    use super::*;

    #[test]
    fn crud_turkish_search_and_trash_lifecycle() {
        let dir = tempdir().expect("tempdir");
        let db = Database::open(dir.path()).expect("db open");

        let note = db
            .create_note(CreateNoteInput {
                title: Some("İstanbul Toplantı Notu".to_string()),
                content_text: Some("Iğdır şubesi için çağrı planı".to_string()),
                color: Some("sage".to_string()),
                ..Default::default()
            })
            .expect("create note");

        assert_eq!(note.color, "sage");
        assert!(note.window.is_open);

        let hits = db
            .list_notes(ListNotesFilter {
                view: NoteView::Active,
                query: Some("igdir cagri".to_string()),
                color: None,
                tag: None,
            })
            .expect("search");
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].id, note.id);

        let trashed = db.move_to_trash(&note.id).expect("trash");
        assert!(trashed.deleted_at.is_some());
        assert!(!trashed.window.is_open);

        let active_after_trash = db
            .list_notes(ListNotesFilter {
                view: NoteView::Active,
                query: Some("istanbul".to_string()),
                color: None,
                tag: None,
            })
            .expect("search after trash");
        assert!(active_after_trash.is_empty());

        let restored = db.restore_from_trash(&note.id).expect("restore");
        assert!(restored.deleted_at.is_none());

        let hits_after_restore = db
            .list_notes(ListNotesFilter {
                view: NoteView::Active,
                query: Some("ISTANBUL".to_string()),
                color: None,
                tag: None,
            })
            .expect("search after restore");
        assert_eq!(hits_after_restore.len(), 1);
    }

    #[test]
    fn locked_note_is_excluded_from_fts_index() {
        let dir = tempdir().expect("tempdir");
        let db = Database::open(dir.path()).expect("db open");

        let note = db
            .create_note(CreateNoteInput {
                title: Some("Gizli PIN".to_string()),
                content_text: Some("gizli kasa kodu".to_string()),
                ..Default::default()
            })
            .expect("create");

        db.with_conn(|conn| {
            conn.execute("UPDATE notes SET is_locked = 1 WHERE id = ?1", params![note.id])?;
            sync_fts_entry(conn, &note.id, "Gizli PIN", "gizli kasa kodu", true, None)?;
            Ok(())
        })
        .expect("lock");

        let hits = db
            .list_notes(ListNotesFilter {
                view: NoteView::Active,
                query: Some("kasa".to_string()),
                color: None,
                tag: None,
            })
            .expect("search");
        assert!(hits.is_empty());
    }

    #[test]
    fn snapshots_large_delete_and_restores_preserving_current_state() {
        let dir = tempdir().expect("tempdir");
        let db = Database::open(dir.path()).expect("db open");

        let long_text = "Pinfold sürüm geçmişi için yeterince uzun bir deneme metni yazıyoruz ki büyük silme tetiklensin.";
        let note = db
            .create_note(CreateNoteInput {
                title: Some("Taslak".to_string()),
                content_text: Some(long_text.to_string()),
                ..Default::default()
            })
            .expect("create");

        db.update_note(UpdateNoteInput {
            id: note.id.clone(),
            content_text: Some("Kısa".to_string()),
            ..Default::default()
        })
        .expect("large delete update");

        let revisions = db.list_revisions(&note.id).expect("list revisions");
        assert_eq!(revisions.len(), 1);
        assert_eq!(revisions[0].reason, "large_delete");
        assert_eq!(revisions[0].content_text, long_text);

        let restored = db
            .restore_revision(&note.id, &revisions[0].id)
            .expect("restore");
        assert_eq!(restored.content_text, long_text);

        let revisions_after = db.list_revisions(&note.id).expect("list after restore");
        assert_eq!(revisions_after.len(), 2);
        assert_eq!(revisions_after[0].reason, "before_restore");
    }

    #[test]
    fn tags_filtering_and_attachment_deduplication() {
        let dir = tempdir().expect("tempdir");
        let db = Database::open(dir.path()).expect("db open");

        let note = db
            .create_note(CreateNoteInput {
                title: Some("Tasarım".to_string()),
                ..Default::default()
            })
            .expect("create");

        let tagged = db.add_tag_to_note(&note.id, "#ui").expect("add tag");
        assert_eq!(tagged.tags, vec!["ui"]);

        let filtered = db
            .list_notes(ListNotesFilter {
                view: NoteView::Active,
                query: None,
                color: None,
                tag: Some("ui".to_string()),
            })
            .expect("filter by tag");
        assert_eq!(filtered.len(), 1);

        let png_bytes = b"\x89PNG\r\n\x1a\nfake-image-payload";
        let first = db
            .save_attachment(&note.id, "image/png", png_bytes)
            .expect("save 1");
        let second = db
            .save_attachment(&note.id, "image/png", png_bytes)
            .expect("save 2");
        assert_eq!(first.id, second.id);
        assert_eq!(first.sha256, second.sha256);
    }

    #[test]
    fn creates_valid_backup_file() {
        let dir = tempdir().expect("tempdir");
        let db = Database::open(dir.path()).expect("db open");
        db.create_note(CreateNoteInput {
            title: Some("Yedek testi".to_string()),
            ..Default::default()
        })
        .expect("create");

        let backup_path = db.create_backup("manual").expect("backup");
        assert!(backup_path.exists());
    }
}
