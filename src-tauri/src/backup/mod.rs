use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::Path;

use rusqlite::Connection;
use serde_json::Value;
use uuid::Uuid;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

use crate::db::Database;
use crate::domain::error::{AppResult, PinfoldError};
use crate::domain::models::{BackupImportResult, EditorMode, ExportFormat, Note};

pub fn export_backup_zip(db: &Database, dest_path: &Path) -> AppResult<()> {
    let temp_db = std::env::temp_dir().join(format!("pinfold-export-{}.db", Uuid::new_v4()));
    db.create_backup_to_path(&temp_db)?;

    let file = File::create(dest_path)?;
    let mut zip = ZipWriter::new(file);
    let options = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);

    let db_bytes = fs::read(&temp_db)?;
    let _ = fs::remove_file(&temp_db);

    zip.start_file("pinfold.db", options)
        .map_err(|e| PinfoldError::Backup(e.to_string()))?;
    zip.write_all(&db_bytes)?;

    if db.attachments_dir().exists() {
        for entry in fs::read_dir(db.attachments_dir())? {
            let entry = entry?;
            let path = entry.path();
            if path.is_file() {
                if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
                    let data = fs::read(&path)?;
                    zip.start_file(format!("attachments/{}", name), options)
                        .map_err(|e| PinfoldError::Backup(e.to_string()))?;
                    zip.write_all(&data)?;
                }
            }
        }
    }

    zip.finish()
        .map_err(|e| PinfoldError::Backup(e.to_string()))?;
    Ok(())
}

pub fn import_backup_zip(db: &Database, zip_path: &Path) -> AppResult<BackupImportResult> {
    let file = File::open(zip_path)?;
    let mut archive = ZipArchive::new(file).map_err(|e| PinfoldError::Backup(e.to_string()))?;

    let temp_dir = std::env::temp_dir().join(format!("pinfold-import-{}", Uuid::new_v4()));
    fs::create_dir_all(&temp_dir)?;
    let extracted_db = temp_dir.join("pinfold.db");
    let extracted_attachments = temp_dir.join("attachments");
    fs::create_dir_all(&extracted_attachments)?;

    let mut found_db = false;
    let mut restored_attachments = 0usize;

    for i in 0..archive.len() {
        let mut entry = archive
            .by_index(i)
            .map_err(|e| PinfoldError::Backup(e.to_string()))?;
        let name = entry.name().to_string();

        if name == "pinfold.db" {
            let mut buf = Vec::new();
            entry.read_to_end(&mut buf)?;
            fs::write(&extracted_db, buf)?;
            found_db = true;
        } else if let Some(file_name) = name.strip_prefix("attachments/") {
            if !file_name.is_empty() && !file_name.contains('/') && !file_name.contains('\\') && !file_name.contains("..") {
                let mut buf = Vec::new();
                entry.read_to_end(&mut buf)?;
                fs::write(extracted_attachments.join(file_name), buf)?;
            }
        }
    }

    if !found_db {
        let _ = fs::remove_dir_all(&temp_dir);
        return Err(PinfoldError::Backup(
            "Geçersiz yedek dosyası: pinfold.db bulunamadı.".to_string(),
        ));
    }

    let check_conn = Connection::open(&extracted_db)?;
    let has_notes: i64 = check_conn.query_row(
        "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'notes'",
        [],
        |row| row.get(0),
    )?;
    drop(check_conn);

    if has_notes == 0 {
        let _ = fs::remove_dir_all(&temp_dir);
        return Err(PinfoldError::Backup(
            "Yedek veritabanı Pinfold şemasıyla uyumlu değil.".to_string(),
        ));
    }

    let safety_backup = db.create_backup("pre-restore")?;
    db.replace_from_file(&extracted_db)?;

    for entry in fs::read_dir(&extracted_attachments)? {
        let entry = entry?;
        let path = entry.path();
        if path.is_file() {
            if let Some(name) = path.file_name() {
                fs::copy(&path, db.attachments_dir().join(name))?;
                restored_attachments += 1;
            }
        }
    }

    let _ = fs::remove_dir_all(&temp_dir);

    Ok(BackupImportResult {
        safety_backup_path: safety_backup.to_string_lossy().into_owned(),
        restored_attachments,
    })
}

