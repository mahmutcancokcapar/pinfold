pub mod attachments_repo;
pub mod migrations;
pub mod notes_repo;
pub mod reminders_repo;
pub mod revisions_repo;
pub mod tags_repo;

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use chrono::Utc;
use rusqlite::Connection;

use crate::domain::error::{AppResult, PinfoldError};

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
}

impl Database {
    pub fn open(app_data_dir: &Path) -> AppResult<Self> {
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
        };
        db.run_migrations()?;
        Ok(db)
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
        Ok(())
    }

    pub fn db_path(&self) -> &Path {
        &self.db_path
    }

    pub fn attachments_dir(&self) -> &Path {
        &self.attachments_dir
    }
}
