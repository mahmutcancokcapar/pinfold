use serde::Serialize;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum PinfoldError {
    #[error("Veritabanı hatası: {0}")]
    Database(#[from] rusqlite::Error),
    #[error("Dosya sistemi hatası: {0}")]
    Io(#[from] std::io::Error),
    #[error("Not bulunamadı: {0}")]
    NotFound(String),
    #[error("Geçersiz girdi: {0}")]
    Validation(String),
    #[error("Pencere hatası: {0}")]
    Window(String),
    #[error("Kısayol kaydedilemedi: {0}")]
    Shortcut(String),
    #[error("Yedekleme hatası: {0}")]
    Backup(String),
    #[error("Güvenlik hatası: {0}")]
    Security(String),
    #[error("İç durum kilidi alınamadı")]
    LockPoisoned,
}

impl Serialize for PinfoldError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        serializer.serialize_str(&self.to_string())
    }
}

pub type AppResult<T> = Result<T, PinfoldError>;
