mod ai;
mod apps;
mod blocker;
mod commands;
mod db;
mod focus;
mod settings;
mod state;
mod update;
mod windows;

use std::time::Duration;

use tauri::image::Image;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Emitter, Manager, RunEvent, WindowEvent};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

use crate::db::Db;
use crate::state::AppState;

use crate::windows::show_main;

pub fn show_capture(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("capture") {
        let _ = w.center();
        let _ = w.show();
        let _ = w.set_focus();
        let _ = app.emit_to("capture", "capture-open", ());
    }
}

/// Replaces the global quick-capture shortcut.
pub fn register_capture(app: &AppHandle, shortcut: &str) -> Result<(), String> {
    let gs = app.global_shortcut();
    let _ = gs.unregister_all();
    gs.register(shortcut)
        .map_err(|e| format!("Không đặt được phím tắt \"{shortcut}\": {e}"))
}

fn build_tray(app: &AppHandle) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "Mở Một Việc", true, None::<&str>)?;
    let done = MenuItem::with_id(app, "done_step", "Xong bước này", true, None::<&str>)?;
    let pause = MenuItem::with_id(app, "pause", "Tạm dừng hoặc tiếp tục", true, None::<&str>)?;
    let pill = MenuItem::with_id(app, "toggle_pill", "Ẩn hoặc hiện khung nổi", true, None::<&str>)?;
    let capture = MenuItem::with_id(app, "capture", "Ghi nhanh ý nghĩ…", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Thoát", true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let sep2 = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(app, &[&open, &sep, &done, &pause, &pill, &capture, &sep2, &quit])?;
    TrayIconBuilder::with_id("main")
        .icon(Image::from_bytes(include_bytes!("../icons/tray.png"))?)
        .icon_as_template(true)
        .tooltip("Một Việc")
        .menu(&menu)
        .show_menu_on_left_click(true)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => show_main(app),
            "capture" => show_capture(app),
            "done_step" => match commands::finish_current_step(app) {
                Ok(Some((title, points))) => focus::notify(app, &format!("+{points} điểm"), &format!("Xong: {title}")),
                Ok(None) => focus::notify(app, "Không còn bước nào", "Mở app để đánh dấu xong cả việc."),
                Err(e) => focus::notify(app, "Không đánh dấu được", &e),
            },
            "pause" => toggle_pause(app),
            "toggle_pill" => {
                if windows::pills_visible(app) {
                    windows::hide_pills(app);
                } else if app.state::<AppState>().focus.lock().unwrap().is_some() {
                    windows::show_pills(app);
                } else {
                    focus::notify(app, "Chưa có phiên nào", "Khung nổi hiện khi bạn bắt đầu tập trung.");
                }
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .build(app)?;
    Ok(())
}

fn toggle_pause(app: &AppHandle) {
    let state = app.state::<AppState>();
    let mut guard = state.focus.lock().unwrap();
    if let Some(a) = guard.as_mut() {
        if a.running_since.is_some() { a.pause() } else { a.resume() }
    }
    let st = focus::status(&guard);
    drop(guard);
    let _ = app.emit("focus-status", st);
}

/// On a Wayland desktop (Ubuntu's default), run through XWayland: Wayland
/// lets no app keep a window on top or place it, and the floating pill needs
/// both. Setting GDK_BACKEND yourself overrides this.
#[cfg(target_os = "linux")]
fn prefer_x11() {
    if std::env::var_os("WAYLAND_DISPLAY").is_some() && std::env::var_os("GDK_BACKEND").is_none() {
        // SAFETY: called first thing in `run`, before any other thread exists.
        unsafe { std::env::set_var("GDK_BACKEND", "x11") };
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(target_os = "linux")]
    prefer_x11();
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _shortcut, event| {
                    if event.state() == ShortcutState::Pressed {
                        show_capture(app);
                    }
                })
                .build(),
        )
        .setup(|app| {
            let handle = app.handle().clone();
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            let db = Db::open(&dir.join("mot-viec.db"))?;
            db.close_dangling_sessions()?;
            let state = AppState::new(db);
            let shortcut = state.settings.lock().unwrap().capture_shortcut.clone();
            app.manage(state);
            app.manage(update::PendingUpdate::default());

            // A crash mid-session can leave sites blocked; clear that.
            tauri::async_runtime::spawn_blocking(|| {
                if blocker::helper_ready() {
                    let _ = blocker::unblock_sites();
                }
            });

            build_tray(&handle)?;
            if let Err(e) = register_capture(&handle, &shortcut) {
                eprintln!("{e}");
            }

            let ticker = handle.clone();
            tauri::async_runtime::spawn(async move {
                let mut every = tokio::time::interval(Duration::from_secs(1));
                let mut n: u64 = 0;
                loop {
                    every.tick().await;
                    n += 1;
                    focus::tick(&ticker, n);
                    if n.is_multiple_of(60) {
                        commands::roll_day(&ticker);
                    }
                }
            });
            Ok(())
        })
        .on_window_event(|window, event| match (window.label(), event) {
            // Closing the main window keeps the timer running in the menu bar.
            ("main", WindowEvent::CloseRequested { api, .. }) => {
                api.prevent_close();
                let _ = window.hide();
            }
            ("capture", WindowEvent::Focused(false)) => {
                let _ = window.hide();
            }
            (label, WindowEvent::Moved(p)) if windows::is_pill(label) && window.is_visible().unwrap_or(false) => {
                windows::save_pill_position(window.app_handle(), label, *p);
            }
            _ => {}
        })
        .invoke_handler(tauri::generate_handler![
            commands::list_tasks,
            commands::add_task,
            commands::add_steps,
            commands::update_task,
            commands::move_task,
            commands::set_plan,
            commands::clear_steps,
            commands::plan_leftovers,
            commands::set_repeat,
            commands::set_done,
            commands::delete_task,
            commands::breakdown_task,
            commands::list_thoughts,
            commands::add_thought,
            commands::delete_thought,
            commands::thought_to_task,
            commands::get_day,
            commands::set_bad_day,
            commands::set_current_task,
            commands::review,
            commands::focus_status,
            commands::focus_start,
            commands::break_start,
            commands::focus_pause,
            commands::focus_resume,
            commands::focus_add,
            commands::focus_stop,
            commands::get_settings,
            commands::save_settings,
            commands::running_apps,
            commands::blocker_status,
            commands::blocker_install,
            commands::blocker_uninstall,
            commands::claude_version,
            commands::open_main,
            commands::pill_mode,
            update::check_update,
            update::install_update,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    app.run(|app, event| match event {
        #[cfg(target_os = "macos")]
        RunEvent::Reopen { .. } => show_main(app),
        RunEvent::Exit => {
            let state = app.state::<AppState>();
            if let Some(a) = state.focus.lock().unwrap().take()
                && let Some(id) = a.session_id
            {
                let _ = state.db.lock().unwrap().end_session(id, a.elapsed() as i64, false);
            }
            if *state.sites_blocked.lock().unwrap() {
                let _ = blocker::unblock_sites();
            }
        }
        _ => {}
    });
}
