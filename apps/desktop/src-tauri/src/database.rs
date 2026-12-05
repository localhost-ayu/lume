use rusqlite::types::{Value as SqlValue, ValueRef};
use rusqlite::{Connection, params_from_iter};
use serde::Deserialize;
use serde_json::{Map, Value};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager, State};

use crate::exports::{available_path, export_dir, is_safe_name};
use crate::vault::{SecretKey, to_hex};

const DATABASE_FILE: &str = "lume.sqlite";
const BACKUPS_TO_KEEP: usize = 5;
const PLAIN_HEADER: &[u8] = b"SQLite format 3\0";
pub const UNAVAILABLE: &str = "database-unavailable";

pub struct Database {
    connection: Mutex<Option<Connection>>,
    failure: Option<String>,
    key: String,
    backups_dir: PathBuf,
}

impl Database {
    pub fn open(dir: &Path, key: &SecretKey) -> Result<Self, String> {
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
        let key = key_literal(key);
        let path = dir.join(DATABASE_FILE);
        let backups_dir = dir.join("backups");
        if is_plain_database(&path) {
            encrypt_in_place(&path, &key)?;
        }
        encrypt_plain_backups(&backups_dir, &key)?;
        let connection = Connection::open(&path).map_err(|e| e.to_string())?;
        unlock(&connection, &key).map_err(|_| {
            format!("{UNAVAILABLE}: the key in the system vault does not open the database")
        })?;
        configure(&connection).map_err(|e| e.to_string())?;
        Ok(Self {
            connection: Mutex::new(Some(connection)),
            failure: None,
            key,
            backups_dir,
        })
    }

    pub fn unavailable(reason: String) -> Self {
        Self {
            connection: Mutex::new(None),
            failure: Some(reason),
            key: String::new(),
            backups_dir: PathBuf::new(),
        }
    }

    fn with_connection<T>(
        &self,
        action: impl FnOnce(&mut Connection) -> Result<T, String>,
    ) -> Result<T, String> {
        let mut guard = self
            .connection
            .lock()
            .map_err(|_| "database lock poisoned".to_string())?;
        match guard.as_mut() {
            Some(connection) => action(connection),
            None => Err(format!(
                "{UNAVAILABLE}: {}",
                self.failure.as_deref().unwrap_or("not open")
            )),
        }
    }
}

fn key_literal(key: &SecretKey) -> String {
    format!("x'{}'", to_hex(key))
}

fn unlock(connection: &Connection, key: &str) -> rusqlite::Result<()> {
    connection.pragma_update(None, "key", key)?;
    connection.query_row("SELECT count(*) FROM sqlite_master", [], |_| Ok(()))
}

fn is_plain_database(path: &Path) -> bool {
    let mut header = [0u8; 16];
    fs::File::open(path)
        .and_then(|mut file| std::io::Read::read_exact(&mut file, &mut header))
        .is_ok_and(|()| header == PLAIN_HEADER)
}

fn copy_with_key(connection: &Connection, target: &Path, key: &str) -> Result<(), String> {
    connection
        .execute(
            "ATTACH DATABASE ?1 AS target KEY ?2",
            [target.to_string_lossy().into_owned(), key.to_string()],
        )
        .map_err(|e| e.to_string())?;
    let exported = connection.query_row("SELECT sqlcipher_export('target')", [], |_| Ok(()));
    let detached = connection.execute("DETACH DATABASE target", []);
    exported.map_err(|e| e.to_string())?;
    detached.map_err(|e| e.to_string())?;
    Ok(())
}

fn encrypt_in_place(path: &Path, key: &str) -> Result<(), String> {
    let partial = path.with_extension("sqlite.encrypting");
    let _ = fs::remove_file(&partial);
    {
        let plain = Connection::open(path).map_err(|e| e.to_string())?;
        plain
            .pragma_update(None, "journal_mode", "DELETE")
            .map_err(|e| e.to_string())?;
        copy_with_key(&plain, &partial, key)?;
    }
    {
        let check = Connection::open(&partial).map_err(|e| e.to_string())?;
        unlock(&check, key).map_err(|e| e.to_string())?;
    }
    fs::rename(&partial, path).map_err(|e| e.to_string())?;
    for suffix in ["-wal", "-shm"] {
        let _ = fs::remove_file(PathBuf::from(format!("{}{suffix}", path.display())));
    }
    Ok(())
}

