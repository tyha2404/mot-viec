//! The focus timer. It lives in the backend so the menu bar countdown, the
//! nudges and the blocking keep working while the window is hidden.
//!
//! A focus session never stops on its own: when the planned time is up the
//! user gets a gentle nudge (and another every `nudge_minutes`), so a good
//! stretch of hyperfocus is not cut off. Breaks do end on their own.

use std::time::Instant;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_notification::NotificationExt;

use crate::state::AppState;
use crate::{apps, blocker};

#[derive(Debug, Clone, Copy, Serialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Focus,
    Break,
}

#[derive(Debug)]
pub struct Active {
    pub kind: Kind,
    /// Database row; breaks are not stored.
    pub session_id: Option<i64>,
    pub task_id: Option<i64>,
    pub task_title: String,
    pub planned_secs: u64,
    /// Time run before the current stretch (pauses split stretches).
    pub banked_secs: u64,
    pub running_since: Option<Instant>,
    /// Elapsed seconds at which the next "time is up" nudge goes out.
    pub next_nudge: u64,
    pub last_saved: u64,
}

impl Active {
    pub fn new(kind: Kind, session_id: Option<i64>, task_id: Option<i64>, title: String, planned_secs: u64) -> Self {
        Self {
            kind,
            session_id,
            task_id,
            task_title: title,
            planned_secs,
            banked_secs: 0,
            running_since: Some(Instant::now()),
            next_nudge: planned_secs,
            last_saved: 0,
        }
    }

    pub fn elapsed(&self) -> u64 {
        self.banked_secs + self.running_since.map_or(0, |t| t.elapsed().as_secs())
    }

    pub fn pause(&mut self) {
        if let Some(t) = self.running_since.take() {
            self.banked_secs += t.elapsed().as_secs();
        }
    }

    pub fn resume(&mut self) {
        if self.running_since.is_none() {
            self.running_since = Some(Instant::now());
        }
    }

    pub fn add_minutes(&mut self, minutes: u64) {
        self.planned_secs += minutes * 60;
        self.next_nudge = self.next_nudge.max(self.planned_secs);
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct Status {
    pub kind: Option<Kind>,
    pub task_id: Option<i64>,
    pub task_title: String,
    pub planned_secs: u64,
    pub elapsed_secs: u64,
    pub paused: bool,
}

pub fn status(active: &Option<Active>) -> Status {
    match active {
        None => Status {
            kind: None,
            task_id: None,
            task_title: String::new(),
            planned_secs: 0,
            elapsed_secs: 0,
            paused: false,
        },
        Some(a) => Status {
            kind: Some(a.kind),
            task_id: a.task_id,
            task_title: a.task_title.clone(),
            planned_secs: a.planned_secs,
            elapsed_secs: a.elapsed(),
            paused: a.running_since.is_none(),
        },
    }
}

fn clock(secs: u64) -> String {
    format!("{:02}:{:02}", secs / 60, secs % 60)
}

/// Menu bar text: remaining time, or how far over the plan a session is.
pub fn tray_title(s: &Status) -> String {
    let Some(kind) = s.kind else {
        return String::new();
    };
    let over = s.elapsed_secs > s.planned_secs;
    let time = if over {
        format!("+{}", clock(s.elapsed_secs - s.planned_secs))
    } else {
        clock(s.planned_secs - s.elapsed_secs)
    };
    let mark = match (kind, s.paused) {
        (_, true) => "Tạm dừng",
        (Kind::Break, _) => "Nghỉ",
        (Kind::Focus, _) => "",
    };
    if mark.is_empty() { format!(" {time}") } else { format!(" {mark} {time}") }
}

pub fn notify(app: &AppHandle, title: &str, body: &str) {
    let _ = app.notification().builder().title(title).body(body).show();
}

/// Applies the site block for a starting session, off the main thread.
pub fn apply_site_block(app: &AppHandle, on: bool) {
    let state = app.state::<AppState>();
    let settings = state.settings.lock().unwrap().clone();
    let was = *state.sites_blocked.lock().unwrap();
    if on && !(settings.block_sites && !settings.blocked_sites.is_empty()) {
        return;
    }
    if !on && !was {
        return;
    }
    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let result = if on {
            blocker::block_sites(&settings.blocked_sites)
        } else {
            blocker::unblock_sites()
        };
        match result {
            Ok(()) => *app.state::<AppState>().sites_blocked.lock().unwrap() = on,
            Err(e) => {
                let _ = app.emit("notice", e);
            }
        }
    });
}

