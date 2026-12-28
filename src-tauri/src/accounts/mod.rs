use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::domain::error::{AppResult, PinfoldError};
use crate::security;
use crate::security::vault::{
    protect_session_dek, unprotect_session_dek, unwrap_dek, wrap_dek, VaultKey,
};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Account {
    pub id: String,
    pub username: String,
    pub display_name: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AuthResult {
    pub account: Account,
    pub recovery_code: Option<String>,
}

fn normalize_username(raw: &str) -> AppResult<String> {
    let trimmed = raw.trim().to_ascii_lowercase();
    if trimmed.len() < 3 || trimmed.len() > 32 {
        return Err(PinfoldError::Validation(
            "Kullanıcı adı 3 ile 32 karakter arasında olmalıdır.".to_string(),
        ));
    }
    if !trimmed
        .chars()
        .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || matches!(c, '_' | '.' | '-'))
    {
        return Err(PinfoldError::Validation(
            "Kullanıcı adı yalnızca İngilizce harf, rakam ve (_, ., -) içerebilir.".to_string(),
        ));
    }
    Ok(trimmed)
}

fn validate_password(password: &str) -> AppResult<()> {
    if password.trim().len() < 6 {
        return Err(PinfoldError::Validation(
            "Şifre en az 6 karakter olmalıdır.".to_string(),
        ));
    }
    Ok(())
}

pub struct AccountStore {
    conn: Mutex<Connection>,
    app_data_dir: PathBuf,
    profiles_dir: PathBuf,
}

impl AccountStore {
    pub fn open(app_data_dir: &Path) -> AppResult<Self> {
        fs::create_dir_all(app_data_dir)?;
        let profiles_dir = app_data_dir.join("profiles");
        fs::create_dir_all(&profiles_dir)?;

        let db_path = app_data_dir.join("accounts.db");
        let conn = Connection::open(&db_path)?;
        conn.execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA foreign_keys = ON;
             PRAGMA busy_timeout = 5000;
             CREATE TABLE IF NOT EXISTS accounts (
                 id TEXT PRIMARY KEY,
                 username TEXT NOT NULL UNIQUE,
                 display_name TEXT NOT NULL,
                 password_hash TEXT NOT NULL,
                 wrapped_dek_password TEXT NOT NULL,
                 wrapped_dek_recovery TEXT NOT NULL,
                 created_at TEXT NOT NULL
             );
             CREATE TABLE IF NOT EXISTS active_session (
                 singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
                 account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
                 protected_dek BLOB NOT NULL,
                 updated_at TEXT NOT NULL
             );",
        )?;

