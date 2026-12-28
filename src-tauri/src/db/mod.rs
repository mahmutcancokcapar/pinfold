pub mod attachments_repo;
pub mod clipboard_repo;
pub mod migrations;
pub mod notes_repo;
pub mod reminders_repo;
pub mod revisions_repo;
pub mod tags_repo;

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use chrono::Utc;
use rusqlite::{params, Connection};

use crate::db::notes_repo::sync_fts_entry;
use crate::domain::error::{AppResult, PinfoldError};
use crate::security::vault::VaultKey;

fn configure_connection(conn: &Connection) -> AppResult<()> {
    conn.execute_batch(
        "PRAGMA journal_mode = WAL;
         PRAGMA synchronous = NORMAL;
         PRAGMA foreign_keys = ON;
         PRAGMA busy_timeout = 5000;",
    )?;
    Ok(())
}

pub struct Database {
    conn: Mutex<Connection>,
    db_path: PathBuf,
    backups_dir: PathBuf,
    attachments_dir: PathBuf,
    vault_key: Option<VaultKey>,
}

impl Database {
    #[cfg(test)]
    pub fn open(app_data_dir: &Path) -> AppResult<Self> {
        Self::open_internal(app_data_dir, None)
    }

    pub fn open_encrypted(app_data_dir: &Path, vault_key: VaultKey) -> AppResult<Self> {
        let db = Self::open_internal(app_data_dir, Some(vault_key))?;
        db.encrypt_legacy_plaintext_rows()?;
        db.rebuild_search_index()?;
        Ok(db)
    }

    fn open_internal(app_data_dir: &Path, vault_key: Option<VaultKey>) -> AppResult<Self> {
        fs::create_dir_all(app_data_dir)?;
        let backups_dir = app_data_dir.join("backups");
        let attachments_dir = app_data_dir.join("attachments");
        fs::create_dir_all(&backups_dir)?;
        fs::create_dir_all(&attachments_dir)?;

        let db_path = app_data_dir.join("pinfold.db");
        let conn = Connection::open(&db_path)?;
        configure_connection(&conn)?;

        let db = Self {
            conn: Mutex::new(conn),
            db_path,
            backups_dir,
            attachments_dir,
            vault_key,
        };
        db.run_migrations()?;
        Ok(db)
    }

    pub fn vault_key(&self) -> Option<&VaultKey> {
        self.vault_key.as_ref()
    }

    pub fn encrypt_field(&self, plaintext: &str) -> AppResult<String> {
        match &self.vault_key {
            Some(key) => key.encrypt_string(plaintext),
            None => Ok(plaintext.to_string()),
        }
    }

