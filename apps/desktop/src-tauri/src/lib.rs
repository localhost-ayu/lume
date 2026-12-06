mod database;
mod exports;
mod profiles;
mod snapshots;
mod vault;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            let root = app.path().app_data_dir()?;
            let profiles = profiles::Profiles::load(&root);
            let database = database::Database::new(&profiles.active_dir(), profiles.open_active());
            app.manage(database);
            app.manage(profiles);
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
            snapshots::snapshot_clear,
            snapshots::snapshot_folder,
            profiles::profiles_list,
            profiles::profile_create,
            profiles::profile_update,
            profiles::profile_switch,
            profiles::profile_remove,
            profiles::profile_retire_primary
        ])
        .run(tauri::generate_context!())
        .expect("error while running Lume");
}
