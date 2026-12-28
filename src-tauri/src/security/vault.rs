use aes_gcm::aead::{Aead, KeyInit};
use aes_gcm::{Aes256Gcm, Nonce};
use argon2::Argon2;
use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use rand::RngCore;
use zeroize::{Zeroize, ZeroizeOnDrop};

use crate::domain::error::{AppResult, PinfoldError};

const ENC_PREFIX: &str = "enc:v1:";
const NONCE_LEN: usize = 12;
const SALT_LEN: usize = 16;

#[derive(Clone, Zeroize, ZeroizeOnDrop)]
pub struct VaultKey([u8; 32]);

impl VaultKey {
    pub fn generate() -> Self {
        let mut bytes = [0u8; 32];
        rand::rngs::OsRng.fill_bytes(&mut bytes);
        Self(bytes)
    }

    pub fn from_bytes(bytes: [u8; 32]) -> Self {
        Self(bytes)
    }

    pub fn as_bytes(&self) -> &[u8; 32] {
        &self.0
    }

    pub fn encrypt_bytes(&self, plaintext: &[u8]) -> AppResult<Vec<u8>> {
        let cipher = Aes256Gcm::new_from_slice(&self.0)
            .map_err(|e| PinfoldError::Security(e.to_string()))?;
        let mut nonce_bytes = [0u8; NONCE_LEN];
        rand::rngs::OsRng.fill_bytes(&mut nonce_bytes);
        let nonce = Nonce::from_slice(&nonce_bytes);
        let ciphertext = cipher
            .encrypt(nonce, plaintext)
            .map_err(|e| PinfoldError::Security(e.to_string()))?;

        let mut out = Vec::with_capacity(NONCE_LEN + ciphertext.len());
        out.extend_from_slice(&nonce_bytes);
        out.extend_from_slice(&ciphertext);
        Ok(out)
    }

    pub fn decrypt_bytes(&self, payload: &[u8]) -> AppResult<Vec<u8>> {
        if payload.len() <= NONCE_LEN {
            return Err(PinfoldError::Security("Geçersiz şifreli veri.".to_string()));
        }
        let cipher = Aes256Gcm::new_from_slice(&self.0)
            .map_err(|e| PinfoldError::Security(e.to_string()))?;
        let nonce = Nonce::from_slice(&payload[..NONCE_LEN]);
        cipher
            .decrypt(nonce, &payload[NONCE_LEN..])
            .map_err(|_| PinfoldError::Security("Şifreli veri çözülemedi.".to_string()))
    }

    pub fn encrypt_string(&self, plaintext: &str) -> AppResult<String> {
        if plaintext.is_empty() {
            return Ok(String::new());
        }
        let encrypted = self.encrypt_bytes(plaintext.as_bytes())?;
        Ok(format!("{}{}", ENC_PREFIX, BASE64.encode(encrypted)))
    }

    pub fn decrypt_string(&self, stored: &str) -> AppResult<String> {
        if stored.is_empty() {
            return Ok(String::new());
        }
        let Some(encoded) = stored.strip_prefix(ENC_PREFIX) else {
            return Ok(stored.to_string());
        };
        let raw = BASE64
            .decode(encoded)
            .map_err(|_| PinfoldError::Security("Bozuk şifreli metin.".to_string()))?;
        let bytes = self.decrypt_bytes(&raw)?;
        String::from_utf8(bytes)
            .map_err(|_| PinfoldError::Security("Çözülen metin geçerli UTF-8 değil.".to_string()))
    }
}

fn derive_kek(secret: &str, salt: &[u8; SALT_LEN]) -> AppResult<VaultKey> {
    let mut kek = [0u8; 32];
    Argon2::default()
        .hash_password_into(secret.trim().as_bytes(), salt, &mut kek)
        .map_err(|e| PinfoldError::Security(e.to_string()))?;
    Ok(VaultKey::from_bytes(kek))
}

pub fn wrap_dek(dek: &VaultKey, secret: &str) -> AppResult<String> {
    let mut salt = [0u8; SALT_LEN];
    rand::rngs::OsRng.fill_bytes(&mut salt);
    let kek = derive_kek(secret, &salt)?;
    let encrypted = kek.encrypt_bytes(dek.as_bytes())?;

    let mut combined = Vec::with_capacity(SALT_LEN + encrypted.len());
    combined.extend_from_slice(&salt);
    combined.extend_from_slice(&encrypted);
    Ok(BASE64.encode(combined))
}

