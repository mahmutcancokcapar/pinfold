pub mod vault;

use argon2::password_hash::rand_core::OsRng;
use argon2::password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString};
use argon2::Argon2;
use rand::Rng;

use crate::domain::error::{AppResult, PinfoldError};

const RECOVERY_ALPHABET: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

pub fn validate_pin(pin: &str) -> AppResult<()> {
    let trimmed = pin.trim();
    if trimmed.len() < 4 || trimmed.len() > 12 {
        return Err(PinfoldError::Validation(
            "PIN 4 ile 12 karakter arasında olmalıdır.".to_string(),
        ));
    }
    if !trimmed.chars().all(|c| c.is_ascii_alphanumeric()) {
        return Err(PinfoldError::Validation(
            "PIN yalnızca harf ve rakam içerebilir.".to_string(),
        ));
    }
    Ok(())
}

pub fn hash_secret(secret: &str) -> AppResult<String> {
    let salt = SaltString::generate(&mut OsRng);
    Argon2::default()
        .hash_password(secret.trim().as_bytes(), &salt)
        .map(|h| h.to_string())
        .map_err(|e| PinfoldError::Security(e.to_string()))
}

pub fn verify_secret(secret: &str, encoded_hash: &str) -> bool {
    let Ok(parsed) = PasswordHash::new(encoded_hash) else {
        return false;
    };
    Argon2::default()
        .verify_password(secret.trim().as_bytes(), &parsed)
        .is_ok()
}

pub fn generate_recovery_code() -> String {
    let mut rng = rand::thread_rng();
    let mut groups = Vec::with_capacity(3);
    for _ in 0..3 {
        let mut group = String::with_capacity(4);
        for _ in 0..4 {
            let idx = rng.gen_range(0..RECOVERY_ALPHABET.len());
            group.push(RECOVERY_ALPHABET[idx] as char);
        }
        groups.push(group);
    }
    format!("PF-{}", groups.join("-"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hashes_and_verifies_pin() {
        let hash = hash_secret("2468").expect("hash");
        assert!(verify_secret("2468", &hash));
        assert!(!verify_secret("1357", &hash));
    }

    #[test]
    fn generates_formatted_recovery_code() {
        let code = generate_recovery_code();
        assert!(code.starts_with("PF-"));
        assert_eq!(code.len(), 17);
    }
}
