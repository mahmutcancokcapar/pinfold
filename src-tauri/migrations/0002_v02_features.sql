ALTER TABLE notes ADD COLUMN tasks_completed INTEGER NOT NULL DEFAULT 0;
ALTER TABLE notes ADD COLUMN tasks_total INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS note_revisions (
    id TEXT PRIMARY KEY,
    note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
    title TEXT NOT NULL DEFAULT '',
    content_json TEXT NOT NULL DEFAULT '',
    content_text TEXT NOT NULL DEFAULT '',
    editor_mode TEXT NOT NULL DEFAULT 'rich',
    reason TEXT NOT NULL DEFAULT 'interval',
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_note_revisions_note_created
    ON note_revisions(note_id, created_at DESC);

CREATE TABLE IF NOT EXISTS note_attachments (
    id TEXT PRIMARY KEY,
    note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
    sha256 TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    file_name TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE(note_id, sha256)
);