fn render_inline_marks(node: &Value) -> String {
    let mut text = node
        .get("text")
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_string();

    if let Some(marks) = node.get("marks").and_then(Value::as_array) {
        for mark in marks {
            match mark.get("type").and_then(Value::as_str).unwrap_or_default() {
                "bold" => text = format!("**{}**", text),
                "italic" => text = format!("*{}*", text),
                "strike" => text = format!("~~{}~~", text),
                "code" => text = format!("`{}`", text),
                "highlight" => text = format!("=={}==", text),
                "link" => {
                    if let Some(href) = mark
                        .get("attrs")
                        .and_then(|a| a.get("href"))
                        .and_then(Value::as_str)
                    {
                        text = format!("[{}]({})", text, href);
                    }
                }
                _ => {}
            }
        }
    }
    text
}

fn render_inline_children(node: &Value) -> String {
    let Some(children) = node.get("content").and_then(Value::as_array) else {
        return String::new();
    };
    let mut out = String::new();
    for child in children {
        match child.get("type").and_then(Value::as_str).unwrap_or_default() {
            "text" => out.push_str(&render_inline_marks(child)),
            "hardBreak" => out.push_str("  \n"),
            _ => out.push_str(&render_inline_children(child)),
        }
    }
    out
}

fn render_blocks_to_markdown(node: &Value, indent: usize) -> String {
    let Some(children) = node.get("content").and_then(Value::as_array) else {
        return String::new();
    };
    let pad = "  ".repeat(indent);
    let mut blocks: Vec<String> = Vec::new();

    for child in children {
        let kind = child.get("type").and_then(Value::as_str).unwrap_or_default();
        match kind {
            "heading" => {
                let level = child
                    .get("attrs")
                    .and_then(|a| a.get("level"))
                    .and_then(Value::as_u64)
                    .unwrap_or(1)
                    .clamp(1, 6) as usize;
                blocks.push(format!("{}{} {}", pad, "#".repeat(level), render_inline_children(child)));
            }
            "paragraph" => {
                blocks.push(format!("{}{}", pad, render_inline_children(child)));
            }
            "bulletList" => {
                if let Some(items) = child.get("content").and_then(Value::as_array) {
                    let lines: Vec<String> = items
                        .iter()
                        .map(|item| format!("{}- {}", pad, render_blocks_to_markdown(item, indent + 1).trim_start()))
                        .collect();
                    blocks.push(lines.join("\n"));
                }
            }
            "orderedList" => {
                if let Some(items) = child.get("content").and_then(Value::as_array) {
                    let lines: Vec<String> = items
                        .iter()
                        .enumerate()
                        .map(|(idx, item)| {
                            format!(
                                "{}{}. {}",
                                pad,
                                idx + 1,
                                render_blocks_to_markdown(item, indent + 1).trim_start()
                            )
                        })
                        .collect();
                    blocks.push(lines.join("\n"));
                }
            }
            "taskList" => {
                if let Some(items) = child.get("content").and_then(Value::as_array) {
                    let lines: Vec<String> = items
                        .iter()
                        .map(|item| {
                            let checked = item
                                .get("attrs")
                                .and_then(|a| a.get("checked"))
                                .and_then(Value::as_bool)
                                .unwrap_or(false);
                            let marker = if checked { "x" } else { " " };
                            format!(
                                "{}- [{}] {}",
                                pad,
                                marker,
                                render_blocks_to_markdown(item, indent + 1).trim_start()
                            )
                        })
                        .collect();
                    blocks.push(lines.join("\n"));
                }
            }
            "blockquote" => {
                let inner = render_blocks_to_markdown(child, 0);
                let quoted = inner
                    .lines()
                    .map(|l| format!("{}> {}", pad, l))
                    .collect::<Vec<_>>()
                    .join("\n");
                blocks.push(quoted);
            }
            "codeBlock" => {
                let code = render_inline_children(child);
                blocks.push(format!("{}```\n{}\n{}```", pad, code, pad));
            }
            "image" => {
                if let Some(src) = child
                    .get("attrs")
                    .and_then(|a| a.get("src"))
                    .and_then(Value::as_str)
                {
                    let alt = child
                        .get("attrs")
                        .and_then(|a| a.get("alt"))
                        .and_then(Value::as_str)
                        .unwrap_or_default();
                    blocks.push(format!("{}![{}]({})", pad, alt, src));
                }
            }
            _ => {
                let nested = render_blocks_to_markdown(child, indent);
                if !nested.is_empty() {
                    blocks.push(nested);
                }
            }
        }
    }

    blocks.join("\n\n")
}

fn note_body_as_markdown(note: &Note) -> String {
    if note.editor_mode == EditorMode::Rich && !note.content_json.trim().is_empty() {
        if let Ok(doc) = serde_json::from_str::<Value>(&note.content_json) {
            let rendered = render_blocks_to_markdown(&doc, 0);
            if !rendered.trim().is_empty() {
                return rendered;
            }
        }
    }
    note.content_text.clone()
}

