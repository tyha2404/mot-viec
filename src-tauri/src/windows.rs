//! Which window shows when. While you focus, the work happens in other apps,
//! so the main window steps aside and a small always-on-top pill keeps the
//! time and the current step in sight: one pill per screen, or only on the
//! main screen, as the user prefers. Each session starts with the pill in the
//! top-right corner; the user can drag it or hide it. While the pointer is
//! away the pill folds to the dial and the time, and unfolds under it. Breaks
//! bring the main window back.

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
/// Pill window sizes in logical pixels, whole and folded. `src/Pill.tsx`
/// draws the slip 8px narrower than these, with the dial at its right end.
const PILL_W: f64 = 380.0;
const PILL_FOLDED_W: f64 = 140.0;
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
fn top_right(m: &Monitor, width: f64) -> PhysicalPosition<i32> {
    let (mp, ms, scale) = (m.position(), m.size(), m.scale_factor());
    PhysicalPosition::new(
        mp.x + ms.width as i32 - ((width + 12.0) * scale) as i32,
        mp.y + (34.0 * scale) as i32,
    )
}

/// Resizes a pill to `width`, keeping its right edge (so the dial stays put)
/// unless that would run past the screen's left edge. `shift` moves it back
/// left first, undoing an earlier push. Returns how far it was pushed right.
fn fit_pill(w: &WebviewWindow, width: f64, shift: i32) -> i32 {
    let (Ok(pos), Ok(size), Ok(scale)) = (w.outer_position(), w.outer_size(), w.scale_factor()) else {
        return 0;
    };
    let new_w = (width * scale).round() as i32;
    let mut x = pos.x + size.width as i32 - new_w - shift;
    let mut pushed = 0;
    if let Ok(Some(m)) = w.current_monitor() {
        let left = m.position().x;
        if x < left {
            pushed = left - x;
            x = left;
        }
    }
    if new_w != size.width as i32 {
        let _ = w.set_size(PhysicalSize::new(new_w as u32, (PILL_H * scale).round() as u32));
    }
    if x != pos.x {
        let _ = w.set_position(PhysicalPosition::new(x, pos.y));
    }
    pushed
}

#[derive(Clone, Serialize)]
struct PillHover<'a> {
    /// The pill this is for; empty means every pill.
    label: &'a str,
    open: bool,
}

/// Ticks after the pointer leaves before a pill folds, and while it folds
/// (the page animates its width) before the window shrinks.
const LEAVE_TICKS: u8 = 6;
const FOLD_TICKS: u8 = 5;

/// Records a webview pointer-enter/leave event for a pill.
pub fn set_pill_pointer(app: &AppHandle, label: &str, inside: bool) {
    let state = app.state::<AppState>();
    if inside {
        state.pill_left.lock().unwrap().remove(label);
    } else {
        let pos = app
            .cursor_position()
            .ok()
            .map(|p| (p.x.round() as i64, p.y.round() as i64));
        state.pill_left.lock().unwrap().insert(label.to_string(), pos);
    }
}

/// Unfolds a pill while the pointer is over it and folds it a moment after
/// the pointer leaves. Polled here because the pill never becomes the key
/// window, so its web view gets no hover events while you work elsewhere.
pub fn watch_pill_hover(app: AppHandle) {
    std::thread::spawn(move || {
        let mut away: HashMap<String, u8> = HashMap::new();
        let mut folding: HashMap<String, (u8, i32)> = HashMap::new();
        loop {
            std::thread::sleep(Duration::from_millis(50));
            let state = app.state::<AppState>();
            let focusing = state.focus.lock().unwrap().as_ref().is_some_and(|a| a.kind == Kind::Focus);
            if !focusing || !state.settings.lock().unwrap().pill_fold {
                away.clear();
                folding.clear();
                state.pill_left.lock().unwrap().clear();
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
            let cursor = app.cursor_position().ok();
            let primary = app.primary_monitor().ok().flatten().map_or(1.0, |m| m.scale_factor());
            for (label, w) in pills {
                let (Ok(pos), Ok(size), Ok(scale)) = (w.outer_position(), w.outer_size(), w.scale_factor()) else {
                    continue;
                };
                let (mut x, y) = (pos.x as f64 / scale, pos.y as f64 / scale);
                let mut width = size.width as f64 / scale;
                // Only the visible slip counts, not the window's folding part
                // on the left.
                if folding.contains_key(&label) {
                    x += width - PILL_FOLDED_W;
                    width = PILL_FOLDED_W;
                }
                let cursor_key = cursor.map(|c| (c.x.round() as i64, c.y.round() as i64));
                let stale_left = {
                    let mut left = state.pill_left.lock().unwrap();
                    match left.get(&label) {
                        None => false,
                        Some(recorded) => {
                            if cursor_key.is_some() && cursor_key != *recorded {
                                left.remove(&label);
                                false
                            } else {
                                true
                            }
                        }
                    }
                };
                let inside = !stale_left
                    && cursor.is_some_and(|c| {
                        let (cx, cy) = (c.x / primary, c.y / primary);
                        cx >= x && cx < x + width && cy >= y && cy < y + size.height as f64 / scale
                    });
                let open = state.pill_open.lock().unwrap().get(&label).copied();
                let say = |open: bool| {
                    let _ = app.emit("pill-hover", PillHover { label: &label, open });
                };
                match (inside, open) {
                    (true, None) => {
                        // Back before it finished folding: the window is still wide.
                        let shift = match folding.remove(&label) {
                            Some((_, shift)) => shift,
                            None => fit_pill(&w, PILL_W, 0),
                        };
                        state.pill_open.lock().unwrap().insert(label.clone(), shift);
                        say(true);
                        away.remove(&label);
                    }
                    (true, Some(_)) => {
                        away.remove(&label);
                    }
                    (false, Some(shift)) => {
                        let n = away.entry(label.clone()).or_default();
                        *n += 1;
                        if *n >= LEAVE_TICKS {
                            away.remove(&label);
                            state.pill_open.lock().unwrap().remove(&label);
                            folding.insert(label.clone(), (0, shift));
                            say(false);
                        }
                    }
                    (false, None) => {
                        if let Some((n, shift)) = folding.get_mut(&label) {
                            *n += 1;
                            if *n >= FOLD_TICKS {
                                fit_pill(&w, PILL_FOLDED_W, *shift);
                                folding.remove(&label);
                            }
                        }
                    }
                }
            }
        }
    });
}

/// Shows the pills the settings ask for and hides the rest. They never take
/// keyboard focus, so typing in the work app goes on. With `place`, or for a
/// pill new to its screen, the pill goes to the top-right corner; otherwise it
/// stays where the user dragged it. Every pill starts folded when folding is on.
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

    let width = if settings.pill_fold { PILL_FOLDED_W } else { PILL_W };
    let old = app.state::<AppState>().pill_screens.lock().unwrap().clone();
    // The hover watcher unfolds the one under the pointer again.
    app.state::<AppState>().pill_open.lock().unwrap().clear();
    app.state::<AppState>().pill_left.lock().unwrap().clear();
    let _ = app.emit("pill-hover", PillHover { label: "", open: false });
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
                    fit_pill(&w, width, 0);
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
