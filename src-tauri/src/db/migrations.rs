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
    Migration {
        version: 3,
        sql: include_str!("../../migrations/0003_v03_features.sql"),
    },
    Migration {
        version: 4,
        sql: include_str!("../../migrations/0004_clipboard.sql"),
    },
    Migration {
        version: 5,
        sql: include_str!("../../migrations/0005_clipboard_label.sql"),
    },
    Migration {
        version: 6,
        sql: include_str!("../../migrations/0006_v12_features.sql"),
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

#[cfg(test)]
mod tests {
    use std::fs;

    use rusqlite::Connection;
    use tempfile::tempdir;

    use super::*;

    #[test]
    fn upgrades_v1_database_with_pre_migration_backup() {
        let dir = tempdir().expect("tempdir");
        let db_path = dir.path().join("pinfold.db");

        {
            let conn = Connection::open(&db_path).expect("open v1");
            conn.execute_batch(include_str!("../../migrations/0001_init.sql"))
                .expect("apply v1");
            conn.execute(
                "INSERT INTO schema_migrations (version, applied_at) VALUES (1, '2026-01-01T00:00:00Z')",
                [],
            )
            .expect("insert v1 version");
            conn.execute(
                "INSERT INTO notes (
                    id, title, content_json, content_text, search_text, editor_mode, color,
                    is_pinned, is_archived, is_locked, deleted_at, created_at, updated_at
                ) VALUES (
                    'legacy-1', 'Eski Not', '', 'v1 verisi', 'eski not v1 verisi', 'rich', 'butter',
                    0, 0, 0, NULL, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'
                )",
                [],
            )
            .expect("insert legacy note");
            conn.execute(
                "INSERT INTO note_windows (note_id, is_open, width, height, always_on_top, opacity, is_collapsed)
                 VALUES ('legacy-1', 1, 340, 380, 0, 1.0, 0)",
                [],
            )
            .expect("insert legacy window");
        }

        let db = Database::open(dir.path()).expect("upgrade to v2");
        let legacy = db.get_note("legacy-1").expect("read migrated note");
        assert_eq!(legacy.title, "Eski Not");
        assert_eq!(legacy.tasks_completed, 0);
        assert_eq!(legacy.tasks_total, 0);

        let backups: Vec<_> = fs::read_dir(dir.path().join("backups"))
            .expect("read backups")
            .filter_map(Result::ok)
            .filter(|e| e.file_name().to_string_lossy().starts_with("pre-migration-"))
            .collect();
        assert_eq!(backups.len(), 1);
    }
}