fn encrypt_plain_backups(dir: &Path, key: &str) -> Result<(), String> {
    let Ok(entries) = fs::read_dir(dir) else {
        return Ok(());
    };
    for path in entries.filter_map(|entry| entry.ok().map(|entry| entry.path())) {
        if is_backup_file(&path) && is_plain_database(&path) {
            encrypt_in_place(&path, key)?;
        }
    }
    Ok(())
}

fn is_backup_file(path: &Path) -> bool {
    path.file_name()
        .and_then(|name| name.to_str())
        .is_some_and(|name| name.starts_with("lume-") && name.ends_with(".sqlite"))
}

#[derive(Deserialize)]
pub struct Statement {
    sql: String,
    #[serde(default)]
    params: Vec<Value>,
}

fn configure(connection: &Connection) -> rusqlite::Result<()> {
    connection.pragma_update(None, "journal_mode", "WAL")?;
    connection.pragma_update(None, "foreign_keys", "ON")
}

fn to_sql(value: &Value) -> Result<SqlValue, String> {
    match value {
        Value::Null => Ok(SqlValue::Null),
        Value::Bool(flag) => Ok(SqlValue::Integer(i64::from(*flag))),
        Value::Number(number) => number
            .as_i64()
            .map(SqlValue::Integer)
            .or_else(|| number.as_f64().map(SqlValue::Real))
            .ok_or_else(|| format!("unsupported number: {number}")),
        Value::String(text) => Ok(SqlValue::Text(text.clone())),
        other => Err(format!("unsupported parameter: {other}")),
    }
}

fn to_json(value: ValueRef<'_>) -> Value {
    match value {
        ValueRef::Null | ValueRef::Blob(_) => Value::Null,
        ValueRef::Integer(number) => Value::from(number),
        ValueRef::Real(number) => Value::from(number),
        ValueRef::Text(text) => Value::from(String::from_utf8_lossy(text).into_owned()),
    }
}

fn sql_params(params: &[Value]) -> Result<Vec<SqlValue>, String> {
    params.iter().map(to_sql).collect()
}

fn select(
    connection: &Connection,
    sql: &str,
    params: &[Value],
) -> Result<Vec<Map<String, Value>>, String> {
    let mut statement = connection.prepare(sql).map_err(|e| e.to_string())?;
    let names: Vec<String> = statement.column_names().map(String::from).collect();
    let mut rows = statement
        .query(params_from_iter(sql_params(params)?))
        .map_err(|e| e.to_string())?;
    let mut result = Vec::new();
    while let Some(row) = rows.next().map_err(|e| e.to_string())? {
        let mut object = Map::new();
        for (index, name) in names.iter().enumerate() {
            let value = row.get_ref(index).map_err(|e| e.to_string())?;
            object.insert(name.clone(), to_json(value));
        }
        result.push(object);
    }
    Ok(result)
}

fn batch(connection: &mut Connection, statements: &[Statement]) -> Result<(), String> {
    let transaction = connection.transaction().map_err(|e| e.to_string())?;
    for statement in statements {
        transaction
            .execute(
                &statement.sql,
                params_from_iter(sql_params(&statement.params)?),
            )
            .map_err(|e| e.to_string())?;
    }
    transaction.commit().map_err(|e| e.to_string())
}

fn backup(connection: &Connection, dir: &Path, key: &str, stamp: u128) -> Result<PathBuf, String> {
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let target = dir.join(format!("lume-{stamp:020}.sqlite"));
    copy_with_key(connection, &target, key)?;
    rotate_backups(dir)?;
    Ok(target)
}

