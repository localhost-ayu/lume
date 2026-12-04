use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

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

fn read(dir: &Path, name: &str) -> Result<Option<String>, String> {
    let path = checked(dir, name)?;
    if !path.exists() {
        return Ok(None);
    }
    fs::read_to_string(path)
        .map(Some)
        .map_err(|e| e.to_string())
}

fn write(dir: &Path, name: &str, contents: &str) -> Result<(), String> {
    let path = checked(dir, name)?;
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let partial = dir.join(format!("{name}.partial"));
    fs::write(&partial, contents).map_err(|e| e.to_string())?;
    fs::rename(&partial, path).map_err(|e| e.to_string())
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
pub fn snapshot_read(app: AppHandle, name: String) -> Result<Option<String>, String> {
    read(&snapshots_dir(&app)?, &name)
}

#[tauri::command]
pub fn snapshot_write(app: AppHandle, name: String, contents: String) -> Result<(), String> {
    write(&snapshots_dir(&app)?, &name, &contents)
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
        assert_eq!(read(&dir, "timeline.json").unwrap(), None);
        write(&dir, "timeline.json", "[]").unwrap();
        write(&dir, "timeline.json", "[1]").unwrap();
        assert_eq!(read(&dir, "timeline.json").unwrap().as_deref(), Some("[1]"));
        remove(&dir, "timeline.json").unwrap();
        remove(&dir, "timeline.json").unwrap();
        assert_eq!(read(&dir, "timeline.json").unwrap(), None);
        fs::remove_dir_all(&dir).unwrap();
    }
}
