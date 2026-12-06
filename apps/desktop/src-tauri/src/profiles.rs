use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::State;

use crate::database::{Database, Session};
use crate::vault::{forget_keys, load_keys, new_key, to_hex};

const INDEX_FILE: &str = "profiles.json";
pub const MAIN: &str = "main";
const NAME_LIMIT: usize = 40;
const PHOTO_LIMIT: usize = 256 * 1024;

#[derive(Clone, Serialize, Deserialize, PartialEq, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Profile {
    pub id: String,
    pub name: String,
    pub color: Option<String>,
    #[serde(default)]
    pub photo: Option<String>,
    pub created_at: u128,
}

#[derive(Clone, Serialize, Deserialize, PartialEq, Debug)]
pub struct ProfileIndex {
    pub active: String,
    pub profiles: Vec<Profile>,
}

pub struct Profiles {
    root: PathBuf,
    index: Mutex<ProfileIndex>,
}

fn now() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|elapsed| elapsed.as_millis())
        .unwrap_or_default()
}

fn clean_name(name: &str) -> Result<String, String> {
    let name: String = name.trim().chars().take(NAME_LIMIT).collect();
    if name.is_empty() {
        Err("a profile needs a name".to_string())
    } else {
        Ok(name)
    }
}

fn clean_photo(photo: Option<String>) -> Result<Option<String>, String> {
    match photo.filter(|photo| !photo.is_empty()) {
        None => Ok(None),
        Some(photo) if photo.starts_with("data:image/") && photo.len() <= PHOTO_LIMIT => {
            Ok(Some(photo))
        }
        Some(_) => Err("a profile photo must be a small image".to_string()),
    }
}

pub fn read_index(root: &Path) -> ProfileIndex {
    let stored = fs::read_to_string(root.join(INDEX_FILE))
        .ok()
        .and_then(|text| serde_json::from_str::<ProfileIndex>(&text).ok())
        .filter(|index| index.profiles.iter().any(|profile| profile.id == MAIN));
    let mut index = stored.unwrap_or_else(|| ProfileIndex {
        active: MAIN.to_string(),
        profiles: vec![Profile {
            id: MAIN.to_string(),
            name: String::new(),
            color: None,
            photo: None,
            created_at: 0,
        }],
    });
    if !index
        .profiles
        .iter()
        .any(|profile| profile.id == index.active)
    {
        index.active = MAIN.to_string();
    }
    index
}

fn write_index(root: &Path, index: &ProfileIndex) -> Result<(), String> {
    fs::create_dir_all(root).map_err(|e| e.to_string())?;
    let text = serde_json::to_string_pretty(index).map_err(|e| e.to_string())?;
    let partial = root.join(format!("{INDEX_FILE}.partial"));
    fs::write(&partial, text).map_err(|e| e.to_string())?;
    fs::rename(&partial, root.join(INDEX_FILE)).map_err(|e| e.to_string())
}

pub fn profile_dir(root: &Path, id: &str) -> PathBuf {
    if id == MAIN {
        root.to_path_buf()
    } else {
        root.join("profiles").join(id)
    }
}

pub fn open_session(root: &Path, id: &str) -> Result<Session, String> {
    let keys = load_keys(id, id == MAIN)
        .map_err(|reason| format!("the system vault did not give the keys: {reason}"))?;
    Session::open(&profile_dir(root, id), &keys)
}

impl Profiles {
    pub fn load(root: &Path) -> Self {
        Self {
            root: root.to_path_buf(),
            index: Mutex::new(read_index(root)),
        }
    }

    pub fn active_dir(&self) -> PathBuf {
        profile_dir(&self.root, &self.snapshot().active)
    }

    pub fn open_active(&self) -> Result<Session, String> {
        open_session(&self.root, &self.snapshot().active)
    }

    fn snapshot(&self) -> ProfileIndex {
        self.index
            .lock()
            .map(|index| index.clone())
            .unwrap_or_else(|_| read_index(&self.root))
    }

    fn change<T>(
        &self,
        edit: impl FnOnce(&mut ProfileIndex) -> Result<T, String>,
    ) -> Result<T, String> {
        let mut index = self
            .index
            .lock()
            .map_err(|_| "profiles lock poisoned".to_string())?;
        let mut next = index.clone();
        let result = edit(&mut next)?;
        write_index(&self.root, &next)?;
        *index = next;
        Ok(result)
    }

    pub fn create(&self, name: &str, color: Option<String>) -> Result<Profile, String> {
        let name = clean_name(name)?;
        let profile = Profile {
            id: to_hex(&new_key()[..8]),
            name,
            color,
            photo: None,
            created_at: now(),
        };
        fs::create_dir_all(profile_dir(&self.root, &profile.id)).map_err(|e| e.to_string())?;
        let created = profile.clone();
        self.change(|index| {
            index.profiles.push(created);
            Ok(())
        })?;
        Ok(profile)
    }

    pub fn update(
        &self,
        id: &str,
        name: &str,
        color: Option<String>,
        photo: Option<String>,
    ) -> Result<Profile, String> {
        let name = clean_name(name)?;
        let photo = clean_photo(photo)?;
        self.change(|index| {
            let profile = index
                .profiles
                .iter_mut()
                .find(|profile| profile.id == id)
                .ok_or_else(|| format!("no profile {id}"))?;
            profile.name = name;
            profile.color = color;
            profile.photo = photo;
            Ok(profile.clone())
        })
    }

