use std::fs;
use std::path::{Path, PathBuf};
use tauri::State;

use crate::database::Database;
use crate::vault::{SecretKey, is_sealed, seal, unseal};

const INDEX_FILE: &str = "timeline.json";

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

fn is_database_backup(name: &str) -> bool {
    name.starts_with("lume-") && name.ends_with(".sqlite")
}

fn clear(dir: &Path) -> Result<(), String> {
    let Ok(entries) = fs::read_dir(dir) else {
        return Ok(());
    };
    for entry in entries.filter_map(Result::ok) {
        let name = entry.file_name().to_string_lossy().into_owned();
        if is_snapshot_name(&name) || is_database_backup(&name) {
            fs::remove_file(entry.path()).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

#[tauri::command]
pub fn snapshot_read(
    database: State<'_, Database>,
    name: String,
) -> Result<Option<String>, String> {
    database.with_session(|session| read(&session.backups_dir(), session.snapshot_key(), &name))
}

#[tauri::command]
pub fn snapshot_write(
    database: State<'_, Database>,
    name: String,
    contents: String,
) -> Result<(), String> {
    database.with_session(|session| {
        write(
            &session.backups_dir(),
            session.snapshot_key(),
            &name,
            &contents,
        )
    })
}

#[tauri::command]
pub fn snapshot_remove(database: State<'_, Database>, name: String) -> Result<(), String> {
    database.with_session(|session| remove(&session.backups_dir(), &name))
}

#[tauri::command]
pub fn snapshot_clear(database: State<'_, Database>) -> Result<(), String> {
    database.with_session(|session| clear(&session.backups_dir()))
}

#[tauri::command]
pub fn snapshot_folder(database: State<'_, Database>) -> Result<String, String> {
    database.with_session(|session| Ok(session.backups_dir().to_string_lossy().into_owned()))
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
    fn clears_snapshots_and_database_backups_only() {
        let dir = std::env::temp_dir().join(format!("lume-clear-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        for name in [
            "timeline.json",
            "snapshot-1.json",
            "lume-00000000000000000001.sqlite",
            "notes.txt",
        ] {
            fs::write(dir.join(name), "x").unwrap();
        }
        clear(&dir).unwrap();
        let left: Vec<String> = fs::read_dir(&dir)
            .unwrap()
            .filter_map(Result::ok)
            .map(|entry| entry.file_name().to_string_lossy().into_owned())
            .collect();
        assert_eq!(left, vec!["notes.txt".to_string()]);
        fs::remove_dir_all(&dir).unwrap();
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