fn rotate_backups(dir: &Path) -> Result<(), String> {
    let mut backups: Vec<PathBuf> = fs::read_dir(dir)
        .map_err(|e| e.to_string())?
        .filter_map(|entry| entry.ok().map(|entry| entry.path()))
        .filter(|path| is_backup_file(path))
        .collect();
    backups.sort();
    let excess = backups.len().saturating_sub(BACKUPS_TO_KEEP);
    for path in backups.into_iter().take(excess) {
        fs::remove_file(path).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub async fn db_select(
    database: State<'_, Database>,
    sql: String,
    params: Vec<Value>,
) -> Result<Vec<Map<String, Value>>, String> {
    database.with_connection(|connection| select(connection, &sql, &params))
}

#[tauri::command]
pub async fn db_batch(
    database: State<'_, Database>,
    statements: Vec<Statement>,
) -> Result<(), String> {
    database.with_connection(|connection| batch(connection, &statements))
}

#[tauri::command]
pub async fn db_backup(database: State<'_, Database>) -> Result<String, String> {
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_millis();
    let dir = database.backups_dir.clone();
    database.with_connection(|connection| {
        backup(connection, &dir, &database.key, stamp)
            .map(|path| path.to_string_lossy().into_owned())
    })
}

fn export_copy(connection: &Connection, dir: &Path, name: &str) -> Result<PathBuf, String> {
    if !is_safe_name(name) {
        return Err(format!("invalid file name: {name}"));
    }
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let target = available_path(dir, name);
    copy_with_key(connection, &target, "")?;
    Ok(target)
}

#[tauri::command]
pub async fn db_export(
    app: AppHandle,
    database: State<'_, Database>,
    file_name: String,
) -> Result<String, String> {
    let dir = export_dir(&app)?;
    database.with_connection(|connection| {
        export_copy(connection, &dir, &file_name).map(|path| path.to_string_lossy().into_owned())
    })
}

fn set_aside(dir: &Path, stamp: u128) -> Result<PathBuf, String> {
    let path = dir.join(DATABASE_FILE);
    let target = dir.join(format!("lume-locked-{stamp:020}.sqlite"));
    fs::rename(&path, &target).map_err(|e| e.to_string())?;
    for suffix in ["-wal", "-shm"] {
        let _ = fs::remove_file(PathBuf::from(format!("{}{suffix}", path.display())));
    }
    Ok(target)
}

#[tauri::command]
pub fn db_set_aside(app: AppHandle, database: State<'_, Database>) -> Result<String, String> {
    if database.failure.is_none() {
        return Err("the database is open".to_string());
    }
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_millis();
    set_aside(&dir, stamp).map(|path| path.to_string_lossy().into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn statement(sql: &str, params: Vec<Value>) -> Statement {
        Statement {
            sql: sql.to_string(),
            params,
        }
    }

    fn memory() -> Connection {
        let connection = Connection::open_in_memory().unwrap();
        configure(&connection).unwrap();
        connection
    }

    fn temp_dir(label: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("lume-{label}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn plain_database(path: &Path) {
        let connection = Connection::open(path).unwrap();
        connection
            .execute_batch(
                "PRAGMA journal_mode = WAL; CREATE TABLE t (a TEXT); INSERT INTO t VALUES ('padaria');",
            )
            .unwrap();
    }

    fn count(database: &Database) -> Value {
        database
            .with_connection(|connection| select(connection, "SELECT COUNT(*) AS n FROM t", &[]))
            .unwrap()[0]["n"]
            .clone()
    }

    #[test]
    fn encrypts_a_plain_database_and_its_backups_on_open() {
        let dir = temp_dir("encrypt");
        plain_database(&dir.join(DATABASE_FILE));
        fs::create_dir_all(dir.join("backups")).unwrap();
        plain_database(&dir.join("backups").join("lume-00000000000000000001.sqlite"));
        let key = crate::vault::new_key();
        let database = Database::open(&dir, &key).unwrap();
        assert_eq!(count(&database), json!(1));
        assert!(!is_plain_database(&dir.join(DATABASE_FILE)));
        assert!(!is_plain_database(
            &dir.join("backups").join("lume-00000000000000000001.sqlite")
        ));
        let raw = fs::read(dir.join(DATABASE_FILE)).unwrap();
        assert!(!raw.windows(7).any(|window| window == b"padaria"));
        drop(database);
        let reopened = Database::open(&dir, &key).unwrap();
        assert_eq!(count(&reopened), json!(1));
        drop(reopened);
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn refuses_a_key_that_does_not_open_the_database() {
        let dir = temp_dir("wrong-key");
        drop(Database::open(&dir, &crate::vault::new_key()).unwrap());
        let before = fs::read(dir.join(DATABASE_FILE)).unwrap();
        let error = Database::open(&dir, &crate::vault::new_key())
            .err()
            .unwrap();
        assert!(error.starts_with(UNAVAILABLE));
        assert_eq!(fs::read(dir.join(DATABASE_FILE)).unwrap(), before);
        let locked = Database::unavailable(error);
        assert!(
            locked
                .with_connection(|_| Ok(()))
                .unwrap_err()
                .starts_with(UNAVAILABLE)
        );
        let aside = set_aside(&dir, 7).unwrap();
        assert_eq!(fs::read(&aside).unwrap(), before);
        assert!(!dir.join(DATABASE_FILE).exists());
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn backs_up_encrypted_and_exports_readable() {
        let dir = temp_dir("backup-export");
        let key = crate::vault::new_key();
        let database = Database::open(&dir, &key).unwrap();
        database
            .with_connection(|connection| {
                batch(connection, &[statement("CREATE TABLE t (a)", vec![])])
            })
            .unwrap();
        let (saved, exported) = database
            .with_connection(|connection| {
                Ok((
                    backup(connection, &dir.join("backups"), &database.key, 1)?,
                    export_copy(connection, &dir.join("exports"), "lume.lume")?,
                ))
            })
            .unwrap();
        assert!(!is_plain_database(&saved));
        let restored = Connection::open(&saved).unwrap();
        unlock(&restored, &key_literal(&key)).unwrap();
        assert!(is_plain_database(&exported));
        drop((database, restored));
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn round_trips_values() {
        let mut connection = memory();
        batch(
            &mut connection,
            &[
                statement("CREATE TABLE t (a INTEGER, b REAL, c TEXT, d TEXT)", vec![]),
                statement(
                    "INSERT INTO t VALUES (?, ?, ?, ?)",
                    vec![json!(-3290), json!(1.5), json!("ifood"), Value::Null],
                ),
            ],
        )
        .unwrap();
        let rows = select(&connection, "SELECT * FROM t WHERE a = ?", &[json!(-3290)]).unwrap();
        assert_eq!(
            Value::Object(rows[0].clone()),
            json!({ "a": -3290, "b": 1.5, "c": "ifood", "d": null })
        );
    }

    #[test]
    fn rolls_back_a_failing_batch() {
        let mut connection = memory();
        batch(&mut connection, &[statement("CREATE TABLE t (a)", vec![])]).unwrap();
        let result = batch(
            &mut connection,
            &[
                statement("INSERT INTO t VALUES (1)", vec![]),
                statement("INSERT INTO missing VALUES (1)", vec![]),
            ],
        );
        assert!(result.is_err());
        let rows = select(&connection, "SELECT COUNT(*) AS n FROM t", &[]).unwrap();
        assert_eq!(rows[0]["n"], json!(0));
    }

    #[test]
    fn rejects_unsupported_params() {
        assert!(to_sql(&json!([1])).is_err());
        assert_eq!(to_sql(&json!(true)).unwrap(), SqlValue::Integer(1));
    }

    #[test]
    fn exports_an_exact_copy_without_overwriting() {
        let dir = std::env::temp_dir().join(format!("lume-export-copy-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let mut connection = memory();
        batch(&mut connection, &[statement("CREATE TABLE t (a)", vec![])]).unwrap();
        let first = export_copy(&connection, &dir, "lume.lume").unwrap();
        let second = export_copy(&connection, &dir, "lume.lume").unwrap();
        assert_ne!(first, second);
        let copy = Connection::open(&first).unwrap();
        assert!(select(&copy, "SELECT * FROM t", &[]).unwrap().is_empty());
        assert!(export_copy(&connection, &dir, "../x.lume").is_err());
        drop(copy);
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn keeps_only_recent_backups() {
        let dir = std::env::temp_dir().join(format!("lume-backup-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let mut connection = memory();
        batch(&mut connection, &[statement("CREATE TABLE t (a)", vec![])]).unwrap();
        for stamp in 1..=7 {
            backup(&connection, &dir, "", stamp).unwrap();
        }
        let mut names: Vec<String> = fs::read_dir(&dir)
            .unwrap()
            .map(|entry| entry.unwrap().file_name().to_string_lossy().into_owned())
            .collect();
        names.sort();
        assert_eq!(names.len(), BACKUPS_TO_KEEP);
        assert!(names[0].ends_with("00000000000000000003.sqlite"));
        fs::remove_dir_all(&dir).unwrap();
    }
}
