//! Tauri commands. Shapes mirror `src/api.ts` (snake_case fields).

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};

use crate::db::{Db, NewStep, Review, Task, Thought, today};
use crate::focus::{self, Active, Kind, Status};
use crate::settings::{BlockedApp, Settings};
use crate::state::{AppState, KV_BAD_DAY, KV_CURRENT, KV_SETTINGS};
use crate::{ai, apps, blocker, windows};

type R<T> = Result<T, String>;

fn changed(app: &AppHandle) {
    let _ = app.emit("data-changed", ());
}

// -- tasks -----------------------------------------------------------------

/// After a change to `id` (a task or a step): if it belongs to a repeating
/// task, carry the change over to today's untouched copy.
fn sync_template(db: &Db, id: i64) -> R<()> {
    match db.root_of(id)? {
        Some(root) if root.repeat.is_some() => db.sync_today(root.id),
        _ => Ok(()),
    }
}

/// Starts a new day if the date moved on; tells open windows when it did.
pub fn roll_day(app: &AppHandle) {
    let rolled = app.state::<AppState>().db.lock().unwrap().roll_day();
    match rolled {
        Ok(true) => changed(app),
        Ok(false) => {}
        Err(e) => eprintln!("roll day: {e}"),
    }
}

#[tauri::command]
pub fn list_tasks(state: State<AppState>) -> R<Vec<Task>> {
    let db = state.db.lock().unwrap();
    db.roll_day()?;
    db.list_tasks(14)
}

#[tauri::command]
pub fn add_task(
    state: State<AppState>,
    title: String,
    parent_id: Option<i64>,
    minutes: Option<i64>,
    today: Option<bool>,
) -> R<Task> {
    let db = state.db.lock().unwrap();
    let mut task = db.add_task(&title, parent_id, minutes)?;
    match parent_id {
        Some(p) => sync_template(&db, p)?,
        None if today == Some(true) => {
            db.set_plan(task.id, true)?;
            task.plan_date = Some(crate::db::today());
        }
        None => {}
    }
    Ok(task)
}

#[tauri::command]
pub fn add_steps(state: State<AppState>, parent_id: i64, steps: Vec<NewStep>) -> R<Vec<Task>> {
    let db = state.db.lock().unwrap();
    let added = db.add_steps(parent_id, &steps)?;
    sync_template(&db, parent_id)?;
    Ok(added)
}

#[tauri::command]
pub fn update_task(state: State<AppState>, id: i64, title: String, minutes: Option<i64>) -> R<()> {
    let db = state.db.lock().unwrap();
    db.update_task(id, &title, minutes)?;
    sync_template(&db, id)
}

#[tauri::command]
pub fn move_task(state: State<AppState>, id: i64, dir: i64) -> R<()> {
    let mut db = state.db.lock().unwrap();
    db.move_task(id, dir.signum())?;
    sync_template(&db, id)
}

#[tauri::command]
pub fn set_plan(app: AppHandle, state: State<AppState>, id: i64, on: bool) -> R<()> {
    state.db.lock().unwrap().set_plan(id, on)?;
    changed(&app);
    Ok(())
}

/// Moves unfinished tasks planned for earlier days onto today.
#[tauri::command]
pub fn plan_leftovers(app: AppHandle, state: State<AppState>) -> R<i64> {
    let n = state.db.lock().unwrap().plan_leftovers()?;
    changed(&app);
    Ok(n)
}

/// Makes a task repeat on the weekdays in `mask` (Monday = bit 0). If it was
/// the current task, today's copy takes its place.
#[tauri::command]
pub fn set_repeat(app: AppHandle, state: State<AppState>, id: i64, mask: i64) -> R<()> {
    let db = state.db.lock().unwrap();
    db.set_repeat(id, mask)?;
    if db.get_kv(KV_CURRENT)?.as_deref() == Some(id.to_string().as_str()) {
        match db.today_copy(id)? {
            Some(copy) => db.set_kv(KV_CURRENT, &copy.id.to_string())?,
            None => db.delete_kv(KV_CURRENT)?,
        }
    }
    drop(db);
    changed(&app);
    Ok(())
}

#[tauri::command]
pub fn set_done(app: AppHandle, state: State<AppState>, id: i64, done: bool) -> R<i64> {
    let points = state.db.lock().unwrap().set_done(id, done)?;
    changed(&app);
    Ok(points)
}

/// Finishes the current task's next step (menu bar and pill shortcut).
pub fn finish_current_step(app: &AppHandle) -> R<Option<(String, i64)>> {
    let state = app.state::<AppState>();
    let db = state.db.lock().unwrap();
    let Some((_, Some(step))) = db.current_step()? else {
        return Ok(None);
    };
    let points = db.set_done(step.id, true)?;
    drop(db);
    changed(app);
    let _ = app.emit("step-done", points);
    Ok(Some((step.title, points)))
}

