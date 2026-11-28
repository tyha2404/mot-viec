//! Which window shows when. While you focus, the work happens in other apps,
//! so the main window steps aside and a small always-on-top pill keeps the
//! time and the current step in sight: one pill per screen, or only on the
//! main screen, as the user prefers. Breaks bring the main window back.

use std::collections::HashMap;

use tauri::{AppHandle, Emitter, Manager, Monitor, PhysicalPosition, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

use crate::state::AppState;

const PILL_PREFIX: &str = "pill-";
const PILL_W: f64 = 292.0;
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

fn kv_key(monitor: &str) -> String {
    format!("pill_pos:{monitor}")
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

/// Saved spot for this screen if it is still on it, else its top-right corner.
fn pill_position(app: &AppHandle, m: &Monitor, key: &str) -> PhysicalPosition<i32> {
    let (mp, ms, scale) = (m.position(), m.size(), m.scale_factor());
    let saved = app
        .state::<AppState>()
        .db
        .lock()
        .unwrap()
        .get_kv(&kv_key(key))
        .ok()
        .flatten()
        .and_then(|s| {
            let (x, y) = s.split_once(',')?;
            Some(PhysicalPosition::new(x.parse::<i32>().ok()?, y.parse::<i32>().ok()?))
        })
        .filter(|p| {
            p.x >= mp.x
                && p.y >= mp.y
                && p.x < mp.x + ms.width as i32 - 40
                && p.y < mp.y + ms.height as i32 - 40
        });
    saved.unwrap_or_else(|| {
        PhysicalPosition::new(
            mp.x + ms.width as i32 - ((PILL_W + 12.0) * scale) as i32,
            mp.y + (34.0 * scale) as i32,
        )
    })
}

/// Shows the pills the settings ask for and hides the rest. They never take
/// keyboard focus, so typing in the work app goes on.
pub fn show_pills(app: &AppHandle) {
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

    let mut map = HashMap::new();
    for (i, m) in screens.iter().enumerate() {
        let label = format!("{PILL_PREFIX}{i}");
        let key = monitor_key(m, i);
        match pill_window(app, &label) {
            Ok(w) => {
                let _ = w.set_position(pill_position(app, m, &key));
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

/// Remembers where the user dragged a pill, per screen.
pub fn save_pill_position(app: &AppHandle, label: &str, p: PhysicalPosition<i32>) {
    let state = app.state::<AppState>();
    let Some(key) = state.pill_screens.lock().unwrap().get(label).cloned() else { return };
    let _ = state.db.lock().unwrap().set_kv(&kv_key(&key), &format!("{},{}", p.x, p.y));
}

/// A focus session started: step aside for the pills unless the user wants
/// the full-window focus screen.
pub fn on_focus_started(app: &AppHandle) {
    let fullscreen = app.state::<AppState>().settings.lock().unwrap().focus_fullscreen;
    if fullscreen {
        show_main(app);
    } else {
        hide_main(app);
        show_pills(app);
    }
}

/// A session or a break ended, or a break started: the main window leads.
pub fn on_focus_ended(app: &AppHandle) {
    hide_pills(app);
    show_main(app);
}
