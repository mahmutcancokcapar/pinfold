use serde::{Deserialize, Serialize};

pub const VALID_COLORS: &[&str] = &[
    "paper", "butter", "sage", "sky", "blush", "lavender", "sand",
];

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
    pub deleted_at: Option<String>,
    pub created_at: String,
    pub updated_at: String,
    pub window: NoteWindowState,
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
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub theme: String,
    pub default_color: String,
    pub restore_open_notes: bool,
    pub auto_check_updates: bool,
    pub hub_layout: String,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            theme: "system".to_string(),
            default_color: "butter".to_string(),
            restore_open_notes: true,
            auto_check_updates: true,
            hub_layout: "grid".to_string(),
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
}

pub fn sanitize_color(color: &str) -> String {
    if VALID_COLORS.contains(&color) {
        color.to_string()
    } else {
        "butter".to_string()
    }
}
