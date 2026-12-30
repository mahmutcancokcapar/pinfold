use serde::{Deserialize, Serialize};

pub const VALID_COLORS: &[&str] = &[
    "paper", "butter", "sage", "sky", "blush", "lavender", "sand",
];

pub const DEFAULT_QUICK_CAPTURE_SHORTCUT: &str = "Alt+Shift+N";
#[cfg(target_os = "macos")]
pub const DEFAULT_SCREENSHOT_SHORTCUT: &str = "Alt+Shift+S";
#[cfg(not(target_os = "macos"))]
pub const DEFAULT_SCREENSHOT_SHORTCUT: &str = "F3";
pub const DEFAULT_CLIPBOARD_SHORTCUT: &str = "Alt+V";
pub const DEFAULT_HUB_SHORTCUT: &str = "Alt+Shift+H";
pub const DEFAULT_GATHER_SHORTCUT: &str = "Alt+Shift+G";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum EditorMode {
    Rich,
    Plain,
}

impl EditorMode {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Rich => "rich",
            Self::Plain => "plain",
        }
    }

    pub fn from_db(value: &str) -> Self {
        match value {
            "plain" => Self::Plain,
            _ => Self::Rich,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum NoteView {
    Active,
    Archived,
    Trash,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ExportFormat {
    Md,
    Txt,
    Html,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ReminderStatus {
    Pending,
    Fired,
    Missed,
    Completed,
    Dismissed,
}

impl ReminderStatus {
    pub fn from_db(value: &str) -> Self {
        match value {
            "fired" => Self::Fired,
            "missed" => Self::Missed,
            "completed" => Self::Completed,
            "dismissed" => Self::Dismissed,
            _ => Self::Pending,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteReminder {
    pub id: String,
    pub note_id: String,
    pub remind_at: String,
    pub status: ReminderStatus,
    pub sound_enabled: bool,
    pub repeat_rule: String,
    pub snoozed_until: Option<String>,
    pub fired_at: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReminderWithNote {
    pub reminder: NoteReminder,
    pub note_title: String,
    pub note_color: String,
    pub note_locked: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpsertReminderInput {
    pub note_id: String,
    pub remind_at: String,
    pub sound_enabled: Option<bool>,
    pub repeat_rule: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PinSetupResult {
    pub recovery_code: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteWindowState {
    pub note_id: String,
    pub is_open: bool,
    pub x: Option<i32>,
    pub y: Option<i32>,
    pub width: i32,
    pub height: i32,
    pub always_on_top: bool,
    pub opacity: f64,
    pub is_collapsed: bool,
    pub expanded_height: Option<i32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Note {
    pub id: String,
    pub title: String,
    pub content_json: String,
    pub content_text: String,
    pub editor_mode: EditorMode,
    pub color: String,
    pub is_pinned: bool,
    pub is_archived: bool,
    pub is_locked: bool,
    pub tasks_completed: i32,
    pub tasks_total: i32,
    pub tags: Vec<String>,
    pub deleted_at: Option<String>,
    pub created_at: String,
    pub updated_at: String,
    pub window: NoteWindowState,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteRevision {
    pub id: String,
    pub note_id: String,
    pub title: String,
    pub content_json: String,
    pub content_text: String,
    pub editor_mode: EditorMode,
    pub reason: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteAttachment {
    pub id: String,
    pub note_id: String,
    pub sha256: String,
    pub mime_type: String,
    pub file_name: String,
    pub file_path: String,
    pub size_bytes: i64,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TagSummary {
    pub name: String,
    pub count: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupImportResult {
    pub safety_backup_path: String,
    pub restored_attachments: usize,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateNoteInput {
    pub title: Option<String>,
    pub content_json: Option<String>,
    pub content_text: Option<String>,
    pub editor_mode: Option<EditorMode>,
    pub color: Option<String>,
    pub open_window: Option<bool>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateNoteInput {
    pub id: String,
    pub title: Option<String>,
    pub content_json: Option<String>,
    pub content_text: Option<String>,
    pub editor_mode: Option<EditorMode>,
    pub color: Option<String>,
    pub is_pinned: Option<bool>,
    pub tasks_completed: Option<i32>,
    pub tasks_total: Option<i32>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateWindowStateInput {
    pub note_id: String,
    pub is_open: Option<bool>,
    pub x: Option<i32>,
    pub y: Option<i32>,
    pub width: Option<i32>,
    pub height: Option<i32>,
    pub always_on_top: Option<bool>,
    pub opacity: Option<f64>,
    pub is_collapsed: Option<bool>,
    pub expanded_height: Option<i32>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ListNotesFilter {
    pub view: NoteView,
    pub query: Option<String>,
    pub color: Option<String>,
    pub tag: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub theme: String,
    pub default_color: String,
    pub restore_open_notes: bool,
    pub auto_check_updates: bool,
    pub hub_layout: String,
    pub quick_capture_shortcut: String,
    pub screenshot_shortcut: String,
    pub clipboard_shortcut: String,
    pub hub_shortcut: String,
    pub gather_shortcut: String,
    pub launch_on_startup: bool,
    pub minimize_to_tray: bool,
    pub has_pin: bool,
    pub auto_lock_minutes: i32,
    pub default_opacity: f64,
    pub reminder_sound_enabled: bool,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            theme: "system".to_string(),
            default_color: "butter".to_string(),
            restore_open_notes: true,
            auto_check_updates: true,
            hub_layout: "grid".to_string(),
            quick_capture_shortcut: DEFAULT_QUICK_CAPTURE_SHORTCUT.to_string(),
            screenshot_shortcut: DEFAULT_SCREENSHOT_SHORTCUT.to_string(),
            clipboard_shortcut: DEFAULT_CLIPBOARD_SHORTCUT.to_string(),
            hub_shortcut: DEFAULT_HUB_SHORTCUT.to_string(),
            gather_shortcut: DEFAULT_GATHER_SHORTCUT.to_string(),
            launch_on_startup: true,
            minimize_to_tray: true,
            has_pin: false,
            auto_lock_minutes: 5,
            default_opacity: 1.0,
            reminder_sound_enabled: true,
        }
    }
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateSettingsInput {
    pub theme: Option<String>,
    pub default_color: Option<String>,
    pub restore_open_notes: Option<bool>,
    pub auto_check_updates: Option<bool>,
    pub hub_layout: Option<String>,
    pub quick_capture_shortcut: Option<String>,
    pub screenshot_shortcut: Option<String>,
    pub clipboard_shortcut: Option<String>,
    pub hub_shortcut: Option<String>,
    pub gather_shortcut: Option<String>,
    pub launch_on_startup: Option<bool>,
    pub minimize_to_tray: Option<bool>,
    pub auto_lock_minutes: Option<i32>,
    pub default_opacity: Option<f64>,
    pub reminder_sound_enabled: Option<bool>,
}

pub fn sanitize_color(color: &str) -> String {
    if VALID_COLORS.contains(&color) {
        color.to_string()
    } else {
        "butter".to_string()
    }
}
