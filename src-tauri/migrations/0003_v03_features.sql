CREATE TABLE IF NOT EXISTS note_reminders (
    id TEXT PRIMARY KEY,
    note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
    remind_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'fired', 'missed', 'completed', 'dismissed')),
    sound_enabled INTEGER NOT NULL DEFAULT 1,
    snoozed_until TEXT,
    fired_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_note_reminders_status_due
    ON note_reminders(status, remind_at);
