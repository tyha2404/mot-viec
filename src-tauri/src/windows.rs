//! Which window shows when. While you focus, the work happens in other apps,
//! so the main window steps aside and a small always-on-top pill keeps the
//! time and the current step in sight: one pill per screen, or only on the
//! main screen, as the user prefers. Each session starts with the pill in the
//! top-right corner; the user can drag it or hide it. A compact pill shows only
//! the dial and the time and opens to show its buttons while the pointer is
//! over it. Breaks bring the main window back.

use std::collections::HashMap;
use std::time::Duration;

use serde::Serialize;
use tauri::{
    AppHandle, Emitter, LogicalSize, Manager, Monitor, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder,
};

use crate::focus::Kind;
use crate::state::AppState;

const PILL_PREFIX: &str = "pill-";
/// Pill widths in logical pixels: full, compact, and compact opened by the
/// pointer. `src/Pill.tsx` lays its content out for these.
const PILL_W: f64 = 336.0;
const PILL_COMPACT_W: f64 = 140.0;
const PILL_OPEN_W: f64 = 285.0;
const PILL_H: f64 = 64.0;

fn pill_width(compact: bool, open: bool) -> f64 {
    match (compact, open) {
        (false, _) => PILL_W,
        (true, false) => PILL_COMPACT_W,
        (true, true) => PILL_OPEN_W,
    }
}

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
fn top_right(m: &Monitor, width: f64) -> PhysicalPosition<i32> {
    let (mp, ms, scale) = (m.position(), m.size(), m.scale_factor());
    PhysicalPosition::new(
        mp.x + ms.width as i32 - ((width + 12.0) * scale) as i32,
        mp.y + (34.0 * scale) as i32,
    )
}

/// Resizes a pill to `width` without moving the edge nearer its screen's
/// side: a pill in the right half grows and shrinks on its left. `leftwards`
/// forces that choice. Returns whether the right edge stayed put.
fn fit_pill(w: &WebviewWindow, width: f64, leftwards: Option<bool>) -> bool {
    let (Ok(pos), Ok(size), Ok(scale)) = (w.outer_position(), w.outer_size(), w.scale_factor()) else {
        return true;
    };
    let leftwards = leftwards.unwrap_or_else(|| match w.current_monitor() {
        Ok(Some(m)) => pos.x + size.width as i32 / 2 > m.position().x + m.size().width as i32 / 2,
        _ => true,
    });
    let new_w = (width * scale).round() as u32;
    if new_w != size.width {
        let x = if leftwards { pos.x + size.width as i32 - new_w as i32 } else { pos.x };
        let _ = w.set_size(PhysicalSize::new(new_w, (PILL_H * scale).round() as u32));
        if x != pos.x {
            let _ = w.set_position(PhysicalPosition::new(x, pos.y));
        }
    }
    leftwards
}

#[derive(Clone, Serialize)]
struct PillHover<'a> {
    label: &'a str,
    open: bool,
    /// The pill grew leftwards, so its buttons go left of the dial.
    left: bool,
}

/// Opens a compact pill while the pointer is over it and closes it a moment
/// after the pointer leaves. Polled here because the pill never becomes the
/// key window, so its web view gets no hover events while you work elsewhere.
pub fn watch_pill_hover(app: AppHandle) {
    std::thread::spawn(move || {
        let mut away: HashMap<String, u8> = HashMap::new();
        loop {
            std::thread::sleep(Duration::from_millis(100));
            let state = app.state::<AppState>();
            let focusing = state.focus.lock().unwrap().as_ref().is_some_and(|a| a.kind == Kind::Focus);
            if !focusing || !state.settings.lock().unwrap().pill_compact {
                continue;
            }
            let pills: Vec<_> = app
                .webview_windows()
                .into_iter()
                .filter(|(label, w)| is_pill(label) && w.is_visible().unwrap_or(false))
                .collect();
            if pills.is_empty() {
                continue;
            }
            // The cursor comes in the primary screen's pixels, window frames in
            // their own screen's: compare in logical points.
            let Ok(c) = app.cursor_position() else { continue };
            let primary = app.primary_monitor().ok().flatten().map_or(1.0, |m| m.scale_factor());
            let (cx, cy) = (c.x / primary, c.y / primary);
            for (label, w) in pills {
                let (Ok(pos), Ok(size), Ok(scale)) = (w.outer_position(), w.outer_size(), w.scale_factor()) else {
                    continue;
                };
                let (x, y) = (pos.x as f64 / scale, pos.y as f64 / scale);
                let (wd, ht) = (size.width as f64 / scale, size.height as f64 / scale);
                let inside = cx >= x && cx < x + wd && cy >= y && cy < y + ht;
                let opened = state.pill_open.lock().unwrap().get(&label).copied();
                match (inside, opened) {
                    (true, None) => {
                        let left = fit_pill(&w, PILL_OPEN_W, None);
                        state.pill_open.lock().unwrap().insert(label.clone(), left);
                        let _ = app.emit("pill-hover", PillHover { label: &label, open: true, left });
                        away.remove(&label);
                    }
                    (true, Some(_)) => {
                        away.remove(&label);
                    }
                    (false, Some(left)) => {
                        let n = away.entry(label.clone()).or_default();
                        *n += 1;
                        if *n >= 4 {
                            away.remove(&label);
                            state.pill_open.lock().unwrap().remove(&label);
                            let _ = app.emit("pill-hover", PillHover { label: &label, open: false, left });
                            fit_pill(&w, PILL_COMPACT_W, Some(left));
                        }
                    }
                    (false, None) => {}
                }
            }
        }
    });
}

/// Shows the pills the settings ask for and hides the rest. They never take
/// keyboard focus, so typing in the work app goes on. With `place`, or for a
/// pill new to its screen, the pill goes to the top-right corner; otherwise it
/// stays where the user dragged it, resized for the compact setting.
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

    let width = pill_width(settings.pill_compact, false);
    let old = app.state::<AppState>().pill_screens.lock().unwrap().clone();
    // Every pill starts closed; the hover watcher reopens one under the pointer.
    app.state::<AppState>().pill_open.lock().unwrap().clear();
    let _ = app.emit("pill-hover", PillHover { label: "", open: false, left: false });
    let mut map = HashMap::new();
    for (i, m) in screens.iter().enumerate() {
        let label = format!("{PILL_PREFIX}{i}");
        let key = monitor_key(m, i);
        let fresh = app.get_webview_window(&label).is_none() || old.get(&label) != Some(&key);
        match pill_window(app, &label) {
            Ok(w) => {
                if place || fresh {
                    let _ = w.set_position(top_right(m, width));
                    let _ = w.set_size(LogicalSize::new(width, PILL_H));
                } else {
                    fit_pill(&w, width, None);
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
