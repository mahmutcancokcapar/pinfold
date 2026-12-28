CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notes (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL DEFAULT '',
    content_json TEXT NOT NULL DEFAULT '',
    content_text TEXT NOT NULL DEFAULT '',
    search_text TEXT NOT NULL DEFAULT '',
    editor_mode TEXT NOT NULL DEFAULT 'rich' CHECK (editor_mode IN ('rich', 'plain')),
    color TEXT NOT NULL DEFAULT 'butter',
    is_pinned INTEGER NOT NULL DEFAULT 0,
    is_archived INTEGER NOT NULL DEFAULT 0,
    is_locked INTEGER NOT NULL DEFAULT 0,
    deleted_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS note_windows (
    note_id TEXT PRIMARY KEY REFERENCES notes(id) ON DELETE CASCADE,
    is_open INTEGER NOT NULL DEFAULT 0,
    x INTEGER,
    y INTEGER,
    width INTEGER NOT NULL DEFAULT 340,
    height INTEGER NOT NULL DEFAULT 380,
    always_on_top INTEGER NOT NULL DEFAULT 0,
    opacity REAL NOT NULL DEFAULT 1.0,
    is_collapsed INTEGER NOT NULL DEFAULT 0,
    expanded_height INTEGER
);

CREATE TABLE IF NOT EXISTS tags (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    color TEXT
);

CREATE TABLE IF NOT EXISTS note_tags (
    note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
    tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
    PRIMARY KEY (note_id, tag_id)
);

CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE VIRTUAL TABLE IF NOT EXISTS notes_fts USING fts5(
    note_id UNINDEXED,
    title_norm,
    body_norm,
    tokenize='unicode61 remove_diacritics 0'
);

CREATE INDEX IF NOT EXISTS idx_notes_updated_at ON notes(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_notes_archived_deleted ON notes(is_archived, deleted_at);
CREATE INDEX IF NOT EXISTS idx_note_windows_open ON note_windows(is_open);