fn escape_html(raw: &str) -> String {
    raw.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

pub fn export_note_to_file(note: &Note, format: ExportFormat, dest_path: &Path) -> AppResult<()> {
    let title = if note.title.trim().is_empty() {
        "Başlıksız not"
    } else {
        note.title.trim()
    };

    let content = match format {
        ExportFormat::Md => {
            let mut out = format!("# {}\n\n", title);
            if !note.tags.is_empty() {
                let tag_line = note
                    .tags
                    .iter()
                    .map(|t| format!("#{}", t))
                    .collect::<Vec<_>>()
                    .join(" ");
                out.push_str(&format!("{}\n\n", tag_line));
            }
            out.push_str(&note_body_as_markdown(note));
            out.push('\n');
            out
        }
        ExportFormat::Txt => format!("{}\n\n{}\n", title, note.content_text),
        ExportFormat::Html => {
            let paragraphs: String = note
                .content_text
                .lines()
                .map(|line| format!("<p>{}</p>", escape_html(line)))
                .collect::<Vec<_>>()
                .join("\n");
            format!(
                "<!doctype html>\n<html lang=\"tr\">\n<head>\n<meta charset=\"utf-8\" />\n<title>{}</title>\n<style>body{{font-family:system-ui,sans-serif;max-width:680px;margin:2.5rem auto;padding:0 1.25rem;line-height:1.65;color:#24211c;background:#faf9f6;}}h1{{margin-bottom:1rem;}}</style>\n</head>\n<body>\n<h1>{}</h1>\n{}\n</body>\n</html>\n",
                escape_html(title),
                escape_html(title),
                paragraphs
            )
        }
    };

    fs::write(dest_path, content)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use tempfile::tempdir;

    use super::*;
    use crate::domain::models::CreateNoteInput;

    #[test]
    fn backup_export_and_import_roundtrip() {
        let dir_src = tempdir().expect("src");
        let dir_dst = tempdir().expect("dst");
        let zip_path = dir_src.path().join("pinfold-backup.zip");

        let db_src = Database::open(dir_src.path()).expect("db_src");
        let note = db_src
            .create_note(CreateNoteInput {
                title: Some("Yedeklenen Not".to_string()),
                content_text: Some("Geri yüklenecek içerik".to_string()),
                ..Default::default()
            })
            .expect("create");
        db_src
            .save_attachment(&note.id, "image/png", b"\x89PNG\r\n\x1a\ntest")
            .expect("attachment");

        export_backup_zip(&db_src, &zip_path).expect("export zip");
        assert!(zip_path.exists());

        let db_dst = Database::open(dir_dst.path()).expect("db_dst");
        let result = import_backup_zip(&db_dst, &zip_path).expect("import zip");
        assert_eq!(result.restored_attachments, 1);

        let restored = db_dst.get_note(&note.id).expect("get restored note");
        assert_eq!(restored.title, "Yedeklenen Not");
    }

    #[test]
    fn exports_tiptap_json_to_clean_markdown() {
        let dir = tempdir().expect("dir");
        let db = Database::open(dir.path()).expect("db");
        let json = r#"{
            "type": "doc",
            "content": [
                {"type": "heading", "attrs": {"level": 2}, "content": [{"type": "text", "text": "Yapılacaklar"}]},
                {"type": "paragraph", "content": [
                    {"type": "text", "text": "Önemli ", "marks": [{"type": "bold"}]},
                    {"type": "text", "text": "not", "marks": [{"type": "italic"}]}
                ]},
                {"type": "taskList", "content": [
                    {"type": "taskItem", "attrs": {"checked": true}, "content": [{"type": "paragraph", "content": [{"type": "text", "text": "Bitti"}]}]},
                    {"type": "taskItem", "attrs": {"checked": false}, "content": [{"type": "paragraph", "content": [{"type": "text", "text": "Bekliyor"}]}]}
                ]}
            ]
        }"#;

        let note = db
            .create_note(CreateNoteInput {
                title: Some("Sprint".to_string()),
                content_json: Some(json.to_string()),
                content_text: Some("Yapılacaklar".to_string()),
                ..Default::default()
            })
            .expect("create");

        let md_path = dir.path().join("sprint.md");
        export_note_to_file(&note, ExportFormat::Md, &md_path).expect("export md");
        let output = fs::read_to_string(&md_path).expect("read md");
        assert!(output.contains("## Yapılacaklar"));
        assert!(output.contains("**Önemli ***not*"));
        assert!(output.contains("- [x] Bitti"));
        assert!(output.contains("- [ ] Bekliyor"));
    }
}
