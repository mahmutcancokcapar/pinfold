use chrono::{DateTime, Datelike, Duration, Utc, Weekday};
use rusqlite::{params, OptionalExtension, Row};
use uuid::Uuid;

use crate::db::notes_repo::fetch_note_by_id;
use crate::db::Database;
use crate::domain::error::{AppResult, PinfoldError};
use crate::domain::models::{NoteReminder, ReminderStatus, ReminderWithNote, UpsertReminderInput};

const SELECT_REMINDER_COLS: &str =
    "id, note_id, remind_at, status, sound_enabled, repeat_rule, snoozed_until, fired_at, created_at, updated_at";

fn sanitize_repeat_rule(raw: Option<&str>) -> &'static str {
    match raw.map(str::trim) {
        Some("daily") => "daily",
        Some("weekdays") => "weekdays",
        Some("weekly") => "weekly",
        _ => "none",
    }
}

pub fn compute_next_occurrence(
    base: DateTime<Utc>,
    now: DateTime<Utc>,
    rule: &str,
) -> Option<DateTime<Utc>> {
    match rule {
        "daily" => {
            let mut next = base + Duration::days(1);
            while next <= now {
                next += Duration::days(1);
            }
            Some(next)
        }
        "weekdays" => {
            let mut next = base + Duration::days(1);
            loop {
                let is_weekend = matches!(next.weekday(), Weekday::Sat | Weekday::Sun);
                if !is_weekend && next > now {
                    return Some(next);
                }
                next += Duration::days(1);
            }
        }
        "weekly" => {
            let mut next = base + Duration::days(7);
            while next <= now {
                next += Duration::days(7);
            }
            Some(next)
        }
        _ => None,
    }
}

fn map_reminder_row(row: &Row<'_>) -> rusqlite::Result<NoteReminder> {
    let status_str: String = row.get(3)?;
    Ok(NoteReminder {
        id: row.get(0)?,
        note_id: row.get(1)?,
        remind_at: row.get(2)?,
        status: ReminderStatus::from_db(&status_str),
        sound_enabled: row.get::<_, i64>(4)? != 0,
        repeat_rule: row.get(5)?,
        snoozed_until: row.get(6)?,
        fired_at: row.get(7)?,
        created_at: row.get(8)?,
        updated_at: row.get(9)?,
    })
}

fn map_reminder_with_note(row: &Row<'_>) -> rusqlite::Result<ReminderWithNote> {
    Ok(ReminderWithNote {
        reminder: map_reminder_row(row)?,
        note_title: row.get(10)?,
        note_color: row.get(11)?,
        note_locked: row.get::<_, i64>(12)? != 0,
    })
}

