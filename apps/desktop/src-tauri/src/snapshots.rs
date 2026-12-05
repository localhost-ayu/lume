use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager, State};

use crate::database::UNAVAILABLE;
use crate::vault::{SecretKey, is_sealed, seal, unseal};

const INDEX_FILE: &str = "timeline.json";

pub struct SnapshotKey(pub Option<SecretKey>);

impl SnapshotKey {
    fn get(&self) -> Result<&SecretKey, String> {
        self.0
            .as_ref()
            .ok_or_else(|| format!("{UNAVAILABLE}: no snapshot key"))
    }
}

fn is_snapshot_name(name: &str) -> bool {
    let shaped = name == INDEX_FILE || (name.starts_with("snapshot-") && name.ends_with(".json"));
    shaped
        && name.len() <= 80
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '.'))
}

fn checked(dir: &Path, name: &str) -> Result<PathBuf, String> {
    if is_snapshot_name(name) {
        Ok(dir.join(name))
    } else {
        Err(format!("invalid snapshot name: {name}"))
    }
}

fn read(dir: &Path, key: &SecretKey, name: &str) -> Result<Option<String>, String> {
    let path = checked(dir, name)?;
    if !path.exists() {
        return Ok(None);
    }
    let bytes = fs::read(path).map_err(|e| e.to_string())?;
    let plain = if is_sealed(&bytes) {
        unseal(key, &bytes)?
    } else {
        bytes
    };
    String::from_utf8(plain)
        .map(Some)
        .map_err(|e| e.to_string())
}

fn write(dir: &Path, key: &SecretKey, name: &str, contents: &str) -> Result<(), String> {
    let path = checked(dir, name)?;
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let partial = dir.join(format!("{name}.partial"));
    fs::write(&partial, seal(key, contents.as_bytes())?).map_err(|e| e.to_string())?;
    fs::rename(&partial, path).map_err(|e| e.to_string())
}

pub fn seal_plain_snapshots(dir: &Path, key: &SecretKey) -> Result<(), String> {
    let Ok(entries) = fs::read_dir(dir) else {
        return Ok(());
    };
    for entry in entries.filter_map(Result::ok) {
        let name = entry.file_name().to_string_lossy().into_owned();
        if !is_snapshot_name(&name) {
            continue;
        }
        let bytes = fs::read(entry.path()).map_err(|e| e.to_string())?;
        if !is_sealed(&bytes) {
            let text = String::from_utf8(bytes).map_err(|e| e.to_string())?;
            write(dir, key, &name, &text)?;
        }
    }
    Ok(())
}

fn remove(dir: &Path, name: &str) -> Result<(), String> {
    let path = checked(dir, name)?;
    if path.exists() {
        fs::remove_file(path).map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub fn snapshots_dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map(|dir| dir.join("backups"))
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn snapshot_read(
    app: AppHandle,
    key: State<'_, SnapshotKey>,
    name: String,
) -> Result<Option<String>, String> {
    read(&snapshots_dir(&app)?, key.get()?, &name)
}

#[tauri::command]
pub fn snapshot_write(
    app: AppHandle,
    key: State<'_, SnapshotKey>,
    name: String,
    contents: String,
) -> Result<(), String> {
    write(&snapshots_dir(&app)?, key.get()?, &name, &contents)
}

#[tauri::command]
pub fn snapshot_remove(app: AppHandle, name: String) -> Result<(), String> {
    remove(&snapshots_dir(&app)?, &name)
}

#[tauri::command]
pub fn snapshot_folder(app: AppHandle) -> Result<String, String> {
    snapshots_dir(&app).map(|dir| dir.to_string_lossy().into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_only_snapshot_names() {
        for name in [
            "../timeline.json",
            "snapshot-1/2.json",
            "snapshot-1.sqlite",
            "lume.sqlite",
            "snapshot-..\\x.json",
            "",
        ] {
            assert!(!is_snapshot_name(name), "{name}");
        }
        assert!(is_snapshot_name("timeline.json"));
        assert!(is_snapshot_name("snapshot-20261203120000000.json"));
    }

    #[test]
    fn writes_reads_and_removes() {
        let dir = std::env::temp_dir().join(format!("lume-snapshots-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let key = crate::vault::new_key();
        assert_eq!(read(&dir, &key, "timeline.json").unwrap(), None);
        write(&dir, &key, "timeline.json", "[]").unwrap();
        write(&dir, &key, "timeline.json", "[1]").unwrap();
        assert_eq!(
            read(&dir, &key, "timeline.json").unwrap().as_deref(),
            Some("[1]")
        );
        assert!(is_sealed(&fs::read(dir.join("timeline.json")).unwrap()));
        remove(&dir, "timeline.json").unwrap();
        remove(&dir, "timeline.json").unwrap();
        assert_eq!(read(&dir, &key, "timeline.json").unwrap(), None);
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn seals_snapshots_that_were_saved_plain() {
        let dir = std::env::temp_dir().join(format!("lume-plain-snapshots-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("snapshot-1.json"), "{\"tables\":{}}").unwrap();
        fs::write(dir.join("notes.txt"), "keep").unwrap();
        let key = crate::vault::new_key();
        assert_eq!(
            read(&dir, &key, "snapshot-1.json").unwrap().as_deref(),
            Some("{\"tables\":{}}")
        );
        seal_plain_snapshots(&dir, &key).unwrap();
        assert!(is_sealed(&fs::read(dir.join("snapshot-1.json")).unwrap()));
        assert_eq!(fs::read(dir.join("notes.txt")).unwrap(), b"keep");
        assert_eq!(
            read(&dir, &key, "snapshot-1.json").unwrap().as_deref(),
            Some("{\"tables\":{}}")
        );
        fs::remove_dir_all(&dir).unwrap();
    }
}
