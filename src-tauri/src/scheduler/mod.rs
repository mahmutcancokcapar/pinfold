use std::time::Duration as StdDuration;

use chrono::{Duration, Utc};
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_notification::NotificationExt;

use crate::session::SessionManager;
use crate::windows;

pub const EVENT_REMINDER_FIRED: &str = "pinfold:reminder-fired";
pub const EVENT_MISSED_REMINDERS: &str = "pinfold:missed-reminders";

pub fn check_missed_for_active_session(app: &AppHandle) {
    let Ok(db) = app.state::<SessionManager>().active_db() else {
        return;
    };
    let now_iso = Utc::now().to_rfc3339();
    if let Ok(missed) = db.mark_overdue_as_missed(&now_iso) {
        if !missed.is_empty() {
            let _ = app.emit(EVENT_MISSED_REMINDERS, &missed);
        }
    }
}

pub fn start_reminder_scheduler(app: AppHandle) {
    check_missed_for_active_session(&app);

    std::thread::spawn(move || {
        let mut last_tick = Utc::now();

        loop {
            std::thread::sleep(StdDuration::from_secs(5));
            let now = Utc::now();
            let elapsed = now - last_tick;
            last_tick = now;
            let now_iso = now.to_rfc3339();

            let Ok(db) = app.state::<SessionManager>().active_db() else {
                continue;
            };

            if elapsed > Duration::seconds(90) {
                if let Ok(missed) = db.mark_overdue_as_missed(&now_iso) {
                    if !missed.is_empty() {
                        let _ = app.emit(EVENT_MISSED_REMINDERS, &missed);
                        let _ = windows::focus_hub_window(&app);
                    }
                }
                continue;
            }

            if let Ok(due_items) = db.collect_due_and_fire(&now_iso) {
                for item in due_items {
                    let title = if item.note_locked {
                        "Pinfold Hatırlatıcı (Kilitli Not)".to_string()
                    } else if item.note_title.trim().is_empty() {
                        "Pinfold Hatırlatıcı".to_string()
                    } else {
                        item.note_title.clone()
                    };

                    let _ = app
                        .notification()
                        .builder()
                        .title(&title)
                        .body("Hatırlatma zamanı geldi.")
                        .show();

                    if let Ok(note) = db.get_note(&item.reminder.note_id) {
                        let _ = windows::open_or_focus_note_window(&app, &db, &note);
                    }

                    let _ = app.emit(EVENT_REMINDER_FIRED, &item);
                }
            }
        }
    });
}