        Ok(Self {
            conn: Mutex::new(conn),
            app_data_dir: app_data_dir.to_path_buf(),
            profiles_dir,
        })
    }

    pub fn profile_dir(&self, account_id: &str) -> PathBuf {
        self.profiles_dir.join(account_id)
    }

    pub fn migrate_legacy_root_if_needed(&self, target_profile_dir: &Path) -> AppResult<bool> {
        let legacy_db = self.app_data_dir.join("pinfold.db");
        if !legacy_db.exists() {
            return Ok(false);
        }

        let account_count: i64 = {
            let guard = self.conn.lock().map_err(|_| PinfoldError::LockPoisoned)?;
            guard.query_row("SELECT COUNT(*) FROM accounts", [], |row| row.get(0))?
        };
        if account_count > 1 {
            return Ok(false);
        }

        fs::create_dir_all(target_profile_dir)?;
        let target_db = target_profile_dir.join("pinfold.db");
        if !target_db.exists() {
            fs::rename(&legacy_db, &target_db)?;
            for suffix in ["-wal", "-shm"] {
                let sidecar = self.app_data_dir.join(format!("pinfold.db{}", suffix));
                if sidecar.exists() {
                    let _ = fs::remove_file(sidecar);
                }
            }
            for folder in ["attachments", "backups"] {
                let src = self.app_data_dir.join(folder);
                let dst = target_profile_dir.join(folder);
                if src.exists() && !dst.exists() {
                    let _ = fs::rename(src, dst);
                }
            }
            return Ok(true);
        }
        Ok(false)
    }

    pub fn register(
        &self,
        username: &str,
        display_name: &str,
        password: &str,
    ) -> AppResult<(Account, VaultKey, String)> {
        let username = normalize_username(username)?;
        validate_password(password)?;
        let display = if display_name.trim().is_empty() {
            username.clone()
        } else {
            display_name.trim().chars().take(48).collect()
        };

        let id = Uuid::new_v4().to_string();
        let now = Utc::now().to_rfc3339();
        let password_hash = security::hash_secret(password)?;
        let dek = VaultKey::generate();
        let recovery_code = security::generate_recovery_code();
        let wrapped_password = wrap_dek(&dek, password)?;
        let wrapped_recovery = wrap_dek(&dek, &recovery_code)?;
        let protected_dek = protect_session_dek(&dek)?;

        {
            let mut guard = self.conn.lock().map_err(|_| PinfoldError::LockPoisoned)?;
            let exists: i64 = guard.query_row(
                "SELECT COUNT(*) FROM accounts WHERE username = ?1",
                params![username],
                |row| row.get(0),
            )?;
            if exists > 0 {
                return Err(PinfoldError::Validation(
                    "Bu kullanıcı adı zaten kayıtlı.".to_string(),
                ));
            }

            let tx = guard.transaction()?;
            tx.execute(
                "INSERT INTO accounts (
                    id, username, display_name, password_hash, wrapped_dek_password, wrapped_dek_recovery, created_at
                ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                params![
                    id,
                    username,
                    display,
                    password_hash,
                    wrapped_password,
                    wrapped_recovery,
                    now
                ],
            )?;
            tx.execute(
                "INSERT OR REPLACE INTO active_session (singleton, account_id, protected_dek, updated_at)
                 VALUES (1, ?1, ?2, ?3)",
                params![id, protected_dek, now],
            )?;
            tx.commit()?;
        }

        let profile_dir = self.profile_dir(&id);
        let _ = self.migrate_legacy_root_if_needed(&profile_dir)?;

        Ok((
            Account {
                id,
                username,
                display_name: display,
                created_at: now,
            },
            dek,
            recovery_code,
        ))
    }

    pub fn login(&self, username: &str, password: &str) -> AppResult<(Account, VaultKey)> {
        let username = normalize_username(username)?;
        let row: Option<(Account, String, String)> = {
            let guard = self.conn.lock().map_err(|_| PinfoldError::LockPoisoned)?;
            guard
                .query_row(
                    "SELECT id, username, display_name, created_at, password_hash, wrapped_dek_password
                     FROM accounts WHERE username = ?1",
                    params![username],
                    |r| {
                        Ok((
                            Account {
                                id: r.get(0)?,
                                username: r.get(1)?,
                                display_name: r.get(2)?,
                                created_at: r.get(3)?,
                            },
                            r.get(4)?,
                            r.get(5)?,
                        ))
                    },
                )
                .optional()?
        };

        let Some((account, password_hash, wrapped_dek)) = row else {
            return Err(PinfoldError::Security(
                "Kullanıcı adı veya şifre hatalı.".to_string(),
            ));
        };

        if !security::verify_secret(password, &password_hash) {
            return Err(PinfoldError::Security(
                "Kullanıcı adı veya şifre hatalı.".to_string(),
            ));
        }

        let dek = unwrap_dek(&wrapped_dek, password)?;
        let protected_dek = protect_session_dek(&dek)?;
        let now = Utc::now().to_rfc3339();

        {
            let guard = self.conn.lock().map_err(|_| PinfoldError::LockPoisoned)?;
            guard.execute(
                "INSERT OR REPLACE INTO active_session (singleton, account_id, protected_dek, updated_at)
                 VALUES (1, ?1, ?2, ?3)",
                params![account.id, protected_dek, now],
            )?;
        }

        Ok((account, dek))
    }

    pub fn restore_active_session(&self) -> AppResult<Option<(Account, VaultKey)>> {
        let row: Option<(Account, Vec<u8>)> = {
            let guard = self.conn.lock().map_err(|_| PinfoldError::LockPoisoned)?;
            guard
                .query_row(
                    "SELECT a.id, a.username, a.display_name, a.created_at, s.protected_dek
                     FROM active_session s
                     JOIN accounts a ON a.id = s.account_id
                     WHERE s.singleton = 1",
                    [],
                    |r| {
                        Ok((
                            Account {
                                id: r.get(0)?,
                                username: r.get(1)?,
                                display_name: r.get(2)?,
                                created_at: r.get(3)?,
                            },
                            r.get(4)?,
                        ))
                    },
                )
                .optional()?
        };

        let Some((account, protected_dek)) = row else {
            return Ok(None);
        };

        match unprotect_session_dek(&protected_dek) {
            Ok(dek) => Ok(Some((account, dek))),
            Err(_) => {
                let _ = self.logout();
                Ok(None)
            }
        }
    }

    pub fn logout(&self) -> AppResult<()> {
        let guard = self.conn.lock().map_err(|_| PinfoldError::LockPoisoned)?;
        guard.execute("DELETE FROM active_session", [])?;
        Ok(())
    }

    pub fn change_password(
        &self,
        account_id: &str,
        current_password: &str,
        new_password: &str,
    ) -> AppResult<()> {
        validate_password(new_password)?;
        let (password_hash, wrapped_dek): (String, String) = {
            let guard = self.conn.lock().map_err(|_| PinfoldError::LockPoisoned)?;
            guard
                .query_row(
                    "SELECT password_hash, wrapped_dek_password FROM accounts WHERE id = ?1",
                    params![account_id],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
                .optional()?
                .ok_or_else(|| PinfoldError::NotFound(account_id.to_string()))?
        };

        if !security::verify_secret(current_password, &password_hash) {
            return Err(PinfoldError::Security("Mevcut şifre hatalı.".to_string()));
        }

        let dek = unwrap_dek(&wrapped_dek, current_password)?;
        let new_hash = security::hash_secret(new_password)?;
        let new_wrapped = wrap_dek(&dek, new_password)?;

        let guard = self.conn.lock().map_err(|_| PinfoldError::LockPoisoned)?;
        guard.execute(
            "UPDATE accounts SET password_hash = ?1, wrapped_dek_password = ?2 WHERE id = ?3",
            params![new_hash, new_wrapped, account_id],
        )?;
        Ok(())
    }

    pub fn reset_password_with_recovery(
        &self,
        username: &str,
        recovery_code: &str,
        new_password: &str,
    ) -> AppResult<(Account, VaultKey, String)> {
        let username = normalize_username(username)?;
        validate_password(new_password)?;
        let normalized_code = recovery_code.trim().to_ascii_uppercase();

        let row: Option<(Account, String)> = {
            let guard = self.conn.lock().map_err(|_| PinfoldError::LockPoisoned)?;
            guard
                .query_row(
                    "SELECT id, username, display_name, created_at, wrapped_dek_recovery
                     FROM accounts WHERE username = ?1",
                    params![username],
                    |r| {
                        Ok((
                            Account {
                                id: r.get(0)?,
                                username: r.get(1)?,
                                display_name: r.get(2)?,
                                created_at: r.get(3)?,
                            },
                            r.get(4)?,
                        ))
                    },
                )
                .optional()?
        };

        let Some((account, wrapped_recovery)) = row else {
            return Err(PinfoldError::Security(
                "Kullanıcı adı veya kurtarma kodu geçersiz.".to_string(),
            ));
        };

        let dek = unwrap_dek(&wrapped_recovery, &normalized_code)
            .map_err(|_| PinfoldError::Security("Kurtarma kodu geçersiz.".to_string()))?;
        let new_hash = security::hash_secret(new_password)?;
        let new_recovery = security::generate_recovery_code();
        let new_wrapped_password = wrap_dek(&dek, new_password)?;
        let new_wrapped_recovery = wrap_dek(&dek, &new_recovery)?;
        let protected_dek = protect_session_dek(&dek)?;
        let now = Utc::now().to_rfc3339();

        {
            let mut guard = self.conn.lock().map_err(|_| PinfoldError::LockPoisoned)?;
            let tx = guard.transaction()?;
            tx.execute(
                "UPDATE accounts
                 SET password_hash = ?1, wrapped_dek_password = ?2, wrapped_dek_recovery = ?3
                 WHERE id = ?4",
                params![new_hash, new_wrapped_password, new_wrapped_recovery, account.id],
            )?;
            tx.execute(
                "INSERT OR REPLACE INTO active_session (singleton, account_id, protected_dek, updated_at)
                 VALUES (1, ?1, ?2, ?3)",
                params![account.id, protected_dek, now],
            )?;
            tx.commit()?;
        }

        Ok((account, dek, new_recovery))
    }

    pub fn verify_and_delete_account(&self, account_id: &str, password: &str) -> AppResult<PathBuf> {
        let password_hash: String = {
            let guard = self.conn.lock().map_err(|_| PinfoldError::LockPoisoned)?;
            guard
                .query_row(
                    "SELECT password_hash FROM accounts WHERE id = ?1",
                    params![account_id],
                    |r| r.get(0),
                )
                .optional()?
                .ok_or_else(|| PinfoldError::NotFound(account_id.to_string()))?
        };

        if !security::verify_secret(password, &password_hash) {
            return Err(PinfoldError::Security(
                "Şifre hatalı. Hesap silinemedi.".to_string(),
            ));
        }

        {
            let mut guard = self.conn.lock().map_err(|_| PinfoldError::LockPoisoned)?;
            let tx = guard.transaction()?;
            tx.execute("DELETE FROM active_session WHERE account_id = ?1", params![account_id])?;
            tx.execute("DELETE FROM accounts WHERE id = ?1", params![account_id])?;
            tx.commit()?;
        }

        Ok(self.profile_dir(account_id))
    }
}