    pub fn remove(&self, id: &str) -> Result<(), String> {
        if id == MAIN {
            return Err("the main profile cannot be removed".to_string());
        }
        self.change(|index| {
            if !index.profiles.iter().any(|profile| profile.id == id) {
                return Err(format!("no profile {id}"));
            }
            index.profiles.retain(|profile| profile.id != id);
            if index.active == id {
                index.active = MAIN.to_string();
            }
            Ok(())
        })?;
        let dir = profile_dir(&self.root, id);
        if dir.is_dir() {
            fs::remove_dir_all(dir).map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    pub fn set_active(&self, id: &str) -> Result<(), String> {
        self.change(|index| {
            if !index.profiles.iter().any(|profile| profile.id == id) {
                return Err(format!("no profile {id}"));
            }
            index.active = id.to_string();
            Ok(())
        })
    }
}

#[tauri::command]
pub fn profiles_list(profiles: State<'_, Profiles>) -> ProfileIndex {
    profiles.snapshot()
}

#[tauri::command]
pub fn profile_create(
    profiles: State<'_, Profiles>,
    name: String,
    color: Option<String>,
) -> Result<Profile, String> {
    profiles.create(&name, color)
}

#[tauri::command]
pub fn profile_update(
    profiles: State<'_, Profiles>,
    id: String,
    name: String,
    color: Option<String>,
    photo: Option<String>,
) -> Result<Profile, String> {
    profiles.update(&id, &name, color, photo)
}

#[tauri::command]
pub async fn profile_switch(
    profiles: State<'_, Profiles>,
    database: State<'_, Database>,
    id: String,
) -> Result<(), String> {
    let previous = profiles.snapshot().active;
    if previous == id {
        return Ok(());
    }
    profiles.set_active(&id)?;
    database.close()?;
    let dir = profile_dir(&profiles.root, &id);
    database.replace(&dir, open_session(&profiles.root, &id))
}

#[tauri::command]
pub async fn profile_remove(
    profiles: State<'_, Profiles>,
    database: State<'_, Database>,
    id: String,
) -> Result<(), String> {
    if id == MAIN {
        return Err("the main profile cannot be removed".to_string());
    }
    let was_active = profiles.snapshot().active == id;
    if was_active {
        database.close()?;
    }
    profiles.remove(&id)?;
    forget_keys(&id)?;
    if was_active {
        database.replace(
            &profile_dir(&profiles.root, MAIN),
            open_session(&profiles.root, MAIN),
        )?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_root(label: &str) -> PathBuf {
        let root =
            std::env::temp_dir().join(format!("lume-profiles-{label}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        root
    }

    #[test]
    fn starts_with_the_main_profile_at_the_root() {
        let root = temp_root("start");
        let index = read_index(&root);
        assert_eq!(index.active, MAIN);
        assert_eq!(index.profiles.len(), 1);
        assert_eq!(profile_dir(&root, MAIN), root);
        fs::write(root.join(INDEX_FILE), "{ broken").unwrap();
        assert_eq!(read_index(&root).active, MAIN);
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn creates_renames_and_activates_profiles() {
        let root = temp_root("create");
        let profiles = Profiles::load(&root);
        assert!(profiles.create("   ", None).is_err());
        let second = profiles
            .create(" Bia ", Some("#9B86F0".to_string()))
            .unwrap();
        assert_eq!(second.name, "Bia");
        assert!(profile_dir(&root, &second.id).starts_with(root.join("profiles")));
        assert!(profile_dir(&root, &second.id).is_dir());
        let photo = "data:image/webp;base64,AAAA".to_string();
        profiles
            .update(&second.id, "Bianca", None, Some(photo.clone()))
            .unwrap();
        assert!(
            profiles
                .update(&second.id, "Bianca", None, Some("file:///x".to_string()))
                .is_err()
        );
        profiles.set_active(&second.id).unwrap();
        assert!(profiles.set_active("nope").is_err());
        let reloaded = read_index(&root);
        assert_eq!(reloaded.active, second.id);
        assert_eq!(reloaded.profiles[1].name, "Bianca");
        assert_eq!(reloaded.profiles[1].photo, Some(photo));
        assert_eq!(
            Profiles::load(&root).active_dir(),
            profile_dir(&root, &second.id)
        );
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn removes_a_profile_and_its_folder_but_never_main() {
        let root = temp_root("remove");
        let profiles = Profiles::load(&root);
        let second = profiles.create("Bia", None).unwrap();
        fs::write(profile_dir(&root, &second.id).join("lume.sqlite"), "x").unwrap();
        profiles.set_active(&second.id).unwrap();
        assert!(profiles.remove(MAIN).is_err());
        profiles.remove(&second.id).unwrap();
        assert!(!profile_dir(&root, &second.id).exists());
        let index = read_index(&root);
        assert_eq!(index.active, MAIN);
        assert_eq!(index.profiles.len(), 1);
        assert!(profiles.remove(&second.id).is_err());
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn falls_back_to_main_when_the_active_profile_is_gone() {
        let root = temp_root("fallback");
        let index = ProfileIndex {
            active: "gone".to_string(),
            profiles: read_index(&root).profiles,
        };
        write_index(&root, &index).unwrap();
        assert_eq!(read_index(&root).active, MAIN);
        fs::remove_dir_all(&root).unwrap();
    }
}