/// Called once a second.
pub fn tick(app: &AppHandle, n: u64) {
    let state = app.state::<AppState>();
    let settings = state.settings.lock().unwrap().clone();
    let mut nudge: Option<(String, String)> = None;
    let mut save: Option<(i64, u64)> = None;
    let mut break_over: Option<String> = None;
    let mut hide_apps = false;

    let st = {
        let mut guard = state.focus.lock().unwrap();
        if let Some(a) = guard.as_mut()
            && a.running_since.is_some()
        {
            let elapsed = a.elapsed();
            match a.kind {
                Kind::Focus => {
                    if elapsed >= a.next_nudge {
                        let over = (elapsed - a.planned_secs) / 60;
                        nudge = Some(if over == 0 {
                            (
                                format!("Xong {} phút rồi", a.planned_secs / 60),
                                format!(
                                    "Đang vào guồng thì cứ tiếp. Hoặc nghỉ {} phút cho đầu óc thở.",
                                    settings.break_minutes
                                ),
                            )
                        } else {
                            (
                                format!("Bạn đã làm thêm {over} phút"),
                                "Uống ngụm nước, duỗi vai một chút nhé.".to_string(),
                            )
                        });
                        a.next_nudge = elapsed + u64::from(settings.nudge_minutes) * 60;
                    }
                    if elapsed >= a.last_saved + 15 {
                        a.last_saved = elapsed;
                        save = a.session_id.map(|id| (id, elapsed));
                    }
                    hide_apps = settings.block_apps && !settings.blocked_apps.is_empty() && n.is_multiple_of(2);
                }
                Kind::Break => {
                    if elapsed >= a.planned_secs {
                        break_over = Some(a.task_title.clone());
                    }
                }
            }
        }
        if break_over.is_some() {
            *guard = None;
        }
        status(&guard)
    };

    if let Some((id, secs)) = save {
        let _ = state.db.lock().unwrap().save_progress(id, secs as i64);
    }
    if let Some((title, body)) = nudge {
        notify(app, &title, &body);
        let _ = app.emit("focus-due", ());
    }
    if let Some(task) = break_over {
        let body = if task.is_empty() {
            "Chọn một việc nhỏ để bắt đầu lại nhé.".to_string()
        } else {
            format!("Quay lại với: {task}")
        };
        notify(app, "Hết giờ nghỉ", &body);
        crate::windows::show_main(app);
    }
    if hide_apps {
        let blocked = settings.blocked_apps.clone();
        let handle = app.clone();
        let _ = app.run_on_main_thread(move || {
            let hidden = apps::hide_blocked(&blocked);
            if !hidden.is_empty() {
                let _ = handle.emit(
                    "notice",
                    format!("Đã ẩn {} trong lúc tập trung.", hidden.join(", ")),
                );
            }
        });
    }
    if let Some(tray) = app.tray_by_id("main") {
        let _ = tray.set_title(Some(tray_title(&st)));
    }
    let _ = app.emit("focus-status", st);
}

#[cfg(test)]
mod tests {
    use super::*;

    fn st(kind: Option<Kind>, planned: u64, elapsed: u64, paused: bool) -> Status {
        Status {
            kind,
            task_id: None,
            task_title: String::new(),
            planned_secs: planned,
            elapsed_secs: elapsed,
            paused,
        }
    }

    #[test]
    fn tray_titles() {
        assert_eq!(tray_title(&st(None, 0, 0, false)), "");
        assert_eq!(tray_title(&st(Some(Kind::Focus), 1500, 60, false)), " 24:00");
        assert_eq!(tray_title(&st(Some(Kind::Focus), 600, 725, false)), " +02:05");
        assert_eq!(tray_title(&st(Some(Kind::Break), 300, 0, false)), " Nghỉ 05:00");
        assert_eq!(tray_title(&st(Some(Kind::Focus), 600, 0, true)), " Tạm dừng 10:00");
    }

    #[test]
    fn add_minutes_moves_nudge() {
        let mut a = Active::new(Kind::Focus, None, None, "x".into(), 600);
        a.add_minutes(10);
        assert_eq!(a.planned_secs, 1200);
        assert_eq!(a.next_nudge, 1200);
        a.pause();
        assert!(a.running_since.is_none());
        a.resume();
        assert!(a.running_since.is_some());
    }
}
