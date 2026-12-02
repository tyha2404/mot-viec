//! Uninstalling from inside the app: lift the site block and delete the root
//! helper, delete the app itself (the `.app` bundle on macOS, the `.deb`
//! package on Linux), optionally delete the data, then quit.
//!
//! The data goes last, from a small shell process that waits for this one to
//! exit, so the open database and the webview cannot write it back.

use std::path::PathBuf;
use std::process::{Command, Stdio};

use tauri::{AppHandle, Manager, State};

use crate::blocker;
use crate::focus::Kind;
use crate::state::AppState;

type R<T> = Result<T, String>;

const FAIL: &str = "Không gỡ được";
/// `sh -c CLEANER sh <pid> <path>...`: waits up to 30 s for `pid` to exit,
/// then deletes the paths.
const CLEANER: &str = r#"pid=$1; shift; n=0; while kill -0 "$pid" 2>/dev/null && [ "$n" -lt 300 ]; do sleep 0.1; n=$((n+1)); done; rm -rf -- "$@""#;
const NOT_INSTALLED: &str = "Bản này chạy từ mã nguồn, không phải bản đã cài, nên không có gì để gỡ.";

/// The `.app` bundle this process runs from.
#[cfg(target_os = "macos")]
fn bundle() -> R<PathBuf> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    exe.ancestors()
        .find(|p| p.extension().is_some_and(|e| e == "app"))
        .map(std::path::Path::to_path_buf)
        .ok_or_else(|| NOT_INSTALLED.into())
}

/// Moves the bundle aside in one step, then deletes it. Falls back to the
/// admin password dialog when the folder is not the user's to change, or when
/// the site blocker has to go too (one dialog for both).
#[cfg(target_os = "macos")]
fn remove_app() -> R<()> {
    let app = bundle()?;
    let parent = app.parent().ok_or(NOT_INSTALLED)?;
    let aside = parent.join(format!(".mot-viec-removing-{}", std::process::id()));
    let mut left = app.clone();
    if !blocker::installed() && std::fs::rename(&app, &aside).is_ok() {
        if std::fs::remove_dir_all(&aside).is_ok() {
            return Ok(());
        }
        left = aside;
    }
    let shell = format!("{}; /bin/rm -rf {}", blocker::remove_shell(), blocker::single_quoted(&left)?);
    blocker::run_as_admin(&shell, "Một Việc cần quyền quản trị để gỡ app khỏi máy.", FAIL)
}

#[cfg(not(target_os = "macos"))]
const PACKAGE: &str = "mot-viec";

/// True when this process is the binary of the installed `.deb` package.
#[cfg(not(target_os = "macos"))]
fn packaged() -> bool {
    let from_usr = std::env::current_exe().is_ok_and(|p| p.starts_with("/usr/"));
    let installed = Command::new("dpkg-query")
        .args(["-W", "-f=${Status}", PACKAGE])
        .output()
        .is_ok_and(|o| String::from_utf8_lossy(&o.stdout).contains("install ok installed"));
    from_usr && installed
}

/// Removing the package needs root, so this always asks through polkit.
#[cfg(not(target_os = "macos"))]
fn remove_app() -> R<()> {
    if !packaged() {
        return Err(NOT_INSTALLED.into());
    }
    let shell = format!(
        "{}; DEBIAN_FRONTEND=noninteractive /usr/bin/apt-get remove -y {PACKAGE}",
        blocker::remove_shell()
    );
    blocker::run_as_admin(&shell, "", FAIL)
}

/// Every place the app keeps data, caches and window state. Each path names
/// the app's identifier, so nothing else can be caught up in it.
fn data_paths(app: &AppHandle) -> Vec<PathBuf> {
    let id = app.config().identifier.clone();
    let p = app.path();
    let mut v: Vec<PathBuf> = [p.app_data_dir(), p.app_local_data_dir(), p.app_config_dir(), p.app_cache_dir()]
        .into_iter()
        .flatten()
        .collect();
    #[cfg(target_os = "macos")]
    if let Ok(home) = p.home_dir() {
        let lib = home.join("Library");
        v.push(lib.join("WebKit").join(&id));
        v.push(lib.join("HTTPStorages").join(&id));
        v.push(lib.join("Preferences").join(format!("{id}.plist")));
        v.push(lib.join("Saved Application State").join(format!("{id}.savedState")));
    }
    v.retain(|d| d.is_absolute() && d.file_name().is_some_and(|n| n.to_string_lossy().starts_with(&id)));
    v.sort();
    v.dedup();
    v
}

/// Deletes `paths` once this process has exited. If the cleaner cannot
/// start, deletes them now instead.
fn delete_after_exit(paths: &[PathBuf]) {
    use std::os::unix::process::CommandExt;
    let spawned = Command::new("/bin/sh")
        .arg("-c")
        .arg(CLEANER)
        .arg("sh")
        .arg(std::process::id().to_string())
        .args(paths)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .process_group(0)
        .spawn();
    if spawned.is_err() {
        for p in paths {
            let _ = if p.is_dir() { std::fs::remove_dir_all(p) } else { std::fs::remove_file(p) };
        }
    }
}

/// Uninstalls and quits. Refused during a focus session, and when this is a
/// development build. Returns only on failure, with nothing removed except,
/// at worst, a half-deleted bundle the admin step was about to finish.
#[tauri::command]
pub async fn uninstall_app(app: AppHandle, state: State<'_, AppState>, keep_data: bool) -> R<()> {
    if state.focus.lock().unwrap().as_ref().is_some_and(|a| a.kind == Kind::Focus) {
        return Err("Đang tập trung. Xong phiên rồi hãy gỡ.".into());
    }
    let paths = if keep_data { Vec::new() } else { data_paths(&app) };
    tauri::async_runtime::spawn_blocking(remove_app)
        .await
        .map_err(|e| e.to_string())??;
    *state.sites_blocked.lock().unwrap() = false;
    if !paths.is_empty() {
        delete_after_exit(&paths);
    }
    // The exit handler in lib.rs closes any break session.
    app.exit(0);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::CLEANER;

    #[test]
    fn cleaner_deletes_once_the_app_has_exited() {
        let dir = tempfile::tempdir().unwrap();
        let data = dir.path().join("app.mot-viec.desktop");
        std::fs::create_dir_all(data.join("sub")).unwrap();
        let plist = dir.path().join("app.mot-viec.desktop.plist");
        std::fs::write(&plist, "x").unwrap();
        let keep = dir.path().join("other");
        std::fs::write(&keep, "x").unwrap();
        // Stands in for the app: a process that has already exited.
        let mut gone = std::process::Command::new("/bin/sh").arg("-c").arg("exit 0").spawn().unwrap();
        let pid = gone.id();
        gone.wait().unwrap();
        let st = std::process::Command::new("/bin/sh")
            .args(["-c", CLEANER, "sh", &pid.to_string()])
            .arg(&data)
            .arg(&plist)
            .status()
            .unwrap();
        assert!(st.success());
        assert!(!data.exists() && !plist.exists() && keep.exists());
    }
}