impl Database {
    pub fn upsert_reminder(&self, input: UpsertReminderInput) -> AppResult<NoteReminder> {
        let parsed = DateTime::parse_from_rfc3339(&input.remind_at)
            .map_err(|_| PinfoldError::Validation("Geçersiz hatırlatma tarihi.".to_string()))?;
        let remind_at_utc = parsed.with_timezone(&Utc).to_rfc3339();
        let settings = self.get_settings()?;
        let sound_enabled = input.sound_enabled.unwrap_or(settings.reminder_sound_enabled);
        let repeat_rule = sanitize_repeat_rule(input.repeat_rule.as_deref());
        let id = Uuid::new_v4().to_string();
        let now = Utc::now().to_rfc3339();

        self.with_conn(|conn| {
            let _ = fetch_note_by_id(conn, &input.note_id)?;
            let tx = conn.transaction()?;
            tx.execute(
                "UPDATE note_reminders
                 SET status = 'dismissed', updated_at = ?1
                 WHERE note_id = ?2 AND status IN ('pending', 'fired', 'missed')",
                params![now, input.note_id],
            )?;
            tx.execute(
                "INSERT INTO note_reminders (
                    id, note_id, remind_at, status, sound_enabled, repeat_rule, snoozed_until, fired_at, created_at, updated_at
                ) VALUES (?1, ?2, ?3, 'pending', ?4, ?5, NULL, NULL, ?6, ?6)",
                params![
                    id,
                    input.note_id,
                    remind_at_utc,
                    i64::from(sound_enabled),
                    repeat_rule,
                    now
                ],
            )?;
            tx.commit()?;
            conn.query_row(
                &format!("SELECT {} FROM note_reminders WHERE id = ?1", SELECT_REMINDER_COLS),
                params![id],
                map_reminder_row,
            )
            .map_err(PinfoldError::from)
        })
    }

    pub fn get_active_reminder_for_note(&self, note_id: &str) -> AppResult<Option<NoteReminder>> {
        self.with_conn(|conn| {
            conn.query_row(
                &format!(
                    "SELECT {} FROM note_reminders
                     WHERE note_id = ?1 AND status IN ('pending', 'fired', 'missed')
                     ORDER BY updated_at DESC
                     LIMIT 1",
                    SELECT_REMINDER_COLS
                ),
                params![note_id],
                map_reminder_row,
            )
            .optional()
            .map_err(PinfoldError::from)
        })
    }

    pub fn list_missed_reminders(&self) -> AppResult<Vec<ReminderWithNote>> {
        let key = self.vault_key().cloned();
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT r.id, r.note_id, r.remind_at, r.status, r.sound_enabled, r.repeat_rule,
                        r.snoozed_until, r.fired_at, r.created_at, r.updated_at,
                        n.title, n.color, n.is_locked
                 FROM note_reminders r
                 JOIN notes n ON n.id = r.note_id
                 WHERE r.status = 'missed' AND n.deleted_at IS NULL
                 ORDER BY r.remind_at ASC",
            )?;
            let rows = stmt.query_map([], map_reminder_with_note)?;
            let mut items = Vec::new();
            for row in rows {
                let mut item = row?;
                if let Some(k) = &key {
                    item.note_title = k.decrypt_string(&item.note_title)?;
                }
                items.push(item);
            }
            Ok(items)
        })
    }

    pub fn snooze_reminder(&self, reminder_id: &str, minutes: i64) -> AppResult<NoteReminder> {
        let next_at = (Utc::now() + Duration::minutes(minutes.clamp(1, 10080))).to_rfc3339();
        let now = Utc::now().to_rfc3339();

        self.with_conn(|conn| {
            let affected = conn.execute(
                "UPDATE note_reminders
                 SET remind_at = ?1, status = 'pending', snoozed_until = ?1, fired_at = NULL, updated_at = ?2
                 WHERE id = ?3",
                params![next_at, now, reminder_id],
            )?;
            if affected == 0 {
                return Err(PinfoldError::NotFound(reminder_id.to_string()));
            }
            conn.query_row(
                &format!("SELECT {} FROM note_reminders WHERE id = ?1", SELECT_REMINDER_COLS),
                params![reminder_id],
                map_reminder_row,
            )
            .map_err(PinfoldError::from)
        })
    }

    pub fn complete_reminder(&self, reminder_id: &str) -> AppResult<NoteReminder> {
        let now_dt = Utc::now();
        let now = now_dt.to_rfc3339();

        self.with_conn(|conn| {
            let current: NoteReminder = conn
                .query_row(
                    &format!("SELECT {} FROM note_reminders WHERE id = ?1", SELECT_REMINDER_COLS),
                    params![reminder_id],
                    map_reminder_row,
                )
                .optional()?
                .ok_or_else(|| PinfoldError::NotFound(reminder_id.to_string()))?;

            if current.repeat_rule != "none" {
                let base = DateTime::parse_from_rfc3339(&current.remind_at)
                    .map(|dt| dt.with_timezone(&Utc))
                    .unwrap_or(now_dt);
                if let Some(next_dt) = compute_next_occurrence(base, now_dt, &current.repeat_rule) {
                    let next_iso = next_dt.to_rfc3339();
                    conn.execute(
                        "UPDATE note_reminders
                         SET remind_at = ?1, status = 'pending', snoozed_until = NULL, fired_at = NULL, updated_at = ?2
                         WHERE id = ?3",
                        params![next_iso, now, reminder_id],
                    )?;
                    return conn
                        .query_row(
                            &format!(
                                "SELECT {} FROM note_reminders WHERE id = ?1",
                                SELECT_REMINDER_COLS
                            ),
                            params![reminder_id],
                            map_reminder_row,
                        )
                        .map_err(PinfoldError::from);
                }
            }

            conn.execute(
                "UPDATE note_reminders SET status = 'completed', updated_at = ?1 WHERE id = ?2",
                params![now, reminder_id],
            )?;
            conn.query_row(
                &format!("SELECT {} FROM note_reminders WHERE id = ?1", SELECT_REMINDER_COLS),
                params![reminder_id],
                map_reminder_row,
            )
            .map_err(PinfoldError::from)
        })
    }

    pub fn update_reminder_status(&self, reminder_id: &str, status: &str) -> AppResult<NoteReminder> {
        let now = Utc::now().to_rfc3339();
        self.with_conn(|conn| {
            let affected = conn.execute(
                "UPDATE note_reminders SET status = ?1, updated_at = ?2 WHERE id = ?3",
                params![status, now, reminder_id],
            )?;
            if affected == 0 {
                return Err(PinfoldError::NotFound(reminder_id.to_string()));
            }
            conn.query_row(
                &format!("SELECT {} FROM note_reminders WHERE id = ?1", SELECT_REMINDER_COLS),
                params![reminder_id],
                map_reminder_row,
            )
            .map_err(PinfoldError::from)
        })
    }

    pub fn mark_overdue_as_missed(&self, now_iso: &str) -> AppResult<Vec<ReminderWithNote>> {
        self.with_conn(|conn| {
            let tx = conn.transaction()?;
            tx.execute(
                "UPDATE note_reminders
                 SET status = 'missed', updated_at = ?1
                 WHERE status = 'pending' AND remind_at <= ?1",
                params![now_iso],
            )?;
            tx.commit()?;
            Ok(())
        })?;
        self.list_missed_reminders()
    }

    pub fn collect_due_and_fire(&self, now_iso: &str) -> AppResult<Vec<ReminderWithNote>> {
        let key = self.vault_key().cloned();
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT r.id, r.note_id, r.remind_at, r.status, r.sound_enabled, r.repeat_rule,
                        r.snoozed_until, r.fired_at, r.created_at, r.updated_at,
                        n.title, n.color, n.is_locked
                 FROM note_reminders r
                 JOIN notes n ON n.id = r.note_id
                 WHERE r.status = 'pending' AND r.remind_at <= ?1 AND n.deleted_at IS NULL
                 ORDER BY r.remind_at ASC",
            )?;
            let rows = stmt.query_map(params![now_iso], map_reminder_with_note)?;
            let mut due = Vec::new();
            for row in rows {
                let mut item = row?;
                if let Some(k) = &key {
                    item.note_title = k.decrypt_string(&item.note_title)?;
                }
                due.push(item);
            }
            drop(stmt);

            if !due.is_empty() {
                let tx = conn.transaction()?;
                for item in &mut due {
                    tx.execute(
                        "UPDATE note_reminders
                         SET status = 'fired', fired_at = ?1, updated_at = ?1
                         WHERE id = ?2",
                        params![now_iso, item.reminder.id],
                    )?;
                    item.reminder.status = ReminderStatus::Fired;
                    item.reminder.fired_at = Some(now_iso.to_string());
                }
                tx.commit()?;
            }
            Ok(due)
        })
    }
}

