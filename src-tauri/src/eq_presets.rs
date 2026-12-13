use serde_json::Value;
use std::{fs, sync::Mutex};
use tauri::{AppHandle, Manager};

static WRITE_LOCK: Mutex<()> = Mutex::new(());

fn path(app: &AppHandle) -> Result<std::path::PathBuf, String> {
    Ok(app.path().app_local_data_dir().map_err(|e| e.to_string())?.join("eq-presets.json"))
}

#[tauri::command]
pub fn read_eq_presets(app: AppHandle) -> Result<Option<Value>, String> {
    match fs::read(path(&app)?) {
        Ok(bytes) => Ok(serde_json::from_slice(&bytes).ok()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
pub fn write_eq_presets(app: AppHandle, library: Value) -> Result<(), String> {
    let _lock = WRITE_LOCK.lock().map_err(|e| e.to_string())?;
    let path = path(&app)?;
    fs::create_dir_all(path.parent().unwrap()).map_err(|e| e.to_string())?;
    let temp = path.with_extension("tmp");
    let bytes = serde_json::to_vec_pretty(&library).map_err(|e| e.to_string())?;
    fs::write(&temp, bytes).map_err(|e| e.to_string())?;
    fs::rename(temp, path).map_err(|e| e.to_string())
}
