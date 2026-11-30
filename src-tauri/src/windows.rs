//! Which window shows when. While you focus, the work happens in other apps,
//! so the main window steps aside and a small always-on-top pill keeps the
//! time and the current step in sight: one pill per screen, or only on the
//! main screen, as the user prefers. Each session starts with the pill in the
//! top-right corner; the user can drag it or hide it. Breaks bring the main
//! window back.

use std::collections::HashMap;

use tauri::{AppHandle, Emitter, Manager, Monitor, PhysicalPosition, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

use crate::state::AppState;

const PILL_PREFIX: &str = "pill-";
const PILL_W: f64 = 316.0;
const PILL_H: f64 = 64.0;

pub fn is_pill(label: &str) -> bool {
    label.starts_with(PILL_PREFIX)
}

pub fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

pub fn hide_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.hide();
    }
}

fn monitor_key(m: &Monitor, index: usize) -> String {
    m.name().cloned().unwrap_or_else(|| format!("screen-{index}"))
}

fn pill_window(app: &AppHandle, label: &str) -> tauri::Result<WebviewWindow> {
    if let Some(w) = app.get_webview_window(label) {
        return Ok(w);
    }
    WebviewWindowBuilder::new(app, label, WebviewUrl::App("index.html#pill".into()))
        .title("Một Việc")
        .inner_size(PILL_W, PILL_H)
        .resizable(false)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .visible_on_all_workspaces(true)
        .skip_taskbar(true)
        .accept_first_mouse(true)
        .focused(false)
        .visible(false)
        .build()
}

/// The top-right corner of the screen, just below the menu bar.
fn top_right(m: &Monitor) -> PhysicalPosition<i32> {
    let (mp, ms, scale) = (m.position(), m.size(), m.scale_factor());
    PhysicalPosition::new(
        mp.x + ms.width as i32 - ((PILL_W + 12.0) * scale) as i32,
        mp.y + (34.0 * scale) as i32,
    )
}

/// Shows the pills the settings ask for and hides the rest. They never take
/// keyboard focus, so typing in the work app goes on. With `place`, or for a
/// pill new to its screen, the pill goes to the top-right corner; otherwise it
/// stays where the user dragged it.
pub fn show_pills(app: &AppHandle, place: bool) {
    let settings = app.state::<AppState>().settings.lock().unwrap().clone();
    if !settings.pill_enabled {
        hide_pills(app);
        return;
    }
    let Some(main) = app.get_webview_window("main") else { return };
    let all = main.available_monitors().unwrap_or_default();
    let primary = main.primary_monitor().ok().flatten();
    let screens: Vec<Monitor> = if settings.pill_all_screens || primary.is_none() {
        all
    } else {
        primary.into_iter().collect()
    };

    let old = app.state::<AppState>().pill_screens.lock().unwrap().clone();
    let mut map = HashMap::new();
    for (i, m) in screens.iter().enumerate() {
        let label = format!("{PILL_PREFIX}{i}");
        let key = monitor_key(m, i);
        let fresh = app.get_webview_window(&label).is_none() || old.get(&label) != Some(&key);
        match pill_window(app, &label) {
            Ok(w) => {
                if place || fresh {
                    let _ = w.set_position(top_right(m));
                }
                let _ = w.show();
                map.insert(label, key);
            }
            Err(e) => eprintln!("pill window: {e}"),
        }
    }
    for (label, w) in app.webview_windows() {
        if is_pill(&label) && !map.contains_key(&label) {
            let _ = w.hide();
        }
    }
    *app.state::<AppState>().pill_screens.lock().unwrap() = map;
    let _ = app.emit("pill-open", ());
}

pub fn hide_pills(app: &AppHandle) {
    for (label, w) in app.webview_windows() {
        if is_pill(&label) {
            let _ = w.hide();
        }
    }
}

pub fn pills_visible(app: &AppHandle) -> bool {
    app.webview_windows()
        .iter()
        .any(|(label, w)| is_pill(label) && w.is_visible().unwrap_or(false))
}

/// A focus session started: step aside for the pills unless the user wants
/// the full-window focus screen.
pub fn on_focus_started(app: &AppHandle) {
    let fullscreen = app.state::<AppState>().settings.lock().unwrap().focus_fullscreen;
    if fullscreen {
        show_main(app);
    } else {
        hide_main(app);
        show_pills(app, true);
    }
}

/// A session or a break ended, or a break started: the main window leads.
pub fn on_focus_ended(app: &AppHandle) {
    hide_pills(app);
    show_main(app);
}
