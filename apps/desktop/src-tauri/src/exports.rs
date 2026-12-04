use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

pub fn is_safe_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 120
        && !name.starts_with('.')
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
}

pub fn available_path(dir: &Path, name: &str) -> PathBuf {
    let candidate = dir.join(name);
    if !candidate.exists() {
        return candidate;
    }
    let (stem, extension) = match name.rsplit_once('.') {
        Some((stem, extension)) => (stem, format!(".{extension}")),
        None => (name, String::new()),
    };
    (2..)
        .map(|index| dir.join(format!("{stem}-{index}{extension}")))
        .find(|path| !path.exists())
        .expect("an unused file name")
}

fn save(dir: &Path, name: &str, contents: impl AsRef<[u8]>) -> Result<PathBuf, String> {
    if !is_safe_name(name) {
        return Err(format!("invalid file name: {name}"));
    }
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let path = available_path(dir, name);
    fs::write(&path, contents).map_err(|e| e.to_string())?;
    Ok(path)
}

pub fn export_dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .download_dir()
        .or_else(|_| app.path().document_dir())
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn save_export(app: AppHandle, file_name: String, contents: String) -> Result<String, String> {
    let dir = export_dir(&app)?;
    save(&dir, &file_name, contents).map(|path| path.to_string_lossy().into_owned())
}

#[tauri::command]
pub fn save_export_bytes(
    app: AppHandle,
    file_name: String,
    contents: Vec<u8>,
) -> Result<String, String> {
    let dir = export_dir(&app)?;
    save(&dir, &file_name, contents).map(|path| path.to_string_lossy().into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(label: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("lume-exports-{label}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        dir
    }

    #[test]
    fn rejects_names_that_leave_the_folder() {
        for name in [
            "../x.json",
            "a/b.json",
            "a\\b.json",
            ".hidden",
            "",
            "c:x.json",
        ] {
            assert!(!is_safe_name(name), "{name}");
        }
        assert!(is_safe_name("lume-backup-2026-12-03.json"));
    }

    #[test]
    fn never_overwrites_an_existing_file() {
        let dir = temp_dir("overwrite");
        let first = save(&dir, "lume.json", "1").unwrap();
        let second = save(&dir, "lume.json", "2").unwrap();
        assert_eq!(first.file_name().unwrap(), "lume.json");
        assert_eq!(second.file_name().unwrap(), "lume-2.json");
        assert_eq!(fs::read_to_string(first).unwrap(), "1");
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn writes_binary_contents_as_is() {
        let dir = temp_dir("binary");
        let bytes = vec![0x89, b'P', b'N', b'G', 0, 255];
        let path = save(&dir, "lume.png", &bytes).unwrap();
        assert_eq!(fs::read(path).unwrap(), bytes);
        fs::remove_dir_all(dir).unwrap();
    }
}