#[cfg(test)]
mod tests {
    use tempfile::tempdir;

    use super::*;

    #[test]
    fn register_login_password_change_recovery_and_delete() {
        let dir = tempdir().expect("dir");
        let store = AccountStore::open(dir.path()).expect("open");

        let (acc, dek1, recovery) = store
            .register("ahmet", "Ahmet Yılmaz", "sifre123")
            .expect("register");
        assert_eq!(acc.username, "ahmet");

        let restored = store.restore_active_session().expect("restore");
        assert!(restored.is_some());

        store.logout().expect("logout");
        assert!(store.restore_active_session().expect("after logout").is_none());

        let (logged_acc, dek2) = store.login("AHMET", "sifre123").expect("login");
        assert_eq!(logged_acc.id, acc.id);
        assert_eq!(dek1.as_bytes(), dek2.as_bytes());

        store
            .change_password(&acc.id, "sifre123", "yeniSifre456")
            .expect("change pass");
        assert!(store.login("ahmet", "sifre123").is_err());

        let (_, dek3, _) = store
            .reset_password_with_recovery("ahmet", &recovery, "kurtarilan789")
            .expect("recover");
        assert_eq!(dek1.as_bytes(), dek3.as_bytes());

        assert!(store.verify_and_delete_account(&acc.id, "yanlis").is_err());
        let profile_path = store
            .verify_and_delete_account(&acc.id, "kurtarilan789")
            .expect("delete");
        assert!(profile_path.ends_with(&acc.id));
        assert!(store.login("ahmet", "kurtarilan789").is_err());
    }
}
