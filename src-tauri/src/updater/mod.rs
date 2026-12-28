use crate::db::Database;
use crate::domain::error::AppResult;

pub fn create_pre_update_backup(db: &Database) -> AppResult<String> {
    let path = db.create_backup("pre-update")?;
    Ok(path.to_string_lossy().into_owned())
}
