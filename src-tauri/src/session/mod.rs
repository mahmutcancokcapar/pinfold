use std::fs;
use std::path::Path;
use std::sync::{Arc, RwLock};

use crate::accounts::{Account, AccountStore, AuthResult};
use crate::db::Database;
use crate::domain::error::{AppResult, PinfoldError};
use crate::security::vault::VaultKey;

struct ActiveSession {
    account: Account,
    db: Arc<Database>,
}

pub struct SessionManager {
    accounts: AccountStore,
    active: RwLock<Option<ActiveSession>>,
}

impl SessionManager {
    pub fn open(app_data_dir: &Path) -> AppResult<Self> {
        let accounts = AccountStore::open(app_data_dir)?;
        let manager = Self {
            accounts,
            active: RwLock::new(None),
        };

        if let Some((account, dek)) = manager.accounts.restore_active_session()? {
            let _ = manager.activate_session(account, dek);
        }

        Ok(manager)
    }

    fn activate_session(&self, account: Account, dek: VaultKey) -> AppResult<Arc<Database>> {
        let profile_dir = self.accounts.profile_dir(&account.id);
        let db = Arc::new(Database::open_encrypted(&profile_dir, dek)?);
        let mut guard = self
            .active
            .write()
            .map_err(|_| PinfoldError::LockPoisoned)?;
        *guard = Some(ActiveSession {
            account,
            db: Arc::clone(&db),
        });
        Ok(db)
    }

    pub fn current_account(&self) -> Option<Account> {
        let guard = self.active.read().ok()?;
        guard.as_ref().map(|s| s.account.clone())
    }

    pub fn active_db(&self) -> AppResult<Arc<Database>> {
        let guard = self
            .active
            .read()
            .map_err(|_| PinfoldError::LockPoisoned)?;
        guard
            .as_ref()
            .map(|s| Arc::clone(&s.db))
            .ok_or_else(|| PinfoldError::Security("Aktif oturum bulunamadı.".to_string()))
    }

    pub fn register(
        &self,
        username: &str,
        display_name: &str,
        password: &str,
    ) -> AppResult<AuthResult> {
        self.logout()?;
        let (account, dek, recovery_code) =
            self.accounts.register(username, display_name, password)?;
        self.activate_session(account.clone(), dek)?;
        Ok(AuthResult {
            account,
            recovery_code: Some(recovery_code),
        })
    }

    pub fn login(&self, username: &str, password: &str) -> AppResult<AuthResult> {
        self.logout()?;
        let (account, dek) = self.accounts.login(username, password)?;
        self.activate_session(account.clone(), dek)?;
        Ok(AuthResult {
            account,
            recovery_code: None,
        })
    }

    pub fn logout(&self) -> AppResult<()> {
        let prev = {
            let mut guard = self
                .active
                .write()
                .map_err(|_| PinfoldError::LockPoisoned)?;
            guard.take()
        };
        if let Some(session) = prev {
            let _ = session.db.clear_search_index();
            drop(session);
        }
        self.accounts.logout()
    }

    pub fn change_password(&self, current_password: &str, new_password: &str) -> AppResult<()> {
        let account = self
            .current_account()
            .ok_or_else(|| PinfoldError::Security("Aktif oturum bulunamadı.".to_string()))?;
        self.accounts
            .change_password(&account.id, current_password, new_password)
    }

    pub fn reset_password_with_recovery(
        &self,
        username: &str,
        recovery_code: &str,
        new_password: &str,
    ) -> AppResult<AuthResult> {
        self.logout()?;
        let (account, dek, new_recovery) =
            self.accounts
                .reset_password_with_recovery(username, recovery_code, new_password)?;
        self.activate_session(account.clone(), dek)?;
        Ok(AuthResult {
            account,
            recovery_code: Some(new_recovery),
        })
    }

    pub fn delete_current_account(&self, password: &str) -> AppResult<()> {
        let account = self
            .current_account()
            .ok_or_else(|| PinfoldError::Security("Aktif oturum bulunamadı.".to_string()))?;

        let profile_dir = self
            .accounts
            .verify_and_delete_account(&account.id, password)?;

        let prev = {
            let mut guard = self
                .active
                .write()
                .map_err(|_| PinfoldError::LockPoisoned)?;
            guard.take()
        };
        drop(prev);

        if profile_dir.exists() {
            let _ = fs::remove_dir_all(&profile_dir);
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use rusqlite::Connection;
    use tempfile::tempdir;

    use super::*;
    use crate::domain::models::{CreateNoteInput, ListNotesFilter, NoteView};

    #[test]
    fn isolates_two_encrypted_profiles_and_wipes_plaintext_on_logout() {
        let dir = tempdir().expect("dir");
        let manager = SessionManager::open(dir.path()).expect("open");

        let res_a = manager.register("alice", "Alice", "alice123").expect("reg a");
        let db_a = manager.active_db().expect("db a");
        let note_a = db_a
            .create_note(CreateNoteInput {
                title: Some("Alice Gizli Plan".to_string()),
                content_text: Some("Sadece Alice görmeli".to_string()),
                ..Default::default()
            })
            .expect("create a");
        let attachment = db_a
            .save_attachment(&note_a.id, "image/png", b"\x89PNG\r\n\x1a\nsecret-img")
            .expect("attach");
        assert!(attachment.file_name.ends_with(".enc"));

        let (decrypted_img, mime) = db_a
            .read_attachment_bytes(&attachment.file_name)
            .expect("read img");
        assert_eq!(mime, "image/png");
        assert_eq!(decrypted_img, b"\x89PNG\r\n\x1a\nsecret-img");

        let db_a_path = db_a.db_path().to_path_buf();
        drop(db_a);
        manager.logout().expect("logout a");

        let raw_conn = Connection::open(&db_a_path).expect("raw open");
        let stored_title: String = raw_conn
            .query_row("SELECT title FROM notes WHERE id = ?1", [&note_a.id], |r| r.get(0))
            .expect("raw title");
        assert!(stored_title.starts_with("enc:v1:"));
        assert!(!stored_title.contains("Alice"));
        let fts_count: i64 = raw_conn
            .query_row("SELECT COUNT(*) FROM notes_fts", [], |r| r.get(0))
            .expect("fts count");
        assert_eq!(fts_count, 0);
        drop(raw_conn);

        manager.register("bob", "Bob", "bob12345").expect("reg b");
        let db_b = manager.active_db().expect("db b");
        let bob_notes = db_b
            .list_notes(ListNotesFilter {
                view: NoteView::Active,
                query: None,
                color: None,
                tag: None,
            })
            .expect("bob notes");
        assert!(bob_notes.is_empty());
        drop(db_b);

        manager.login("alice", "alice123").expect("login a");
        let db_a_again = manager.active_db().expect("db a again");
        let alice_hits = db_a_again
            .list_notes(ListNotesFilter {
                view: NoteView::Active,
                query: Some("gizli".to_string()),
                color: None,
                tag: None,
            })
            .expect("alice search");
        assert_eq!(alice_hits.len(), 1);
        assert_eq!(alice_hits[0].title, "Alice Gizli Plan");
        drop(db_a_again);

        let alice_dir = dir.path().join("profiles").join(&res_a.account.id);
        assert!(alice_dir.exists());
        manager
            .delete_current_account("alice123")
            .expect("delete alice");
        assert!(!alice_dir.exists());
        assert!(manager.current_account().is_none());
    }
}
