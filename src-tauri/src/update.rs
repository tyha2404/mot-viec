//! In-app update: reads `latest.json` from the newest GitHub release (the
//! endpoint and public key are in `tauri.conf.json`), then downloads the
//! signed `.app` archive, swaps it in and restarts.

use std::sync::Mutex;

use serde::Serialize;
use tauri::{AppHandle, Emitter, State};
use tauri_plugin_updater::{Update, UpdaterExt};

use crate::state::AppState;

type R<T> = Result<T, String>;

/// The release found by the last check, installed by `install_update`.
#[derive(Default)]
pub struct PendingUpdate(Mutex<Option<Update>>);

#[derive(Serialize)]
pub struct UpdateInfo {
    version: String,
    current_version: String,
    /// "What's new", from `latest.json`.
    notes: Option<String>,
}

#[derive(Clone, Serialize)]
struct Progress {
    downloaded: u64,
    total: Option<u64>,
}

fn check_failed(e: &dyn std::fmt::Display) -> String {
    eprintln!("update check: {e}");
    format!("Không kiểm tra được bản mới ({e}).")
}

fn failed(e: &dyn std::fmt::Display) -> String {
    eprintln!("update install: {e}");
    format!("Chưa cập nhật trong app được ({e}). Dùng lệnh cài trong Cài đặt → Phiên bản.")
}

async fn find(app: &AppHandle) -> R<Option<Update>> {
    app.updater()
        .map_err(|e| check_failed(&e))?
        .check()
        .await
        .map_err(|e| check_failed(&e))
}

/// None when this is the newest version; an error when the check cannot run
/// (offline, no release yet).
#[tauri::command]
pub async fn check_update(app: AppHandle, pending: State<'_, PendingUpdate>) -> R<Option<UpdateInfo>> {
    let found = find(&app).await?;
    let info = found.as_ref().map(|u| UpdateInfo {
        version: u.version.clone(),
        current_version: u.current_version.clone(),
        notes: u.body.clone().filter(|n| !n.trim().is_empty()),
    });
    *pending.0.lock().unwrap() = found;
    Ok(info)
}

/// Installs the release found by `check_update` and restarts. Refuses while a
/// focus session runs, so an update never cuts one off.
#[tauri::command]
pub async fn install_update(
    app: AppHandle,
    state: State<'_, AppState>,
    pending: State<'_, PendingUpdate>,
) -> R<()> {
    if state.focus.lock().unwrap().as_ref().is_some_and(|a| a.kind == crate::focus::Kind::Focus) {
        return Err("Đang tập trung. Xong phiên rồi hãy cập nhật.".into());
    }
    let found = pending.0.lock().unwrap().clone();
    let update = match found {
        Some(u) => u,
        None => find(&app).await?.ok_or("Đang là bản mới nhất.")?,
    };
    let mut downloaded = 0u64;
    update
        .download_and_install(
            |chunk, total| {
                downloaded += chunk as u64;
                let _ = app.emit("update-progress", Progress { downloaded, total });
            },
            || {},
        )
        .await
        .map_err(|e| failed(&e))?;
    // The exit handler in lib.rs ends any break and lifts the site block.
    app.restart();
}