#[tauri::command]
pub fn open_main(app: AppHandle) {
    windows::show_main(&app);
}

/// Swaps the full-window focus screen for the floating pill.
#[tauri::command]
pub fn pill_mode(app: AppHandle) {
    windows::hide_main(&app);
    windows::show_pills(&app, true);
}

/// Hides the pills until the next session; the menu bar can bring them back.
#[tauri::command]
pub fn hide_pills(app: AppHandle) {
    windows::hide_pills(&app);
}

/// Switches the pill between full and compact (the dial and the time only).
#[tauri::command]
pub fn pill_compact(app: AppHandle, state: State<AppState>, compact: bool) -> R<()> {
    let mut settings = state.settings.lock().unwrap().clone();
    settings.pill_compact = compact;
    store_settings(&app, &state, &settings)?;
    if windows::pills_visible(&app) {
        windows::show_pills(&app, false);
    }
    Ok(())
}

#[tauri::command]
pub fn delete_task(state: State<AppState>, id: i64) -> R<()> {
    let db = state.db.lock().unwrap();
    if db.get_kv(KV_CURRENT)?.as_deref() == Some(id.to_string().as_str()) {
        db.delete_kv(KV_CURRENT)?;
    }
    let parent = db.get_task(id)?.and_then(|t| t.parent_id);
    db.delete_task(id)?;
    match parent {
        Some(p) => sync_template(&db, p),
        None => Ok(()),
    }
}

/// Asks Claude for steps. With `redo`, the open steps are the split being
/// replaced: Claude keeps the finished ones in mind and splits the rest anew.
#[tauri::command]
pub async fn breakdown_task(
    state: State<'_, AppState>,
    id: i64,
    note: String,
    redo: Option<bool>,
) -> R<Vec<NewStep>> {
    let redo = redo.unwrap_or(false);
    let (title, existing, rejected) = {
        let db = state.db.lock().unwrap();
        let task = db.get_task(id)?.ok_or("Không tìm thấy việc.")?;
        let (done, open): (Vec<Task>, Vec<Task>) = db.steps_of(id)?.into_iter().partition(|s| s.done_at.is_some());
        let titles = |v: Vec<Task>| v.into_iter().map(|s| s.title).collect::<Vec<_>>();
        if redo {
            (task.title, titles(done), titles(open))
        } else {
            let mut all = titles(done);
            all.extend(titles(open));
            (task.title, all, Vec::new())
        }
    };
    let login = state.settings.lock().unwrap().ai_claude_login;
    ai::breakdown(&title, &note, &existing, &rejected, login).await
}

/// Deletes a task's steps (only the unfinished ones with `only_open`) and
/// returns them so the app can offer an undo.
#[tauri::command]
pub fn clear_steps(app: AppHandle, state: State<AppState>, id: i64, only_open: bool) -> R<Vec<Task>> {
    let db = state.db.lock().unwrap();
    let removed = db.clear_steps(id, only_open)?;
    sync_template(&db, id)?;
    drop(db);
    changed(&app);
    Ok(removed)
}

// -- thoughts --------------------------------------------------------------

#[tauri::command]
pub fn list_thoughts(state: State<AppState>) -> R<Vec<Thought>> {
    state.db.lock().unwrap().list_thoughts()
}

#[tauri::command]
pub fn add_thought(app: AppHandle, state: State<AppState>, text: String) -> R<()> {
    state.db.lock().unwrap().add_thought(&text)?;
    changed(&app);
    Ok(())
}

#[tauri::command]
pub fn delete_thought(state: State<AppState>, id: i64) -> R<()> {
    state.db.lock().unwrap().delete_thought(id)
}

#[tauri::command]
pub fn thought_to_task(state: State<AppState>, id: i64) -> R<Task> {
    state.db.lock().unwrap().thought_to_task(id)
}

// -- the day ---------------------------------------------------------------

#[derive(Serialize)]
pub struct Day {
    pub date: String,
    pub bad_day: bool,
    pub goal: u32,
    pub sessions_today: i64,
    pub streak: i64,
    pub current_task_id: Option<i64>,
    /// Suggested session length for today.
    pub focus_minutes: u32,
    /// Tasks on today's plan, and how many of them are done.
    pub plan_total: i64,
    pub plan_done: i64,
    /// Unfinished tasks planned for an earlier day.
    pub leftovers: i64,
}

