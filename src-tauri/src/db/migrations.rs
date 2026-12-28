use chrono::Utc;
use rusqlite::params;

use crate::db::Database;
use crate::domain::error::AppResult;

struct Migration {
    version: i64,
    sql: &'static str,
}

const MIGRATIONS: &[Migration] = &[
    Migration {
        version: 1,
        sql: include_str!("../../migrations/0001_init.sql"),
    },
    Migration {
        version: 2,
        sql: include_str!("../../migrations/0002_v02_features.sql"),
    },
];

impl Database {
    pub(crate) fn run_migrations(&self) -> AppResult<()> {
        let current_version = self.with_conn(|conn| {
            conn.execute(
                "CREATE TABLE IF NOT EXISTS schema_migrations (
                    version INTEGER PRIMARY KEY,
                    applied_at TEXT NOT NULL
                )",
                [],
            )?;
            let version: i64 = conn.query_row(
                "SELECT COALESCE(MAX(version), 0) FROM schema_migrations",
                [],
                |row| row.get(0),
            )?;
            Ok(version)
        })?;

        let pending: Vec<&Migration> = MIGRATIONS
            .iter()
            .filter(|m| m.version > current_version)
            .collect();

        if pending.is_empty() {
            return Ok(());
        }

        if current_version > 0 && self.db_path().exists() {
            let _ = self.create_backup("pre-migration")?;
        }

        self.with_conn(|conn| {
            for migration in pending {
                let tx = conn.transaction()?;
                tx.execute_batch(migration.sql)?;
                tx.execute(
                    "INSERT OR REPLACE INTO schema_migrations (version, applied_at) VALUES (?1, ?2)",
                    params![migration.version, Utc::now().to_rfc3339()],
                )?;
                tx.commit()?;
            }
            Ok(())
        })
    }
}
