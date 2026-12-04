mod database;
mod exports;
mod snapshots;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            app.manage(database::Database::open(&dir)?);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            database::db_select,
            database::db_batch,
            database::db_backup,
            database::db_export,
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