#[cfg(test)]
mod tests {
    use chrono::TimeZone;
    use tempfile::tempdir;

    use super::*;
    use crate::domain::models::CreateNoteInput;

    #[test]
    fn marks_missed_on_boot_and_supports_snooze_and_fire() {
        let dir = tempdir().expect("dir");
        let db = Database::open(dir.path()).expect("db");
        let note = db
            .create_note(CreateNoteInput {
                title: Some("İlaç Saati".to_string()),
                ..Default::default()
            })
            .expect("create");

        let past = (Utc::now() - Duration::minutes(15)).to_rfc3339();
        let rem = db
            .upsert_reminder(UpsertReminderInput {
                note_id: note.id.clone(),
                remind_at: past,
                sound_enabled: Some(true),
                repeat_rule: None,
            })
            .expect("upsert");

        let missed = db
            .mark_overdue_as_missed(&Utc::now().to_rfc3339())
            .expect("missed");
        assert_eq!(missed.len(), 1);
        assert_eq!(missed[0].reminder.id, rem.id);
        assert_eq!(missed[0].reminder.status, ReminderStatus::Missed);

        let snoozed = db.snooze_reminder(&rem.id, 10).expect("snooze");
        assert_eq!(snoozed.status, ReminderStatus::Pending);

        let future = (Utc::now() + Duration::minutes(15)).to_rfc3339();
        let fired = db.collect_due_and_fire(&future).expect("fire");
        assert_eq!(fired.len(), 1);
        assert_eq!(fired[0].reminder.status, ReminderStatus::Fired);
    }

    #[test]
    fn advances_recurring_reminders_on_complete_and_skips_weekends() {
        let friday = Utc.with_ymd_and_hms(2026, 12, 25, 9, 30, 0).unwrap();
        let next_weekday = compute_next_occurrence(friday, friday, "weekdays").expect("weekday");
        assert_eq!(next_weekday.weekday(), Weekday::Mon);
        assert_eq!(next_weekday.day(), 28);

        let dir = tempdir().expect("dir");
        let db = Database::open(dir.path()).expect("db");
        let note = db
            .create_note(CreateNoteInput {
                title: Some("Günlük Standup".to_string()),
                ..Default::default()
            })
            .expect("note");

        let past = (Utc::now() - Duration::minutes(5)).to_rfc3339();
        let rem = db
            .upsert_reminder(UpsertReminderInput {
                note_id: note.id.clone(),
                remind_at: past.clone(),
                sound_enabled: Some(true),
                repeat_rule: Some("daily".to_string()),
            })
            .expect("upsert");

        let advanced = db.complete_reminder(&rem.id).expect("complete");
        assert_eq!(advanced.status, ReminderStatus::Pending);
        assert_eq!(advanced.repeat_rule, "daily");
        assert_ne!(advanced.remind_at, past);
    }
}
