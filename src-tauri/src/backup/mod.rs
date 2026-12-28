use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::Path;

use rusqlite::Connection;
use uuid::Uuid;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

use crate::db::Database;
use crate::domain::error::{AppResult, PinfoldError};
use crate::domain::models::{BackupImportResult, ExportFormat, Note};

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
            out.push_str(&note.content_text);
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
}
