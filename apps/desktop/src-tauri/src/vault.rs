use aes_gcm::aead::{Aead, AeadCore, OsRng};
use aes_gcm::{Aes256Gcm, Key, KeyInit, Nonce};
use keyring::Entry;

const SERVICE: &str = "app.lume.desktop";
const DATABASE_KEY: &str = "database-key";
const SNAPSHOT_KEY: &str = "snapshot-key";
const SEALED_MARK: &[u8] = b"LUMEENC1";
const NONCE_LENGTH: usize = 12;

pub type SecretKey = [u8; 32];

pub struct Keys {
    pub database: SecretKey,
    pub snapshots: SecretKey,
}

pub fn load_keys(profile: &str, is_main: bool) -> Result<Keys, String> {
    let name = |base: &str| {
        if is_main {
            base.to_string()
        } else {
            format!("{base}:{profile}")
        }
    };
    Ok(Keys {
        database: stored_key(SERVICE, &name(DATABASE_KEY))?,
        snapshots: stored_key(SERVICE, &name(SNAPSHOT_KEY))?,
    })
}

pub fn forget_keys(profile: &str) -> Result<(), String> {
    for base in [DATABASE_KEY, SNAPSHOT_KEY] {
        let entry = Entry::new(SERVICE, &format!("{base}:{profile}")).map_err(|e| e.to_string())?;
        match entry.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => {}
            Err(error) => return Err(error.to_string()),
        }
    }
    Ok(())
}

fn stored_key(service: &str, name: &str) -> Result<SecretKey, String> {
    let entry = Entry::new(service, name).map_err(|e| e.to_string())?;
    match entry.get_password() {
        Ok(hex) => from_hex(&hex).ok_or_else(|| format!("{name} in the system vault is not a key")),
        Err(keyring::Error::NoEntry) => {
            if let Some(hex) = session_only_key(service, name) {
                entry.set_password(&hex).map_err(|e| e.to_string())?;
                return from_hex(&hex)
                    .ok_or_else(|| format!("{name} in the session keyring is not a key"));
            }
            let key = new_key();
            entry
                .set_password(&to_hex(&key))
                .map_err(|e| e.to_string())?;
            Ok(key)
        }
        Err(error) => Err(error.to_string()),
    }
}

#[cfg(target_os = "linux")]
fn session_only_key(service: &str, name: &str) -> Option<String> {
    let credential =
        keyring::keyutils::KeyutilsCredential::new_with_target(None, service, name).ok()?;
    Entry::new_with_credential(Box::new(credential))
        .get_password()
        .ok()
}

#[cfg(not(target_os = "linux"))]
fn session_only_key(_service: &str, _name: &str) -> Option<String> {
    None
}

pub fn new_key() -> SecretKey {
    Aes256Gcm::generate_key(OsRng).into()
}

pub fn to_hex(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

fn from_hex(text: &str) -> Option<SecretKey> {
    if text.len() != 64 {
        return None;
    }
    let mut key = [0u8; 32];
    for (index, byte) in key.iter_mut().enumerate() {
        *byte = u8::from_str_radix(text.get(index * 2..index * 2 + 2)?, 16).ok()?;
    }
    Some(key)
}

pub fn is_sealed(bytes: &[u8]) -> bool {
    bytes.starts_with(SEALED_MARK)
}

pub fn seal(key: &SecretKey, plain: &[u8]) -> Result<Vec<u8>, String> {
    let cipher = Aes256Gcm::new(Key::<Aes256Gcm>::from_slice(key));
    let nonce = Aes256Gcm::generate_nonce(&mut OsRng);
    let sealed = cipher
        .encrypt(&nonce, plain)
        .map_err(|_| "could not encrypt".to_string())?;
    Ok([SEALED_MARK, nonce.as_slice(), &sealed].concat())
}

pub fn unseal(key: &SecretKey, bytes: &[u8]) -> Result<Vec<u8>, String> {
    let body = bytes
        .strip_prefix(SEALED_MARK)
        .filter(|body| body.len() > NONCE_LENGTH)
        .ok_or_else(|| "not a sealed file".to_string())?;
    let (nonce, sealed) = body.split_at(NONCE_LENGTH);
    Aes256Gcm::new(Key::<Aes256Gcm>::from_slice(key))
        .decrypt(Nonce::from_slice(nonce), sealed)
        .map_err(|_| "the key does not open this file".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trips_hex() {
        let key = new_key();
        assert_eq!(from_hex(&to_hex(&key)), Some(key));
        assert_eq!(from_hex("zz"), None);
        assert_eq!(from_hex(&"g".repeat(64)), None);
    }

    #[test]
    #[ignore = "uses the system vault"]
    fn keeps_a_key_in_the_system_vault() {
        let service = "app.lume.desktop.test";
        let first = stored_key(service, "vault-test").unwrap();
        assert_eq!(stored_key(service, "vault-test").unwrap(), first);
        Entry::new(service, "vault-test")
            .unwrap()
            .delete_credential()
            .unwrap();
    }

    #[test]
    fn seals_and_unseals() {
        let key = new_key();
        let sealed = seal(&key, b"{\"tables\":{}}").unwrap();
        assert!(is_sealed(&sealed));
        assert!(!sealed.windows(6).any(|window| window == b"tables"));
        assert_eq!(unseal(&key, &sealed).unwrap(), b"{\"tables\":{}}");
        assert!(unseal(&new_key(), &sealed).is_err());
        assert!(unseal(&key, b"{}").is_err());
    }
}