    fn encrypt_legacy_plaintext_rows(&self) -> AppResult<()> {
        let Some(key) = &self.vault_key else {
            return Ok(());
        };
        self.with_conn(|conn| {
            let mut stmt = conn.prepare("SELECT id, title, content_json, content_text FROM notes")?;
            let rows: Vec<(String, String, String, String)> = stmt
                .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))?
                .collect::<rusqlite::Result<Vec<_>>>()?;
            drop(stmt);

            let tx = conn.transaction()?;
            for (id, title, cjson, ctext) in rows {
                let needs_enc = (!title.is_empty() && !title.starts_with("enc:v1:"))
                    || (!cjson.is_empty() && !cjson.starts_with("enc:v1:"))
                    || (!ctext.is_empty() && !ctext.starts_with("enc:v1:"));
                if needs_enc {
                    let et = key.encrypt_string(&key.decrypt_string(&title)?)?;
                    let ej = key.encrypt_string(&key.decrypt_string(&cjson)?)?;
                    let ec = key.encrypt_string(&key.decrypt_string(&ctext)?)?;
                    tx.execute(
                        "UPDATE notes SET title = ?1, content_json = ?2, content_text = ?3, search_text = '' WHERE id = ?4",
                        params![et, ej, ec, id],
                    )?;
                }
            }
            tx.commit()?;
            Ok(())
        })
    }

    pub fn rebuild_search_index(&self) -> AppResult<()> {
        let key = self.vault_key.clone();
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, title, content_text, is_locked, deleted_at FROM notes",
            )?;
            let rows: Vec<(String, String, String, bool, Option<String>)> = stmt
                .query_map([], |r| {
                    Ok((
                        r.get(0)?,
                        r.get(1)?,
                        r.get(2)?,
                        r.get::<_, i64>(3)? != 0,
                        r.get(4)?,
                    ))
                })?
                .collect::<rusqlite::Result<Vec<_>>>()?;
            drop(stmt);

            let tx = conn.transaction()?;
            tx.execute("DELETE FROM notes_fts", [])?;
            for (id, raw_title, raw_body, is_locked, deleted_at) in rows {
                let title = match &key {
                    Some(k) => k.decrypt_string(&raw_title)?,
                    None => raw_title,
                };
                let body = match &key {
                    Some(k) => k.decrypt_string(&raw_body)?,
                    None => raw_body,
                };
                sync_fts_entry(&tx, &id, &title, &body, is_locked, deleted_at.as_deref())?;
            }
            tx.commit()?;
            Ok(())
        })
    }

    pub fn clear_search_index(&self) -> AppResult<()> {
        self.with_conn(|conn| {
            conn.execute_batch(
                "DELETE FROM notes_fts;
                 UPDATE notes SET search_text = '';
                 PRAGMA wal_checkpoint(TRUNCATE);",
            )?;
            Ok(())
        })
    }

    pub fn with_conn<T, F>(&self, op: F) -> AppResult<T>
    where
        F: FnOnce(&mut Connection) -> AppResult<T>,
    {
        let mut guard = self.conn.lock().map_err(|_| PinfoldError::LockPoisoned)?;
        op(&mut guard)
    }

    pub fn create_backup(&self, label: &str) -> AppResult<PathBuf> {
        let timestamp = Utc::now().format("%Y%m%d-%H%M%S");
        let sanitized_label: String = label
            .chars()
            .map(|c| if c.is_ascii_alphanumeric() || c == '-' { c } else { '_' })
            .collect();
        let target = self
            .backups_dir
            .join(format!("{}-{}.db", sanitized_label, timestamp));

        self.create_backup_to_path(&target)?;
        Ok(target)
    }

    pub fn create_backup_to_path(&self, target: &Path) -> AppResult<()> {
        if target.exists() {
            fs::remove_file(target)?;
        }
        self.with_conn(|conn| {
            let escaped = target.to_string_lossy().replace('\'', "''");
            conn.execute_batch(&format!("VACUUM INTO '{}';", escaped))?;
            Ok(())
        })
    }

    pub fn replace_from_file(&self, source_db: &Path) -> AppResult<()> {
        let mut guard = self.conn.lock().map_err(|_| PinfoldError::LockPoisoned)?;
        let temp_conn = Connection::open_in_memory()?;
        let old_conn = std::mem::replace(&mut *guard, temp_conn);
        drop(old_conn);

        for suffix in ["-wal", "-shm"] {
            let sidecar = PathBuf::from(format!("{}{}", self.db_path.to_string_lossy(), suffix));
            if sidecar.exists() {
                let _ = fs::remove_file(sidecar);
            }
        }

        fs::copy(source_db, &self.db_path)?;
        let fresh = Connection::open(&self.db_path)?;
        configure_connection(&fresh)?;
        *guard = fresh;
        drop(guard);

        self.run_migrations()?;
        if self.vault_key.is_some() {
            self.rebuild_search_index()?;
        }
        Ok(())
    }

    pub fn db_path(&self) -> &Path {
        &self.db_path
    }

    pub fn attachments_dir(&self) -> &Path {
        &self.attachments_dir
    }
}