#[tauri::command]
pub fn get_day(state: State<AppState>) -> R<Day> {
    let settings = state.settings.lock().unwrap().clone();
    let bad_day = state.bad_day();
    let db = state.db.lock().unwrap();
    db.roll_day()?;
    let (plan_total, plan_done) = db.plan_count()?;
    let current_task_id = db
        .get_kv(KV_CURRENT)?
        .and_then(|v| v.parse::<i64>().ok())
        .filter(|id| matches!(db.get_task(*id), Ok(Some(t)) if t.done_at.is_none()));
    Ok(Day {
        date: today(),
        bad_day,
        goal: if bad_day { 1 } else { settings.daily_goal },
        sessions_today: db.sessions_today()?,
        streak: db.streak()?,
        current_task_id,
        focus_minutes: if bad_day { 10 } else { settings.focus_minutes },
        plan_total,
        plan_done,
        leftovers: db.leftovers()?,
    })
}

#[tauri::command]
pub fn set_bad_day(state: State<AppState>, on: bool) -> R<()> {
    let db = state.db.lock().unwrap();
    if on { db.set_kv(KV_BAD_DAY, &today()) } else { db.delete_kv(KV_BAD_DAY) }
}

#[tauri::command]
pub fn set_current_task(state: State<AppState>, id: Option<i64>) -> R<()> {
    let db = state.db.lock().unwrap();
    match id {
        // Working on it today puts it on today's plan.
        Some(id) => {
            if db.get_task(id)?.is_some_and(|t| t.repeat.is_some()) {
                return Err("Việc lặp lại được làm qua bản của hôm nay.".into());
            }
            db.set_plan(id, true)?;
            db.set_kv(KV_CURRENT, &id.to_string())
        }
        None => db.delete_kv(KV_CURRENT),
    }
}

#[tauri::command]
pub fn review(state: State<AppState>, date: Option<String>) -> R<Review> {
    state.db.lock().unwrap().review(&date.unwrap_or_else(today))
}

// -- focus -----------------------------------------------------------------

fn emit_status(app: &AppHandle, st: &Status) {
    let _ = app.emit("focus-status", st.clone());
}

#[tauri::command]
pub fn focus_status(state: State<AppState>) -> Status {
    focus::status(&state.focus.lock().unwrap())
}

#[tauri::command]
pub fn focus_start(app: AppHandle, state: State<AppState>, task_id: Option<i64>, minutes: u32) -> R<Status> {
    let minutes = minutes.clamp(1, 240);
    let mut guard = state.focus.lock().unwrap();
    if guard.is_some() {
        return Err("Đang có một phiên chạy. Dừng nó trước đã.".into());
    }
    let (session_id, title) = {
        let db = state.db.lock().unwrap();
        let title = match task_id {
            Some(id) => db.get_task(id)?.ok_or("Không tìm thấy việc.")?.title,
            None => String::new(),
        };
        (db.start_session(task_id, &title, i64::from(minutes) * 60)?, title)
    };
    *guard = Some(Active::new(Kind::Focus, Some(session_id), task_id, title, u64::from(minutes) * 60));
    let st = focus::status(&guard);
    drop(guard);
    focus::apply_site_block(&app, true);
    emit_status(&app, &st);
    windows::on_focus_started(&app);
    Ok(st)
}

#[tauri::command]
pub fn break_start(app: AppHandle, state: State<AppState>, minutes: u32, task_title: String) -> R<Status> {
    let mut guard = state.focus.lock().unwrap();
    if guard.as_ref().is_some_and(|a| a.kind == Kind::Focus) {
        return Err("Dừng phiên tập trung trước khi nghỉ.".into());
    }
    *guard = Some(Active::new(Kind::Break, None, None, task_title, u64::from(minutes.clamp(1, 60)) * 60));
    let st = focus::status(&guard);
    drop(guard);
    emit_status(&app, &st);
    windows::on_focus_ended(&app);
    Ok(st)
}

#[tauri::command]
pub fn focus_pause(app: AppHandle, state: State<AppState>) -> Status {
    let mut guard = state.focus.lock().unwrap();
    if let Some(a) = guard.as_mut() {
        a.pause();
    }
    let st = focus::status(&guard);
    emit_status(&app, &st);
    st
}

#[tauri::command]
pub fn focus_resume(app: AppHandle, state: State<AppState>) -> Status {
    let mut guard = state.focus.lock().unwrap();
    if let Some(a) = guard.as_mut() {
        a.resume();
    }
    let st = focus::status(&guard);
    emit_status(&app, &st);
    st
}