pub fn unwrap_dek(wrapped: &str, secret: &str) -> AppResult<VaultKey> {
    let raw = BASE64
        .decode(wrapped)
        .map_err(|_| PinfoldError::Security("Kasa anahtarı çözülemedi.".to_string()))?;
    if raw.len() <= SALT_LEN + NONCE_LEN {
        return Err(PinfoldError::Security("Geçersiz kasa anahtarı.".to_string()));
    }
    let mut salt = [0u8; SALT_LEN];
    salt.copy_from_slice(&raw[..SALT_LEN]);
    let kek = derive_kek(secret, &salt)?;
    let plain = kek.decrypt_bytes(&raw[SALT_LEN..])?;
    if plain.len() != 32 {
        return Err(PinfoldError::Security("Kasa anahtarı boyutu geçersiz.".to_string()));
    }
    let mut key = [0u8; 32];
    key.copy_from_slice(&plain);
    Ok(VaultKey::from_bytes(key))
}

#[cfg(target_os = "windows")]
pub fn protect_session_dek(dek: &VaultKey) -> AppResult<Vec<u8>> {
    use std::ptr;
    use windows_sys::Win32::Security::Cryptography::{
        CryptProtectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };
    use windows_sys::Win32::Foundation::LocalFree;

    let input = CRYPT_INTEGER_BLOB {
        cbData: 32,
        pbData: dek.as_bytes().as_ptr() as *mut u8,
    };
    let mut output = CRYPT_INTEGER_BLOB {
        cbData: 0,
        pbData: ptr::null_mut(),
    };

    let ok = unsafe {
        CryptProtectData(
            &input,
            ptr::null(),
            ptr::null_mut(),
            ptr::null_mut(),
            ptr::null_mut(),
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut output,
        )
    };
    if ok == 0 || output.pbData.is_null() {
        return Err(PinfoldError::Security("Oturum anahtarı korunamadı.".to_string()));
    }

    let protected = unsafe {
        let slice = std::slice::from_raw_parts(output.pbData, output.cbData as usize);
        let vec = slice.to_vec();
        LocalFree(output.pbData as *mut _);
        vec
    };
    Ok(protected)
}

#[cfg(target_os = "windows")]
pub fn unprotect_session_dek(blob: &[u8]) -> AppResult<VaultKey> {
    use std::ptr;
    use windows_sys::Win32::Security::Cryptography::{
        CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };
    use windows_sys::Win32::Foundation::LocalFree;

    let input = CRYPT_INTEGER_BLOB {
        cbData: blob.len() as u32,
        pbData: blob.as_ptr() as *mut u8,
    };
    let mut output = CRYPT_INTEGER_BLOB {
        cbData: 0,
        pbData: ptr::null_mut(),
    };

    let ok = unsafe {
        CryptUnprotectData(
            &input,
            ptr::null_mut(),
            ptr::null_mut(),
            ptr::null_mut(),
            ptr::null_mut(),
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut output,
        )
    };
    if ok == 0 || output.pbData.is_null() {
        return Err(PinfoldError::Security("Oturum anahtarı çözülemedi.".to_string()));
    }

    let plain = unsafe {
        let slice = std::slice::from_raw_parts(output.pbData, output.cbData as usize);
        let vec = slice.to_vec();
        LocalFree(output.pbData as *mut _);
        vec
    };
    if plain.len() != 32 {
        return Err(PinfoldError::Security("Oturum anahtarı geçersiz.".to_string()));
    }
    let mut bytes = [0u8; 32];
    bytes.copy_from_slice(&plain);
    Ok(VaultKey::from_bytes(bytes))
}

#[cfg(not(target_os = "windows"))]
pub fn protect_session_dek(dek: &VaultKey) -> AppResult<Vec<u8>> {
    Ok(dek.as_bytes().to_vec())
}

#[cfg(not(target_os = "windows"))]
pub fn unprotect_session_dek(blob: &[u8]) -> AppResult<VaultKey> {
    if blob.len() != 32 {
        return Err(PinfoldError::Security("Oturum anahtarı geçersiz.".to_string()));
    }
    let mut bytes = [0u8; 32];
    bytes.copy_from_slice(blob);
    Ok(VaultKey::from_bytes(bytes))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn encrypts_and_decrypts_strings_and_wraps_dek() {
        let dek = VaultKey::generate();
        let cipher = dek.encrypt_string("Gizli Türkçe not: İstanbul").expect("enc");
        assert!(cipher.starts_with(ENC_PREFIX));
        assert!(!cipher.contains("İstanbul"));
        let plain = dek.decrypt_string(&cipher).expect("dec");
        assert_eq!(plain, "Gizli Türkçe not: İstanbul");

        let wrapped = wrap_dek(&dek, "gucluSifre123").expect("wrap");
        let unwrapped = unwrap_dek(&wrapped, "gucluSifre123").expect("unwrap");
        assert_eq!(unwrapped.as_bytes(), dek.as_bytes());
        assert!(unwrap_dek(&wrapped, "yanlisSifre").is_err());
    }

    #[test]
    fn protects_and_unprotects_session_dek() {
        let dek = VaultKey::generate();
        let protected = protect_session_dek(&dek).expect("protect");
        let restored = unprotect_session_dek(&protected).expect("unprotect");
        assert_eq!(restored.as_bytes(), dek.as_bytes());
    }
}
