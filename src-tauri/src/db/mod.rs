pub mod migrations;
pub mod notes_repo;

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use chrono::Utc;
use rusqlite::Connection;

use crate::domain::error::{AppResult, PinfoldError};

pub struct Database {
    conn: Mutex<Connection>,
    db_path: PathBuf,
    backups_dir: PathBuf,
}

impl Database {
    pub fn open(app_data_dir: &Path) -> AppResult<Self> {
        fs::create_dir_all(app_data_dir)?;
        let backups_dir = app_data_dir.join("backups");
        fs::create_dir_all(&backups_dir)?;

        let db_path = app_data_dir.join("pinfold.db");
        let conn = Connection::open(&db_path)?;
        conn.execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA synchronous = NORMAL;
             PRAGMA foreign_keys = ON;
             PRAGMA busy_timeout = 5000;",
        )?;

        let db = Self {
            conn: Mutex::new(conn),
            db_path,
            backups_dir,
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

        self.with_conn(|conn| {
            let escaped = target.to_string_lossy().replace('\'', "''");
            conn.execute_batch(&format!("VACUUM INTO '{}';", escaped))?;
            Ok(())
        })?;

        Ok(target)
    }

    pub fn db_path(&self) -> &Path {
        &self.db_path
    }
}