#[tauri::command]
pub fn focus_add(app: AppHandle, state: State<AppState>, minutes: u32) -> Status {
    let mut guard = state.focus.lock().unwrap();
    if let Some(a) = guard.as_mut() {
        a.add_minutes(u64::from(minutes.clamp(1, 120)));
    }
    let st = focus::status(&guard);
    emit_status(&app, &st);
    st
}

#[derive(Serialize)]
pub struct StopResult {
    pub kind: Option<Kind>,
    pub minutes: i64,
    pub points: i64,
}

#[tauri::command]
pub fn focus_stop(app: AppHandle, state: State<AppState>) -> R<StopResult> {
    let active = state.focus.lock().unwrap().take();
    let Some(a) = active else {
        return Ok(StopResult { kind: None, minutes: 0, points: 0 });
    };
    let elapsed = a.elapsed() as i64;
    let points = match a.session_id {
        Some(id) => state
            .db
            .lock()
            .unwrap()
            .end_session(id, elapsed, a.elapsed() >= a.planned_secs)?,
        None => 0,
    };
    if a.kind == Kind::Focus {
        focus::apply_site_block(&app, false);
    }
    emit_status(&app, &focus::status(&None));
    if let Some(tray) = app.tray_by_id("main") {
        let _ = tray.set_title(Some(""));
    }
    windows::on_focus_ended(&app);
    Ok(StopResult { kind: Some(a.kind), minutes: elapsed / 60, points })
}

// -- settings --------------------------------------------------------------

/// Saves and applies settings, and tells every window (the pill can change
/// them too).
fn store_settings(app: &AppHandle, state: &AppState, settings: &Settings) -> R<()> {
    let json = serde_json::to_string(settings).map_err(|e| e.to_string())?;
    state.db.lock().unwrap().set_kv(KV_SETTINGS, &json)?;
    *state.settings.lock().unwrap() = settings.clone();
    let _ = app.emit("settings-changed", settings);
    Ok(())
}

#[tauri::command]
pub fn get_settings(state: State<AppState>) -> Settings {
    state.settings.lock().unwrap().clone()
}

#[tauri::command]
pub fn save_settings(app: AppHandle, state: State<AppState>, settings: Settings) -> R<Settings> {
    let settings = settings.normalized();
    let old = state.settings.lock().unwrap().clone();
    if settings.capture_shortcut != old.capture_shortcut {
        crate::register_capture(&app, &settings.capture_shortcut).inspect_err(|_| {
            let _ = crate::register_capture(&app, &old.capture_shortcut);
        })?;
    }
    store_settings(&app, &state, &settings)?;
    // A running session picks up changed blocking and pill settings right away.
    let focusing = state.focus.lock().unwrap().as_ref().is_some_and(|a| a.kind == Kind::Focus);
    if focusing && windows::pills_visible(&app) {
        windows::show_pills(&app, false);
    }
    if focusing {
        let on = settings.block_sites && !settings.blocked_sites.is_empty();
        focus::apply_site_block(&app, on);
    }
    Ok(settings)
}

#[tauri::command]
pub async fn running_apps(app: AppHandle) -> R<Vec<BlockedApp>> {
    let (tx, rx) = std::sync::mpsc::channel();
    app.run_on_main_thread(move || {
        let _ = tx.send(apps::running_apps());
    })
    .map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || rx.recv().map_err(|e| e.to_string()))
        .await
        .map_err(|e| e.to_string())?
}

#[derive(Serialize)]
pub struct BlockerStatus {
    pub helper_ready: bool,
    pub sites_blocked: bool,
}

#[tauri::command]
pub async fn blocker_status(state: State<'_, AppState>) -> R<BlockerStatus> {
    let ready = tauri::async_runtime::spawn_blocking(blocker::helper_ready)
        .await
        .map_err(|e| e.to_string())?;
    Ok(BlockerStatus { helper_ready: ready, sites_blocked: *state.sites_blocked.lock().unwrap() })
}

#[tauri::command]
pub async fn blocker_install() -> R<()> {
    tauri::async_runtime::spawn_blocking(blocker::install)
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn blocker_uninstall(state: State<'_, AppState>) -> R<()> {
    tauri::async_runtime::spawn_blocking(blocker::uninstall)
        .await
        .map_err(|e| e.to_string())??;
    *state.sites_blocked.lock().unwrap() = false;
    Ok(())
}

#[tauri::command]
pub async fn claude_version() -> Option<String> {
    let out = tokio::process::Command::new("claude")
        .arg("--version")
        .env("PATH", ai::login_path())
        .output()
        .await
        .ok()?;
    out.status
        .success()
        .then(|| String::from_utf8_lossy(&out.stdout).trim().to_string())
}
