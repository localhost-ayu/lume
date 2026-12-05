mod database;
mod exports;
mod snapshots;
mod vault;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            match vault::load_keys() {
                Ok(keys) => {
                    let database = database::Database::open(&dir, &keys.database)
                        .unwrap_or_else(database::Database::unavailable);
                    snapshots::seal_plain_snapshots(&dir.join("backups"), &keys.snapshots)?;
                    app.manage(database);
                    app.manage(snapshots::SnapshotKey(Some(keys.snapshots)));
                }
                Err(reason) => {
                    app.manage(database::Database::unavailable(format!(
                        "the system vault did not give the keys: {reason}"
                    )));
                    app.manage(snapshots::SnapshotKey(None));
                }
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            database::db_select,
            database::db_batch,
            database::db_backup,
            database::db_export,
            database::db_set_aside,
            exports::save_export,
            exports::save_export_bytes,
            snapshots::snapshot_read,
            snapshots::snapshot_write,
            snapshots::snapshot_remove,
            snapshots::snapshot_folder
        ])
        .run(tauri::generate_context!())
        .expect("error while running Lume");
}
