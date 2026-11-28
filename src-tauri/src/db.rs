//! SQLite storage: tasks (with one level of steps), focus sessions, the
//! thought inbox, points and a small key-value table for settings.
//!
//! Times are local wall-clock strings (`YYYY-MM-DDTHH:MM:SS`) so "today" and
//! the day of a win are plain string prefixes.

use std::collections::BTreeSet;
use std::path::Path;

use chrono::{Datelike, Duration, Local, NaiveDate};
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};

pub type Result<T> = std::result::Result<T, String>;

/// SQLite errors mean nothing to the user: log the real one, show a sentence
/// that says what to do.
fn err(e: rusqlite::Error) -> String {
    use rusqlite::ErrorCode::*;
    eprintln!("db: {e}");
    match e.sqlite_error_code() {
        Some(DatabaseBusy | DatabaseLocked) => "Dữ liệu đang bận. Thử lại sau giây lát.",
        Some(DiskFull) => "Ổ đĩa đã đầy nên chưa lưu được. Dọn bớt chỗ rồi thử lại.",
        Some(ReadOnly | PermissionDenied | CannotOpen) => {
            "Không ghi được vào thư mục dữ liệu của app. Kiểm tra quyền truy cập rồi mở lại app."
        }
        Some(DatabaseCorrupt | NotADatabase) => "Tệp dữ liệu bị hỏng. Hãy mở lại app; nếu vẫn lỗi, báo cho người phát triển.",
        _ => "Chưa đọc/ghi được dữ liệu. Thử lại nhé; nếu vẫn lỗi, hãy mở lại app.",
    }
    .into()
}

pub fn now() -> String {
    Local::now().format("%Y-%m-%dT%H:%M:%S").to_string()
}

pub fn today() -> String {
    Local::now().format("%Y-%m-%d").to_string()
}

/// Bit for today in a repeat mask: Monday is bit 0, Sunday bit 6.
fn today_bit() -> i64 {
    1 << Local::now().weekday().num_days_from_monday()
}

/// Every day of the week.
pub const EVERY_DAY: i64 = 0b111_1111;

/// Points for finishing things. Focus earns one point per focused minute.
pub const STEP_POINTS: i64 = 10;
pub const TASK_POINTS: i64 = 25;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Task {
    pub id: i64,
    pub title: String,
    pub parent_id: Option<i64>,
    pub minutes: Option<i64>,
    pub position: i64,
    pub done_at: Option<String>,
    pub created_at: String,
    /// Set on a repeating task (a template): the weekdays it comes back on,
    /// Monday = bit 0. Templates are never done themselves; each day they
    /// are due, a copy of them lands in today's plan.
    pub repeat: Option<i64>,
    /// The day this task is planned for (`YYYY-MM-DD`), if any.
    pub plan_date: Option<String>,
    /// For a day's copy of a repeating task: the template it came from.
    pub origin_id: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NewStep {
    pub title: String,
    pub minutes: Option<i64>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Thought {
    pub id: i64,
    pub text: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct Win {
    pub at: String,
    pub title: String,
    /// "step", "task" or "focus".
    pub kind: String,
    pub minutes: Option<i64>,
}

#[derive(Debug, Clone, Serialize)]
pub struct DayMinutes {
    pub date: String,
    pub minutes: i64,
}

#[derive(Debug, Clone, Serialize)]
pub struct Review {
    pub date: String,
    pub focus_minutes: i64,
    pub sessions: i64,
    pub points_today: i64,
    pub points_total: i64,
    pub streak: i64,
    pub wins: Vec<Win>,
    pub week: Vec<DayMinutes>,
}

pub struct Db {
    conn: Connection,
}

const SCHEMA: &str = "
CREATE TABLE IF NOT EXISTS tasks(
    id INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    parent_id INTEGER REFERENCES tasks(id) ON DELETE CASCADE,
    minutes INTEGER,
    position INTEGER NOT NULL DEFAULT 0,
    done_at TEXT,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS tasks_parent ON tasks(parent_id);
CREATE TABLE IF NOT EXISTS sessions(
    id INTEGER PRIMARY KEY,
    task_id INTEGER REFERENCES tasks(id) ON DELETE SET NULL,
    task_title TEXT NOT NULL DEFAULT '',
    started_at TEXT NOT NULL,
    ended_at TEXT,
    planned_secs INTEGER NOT NULL,
    focused_secs INTEGER NOT NULL DEFAULT 0,
    completed INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS thoughts(
    id INTEGER PRIMARY KEY,
    text TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS points(
    id INTEGER PRIMARY KEY,
    at TEXT NOT NULL,
    amount INTEGER NOT NULL,
    reason TEXT NOT NULL,
    task_id INTEGER
);
CREATE TABLE IF NOT EXISTS kv(key TEXT PRIMARY KEY, value TEXT NOT NULL);
";

/// Columns added after the first release, as (name, definition).
const ADDED_TASK_COLUMNS: &[(&str, &str)] = &[
    ("repeat", "INTEGER"),
    ("plan_date", "TEXT"),
    ("origin_id", "INTEGER REFERENCES tasks(id) ON DELETE SET NULL"),
    ("spawned_on", "TEXT"),
];

fn row_task(r: &rusqlite::Row) -> rusqlite::Result<Task> {
    Ok(Task {
        id: r.get(0)?,
        title: r.get(1)?,
        parent_id: r.get(2)?,
        minutes: r.get(3)?,
        position: r.get(4)?,
        done_at: r.get(5)?,
        created_at: r.get(6)?,
        repeat: r.get(7)?,
        plan_date: r.get(8)?,
        origin_id: r.get(9)?,
    })
}

const TASK_COLS: &str = "t.id, t.title, t.parent_id, t.minutes, t.position, t.done_at, t.created_at, \
                         t.repeat, t.plan_date, t.origin_id";

impl Db {
    pub fn open(path: &Path) -> Result<Self> {
        Self::init(Connection::open(path).map_err(err)?)
    }

    #[cfg(test)]
    pub fn memory() -> Result<Self> {
        Self::init(Connection::open_in_memory().map_err(err)?)
    }

    fn init(conn: Connection) -> Result<Self> {
        conn.execute_batch("PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;")
            .map_err(err)?;
        conn.execute_batch(SCHEMA).map_err(err)?;
        let have: Vec<String> = {
            let mut stmt = conn.prepare("SELECT name FROM pragma_table_info('tasks')").map_err(err)?;
            let rows = stmt.query_map([], |r| r.get(0)).map_err(err)?;
            rows.collect::<rusqlite::Result<_>>().map_err(err)?
        };
        for (name, def) in ADDED_TASK_COLUMNS {
            if !have.iter().any(|h| h == name) {
                conn.execute_batch(&format!("ALTER TABLE tasks ADD COLUMN {name} {def}"))
                    .map_err(err)?;
            }
        }
        conn.execute_batch("CREATE INDEX IF NOT EXISTS tasks_origin ON tasks(origin_id, plan_date)")
            .map_err(err)?;
        Ok(Self { conn })
    }

    // -- key-value ---------------------------------------------------------

    pub fn get_kv(&self, key: &str) -> Result<Option<String>> {
        self.conn
            .query_row("SELECT value FROM kv WHERE key = ?", [key], |r| r.get(0))
            .optional()
            .map_err(err)
    }

    pub fn set_kv(&self, key: &str, value: &str) -> Result<()> {
        self.conn
            .execute(
                "INSERT INTO kv(key, value) VALUES(?1, ?2)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                params![key, value],
            )
            .map(|_| ())
            .map_err(err)
    }

    pub fn delete_kv(&self, key: &str) -> Result<()> {
        self.conn
            .execute("DELETE FROM kv WHERE key = ?", [key])
            .map(|_| ())
            .map_err(err)
    }

    // -- tasks -------------------------------------------------------------

    /// Open tasks plus tasks finished in the last `keep_days`, with their steps.
    pub fn list_tasks(&self, keep_days: i64) -> Result<Vec<Task>> {
        let since = (Local::now() - Duration::days(keep_days))
            .format("%Y-%m-%dT%H:%M:%S")
            .to_string();
        let sql = format!(
            "SELECT {TASK_COLS} FROM tasks t LEFT JOIN tasks p ON t.parent_id = p.id
             WHERE (t.parent_id IS NULL AND (t.done_at IS NULL OR t.done_at >= ?1))
                OR (t.parent_id IS NOT NULL AND (p.done_at IS NULL OR p.done_at >= ?1))
             ORDER BY t.position, t.id"
        );
        let mut stmt = self.conn.prepare(&sql).map_err(err)?;
        let rows = stmt.query_map([since], row_task).map_err(err)?;
        rows.collect::<rusqlite::Result<_>>().map_err(err)
    }

    pub fn get_task(&self, id: i64) -> Result<Option<Task>> {
        let sql = format!("SELECT {TASK_COLS} FROM tasks t WHERE t.id = ?");
        self.conn
            .query_row(&sql, [id], row_task)
            .optional()
            .map_err(err)
    }

    pub fn steps_of(&self, parent: i64) -> Result<Vec<Task>> {
        let sql = format!(
            "SELECT {TASK_COLS} FROM tasks t WHERE t.parent_id = ? ORDER BY t.position, t.id"
        );
        let mut stmt = self.conn.prepare(&sql).map_err(err)?;
        let rows = stmt.query_map([parent], row_task).map_err(err)?;
        rows.collect::<rusqlite::Result<_>>().map_err(err)
    }

    /// The current task (from `current_task` in kv) and its first open step.
    pub fn current_step(&self) -> Result<Option<(Task, Option<Task>)>> {
        let Some(id) = self.get_kv("current_task")?.and_then(|v| v.parse::<i64>().ok()) else {
            return Ok(None);
        };
        let Some(task) = self.get_task(id)?.filter(|t| t.done_at.is_none()) else {
            return Ok(None);
        };
        let step = self.steps_of(id)?.into_iter().find(|s| s.done_at.is_none());
        Ok(Some((task, step)))
    }

    pub fn add_task(&self, title: &str, parent_id: Option<i64>, minutes: Option<i64>) -> Result<Task> {
        let title = title.trim();
        if title.is_empty() {
            return Err("Tên việc đang trống.".into());
        }
        if let Some(p) = parent_id {
            match self.get_task(p)? {
                None => return Err("Không tìm thấy việc cha.".into()),
                Some(t) if t.parent_id.is_some() => {
                    return Err("Chỉ chia được một cấp bước.".into());
                }
                _ => {}
            }
        }
        let position: i64 = self
            .conn
            .query_row(
                "SELECT COALESCE(MAX(position), -1) + 1 FROM tasks WHERE parent_id IS ?",
                [parent_id],
                |r| r.get(0),
            )
            .map_err(err)?;
        self.conn
            .execute(
                "INSERT INTO tasks(title, parent_id, minutes, position, created_at)
                 VALUES(?1, ?2, ?3, ?4, ?5)",
                params![title, parent_id, minutes, position, now()],
            )
            .map_err(err)?;
        let id = self.conn.last_insert_rowid();
        self.get_task(id)?.ok_or_else(|| "Không lưu được việc.".into())
    }

    pub fn add_steps(&self, parent_id: i64, steps: &[NewStep]) -> Result<Vec<Task>> {
        steps
            .iter()
            .filter(|s| !s.title.trim().is_empty())
            .map(|s| self.add_task(&s.title, Some(parent_id), s.minutes))
            .collect()
    }

    pub fn update_task(&self, id: i64, title: &str, minutes: Option<i64>) -> Result<()> {
        let title = title.trim();
        if title.is_empty() {
            return Err("Tên việc đang trống.".into());
        }
        self.conn
            .execute(
                "UPDATE tasks SET title = ?1, minutes = ?2 WHERE id = ?3",
                params![title, minutes, id],
            )
            .map(|_| ())
            .map_err(err)
    }

    /// Moves a task one place up (-1) or down (+1) among its siblings.
    pub fn move_task(&mut self, id: i64, dir: i64) -> Result<()> {
        let task = self.get_task(id)?.ok_or("Không tìm thấy việc.")?;
        let siblings: Vec<Task> = match task.parent_id {
            Some(p) => self.steps_of(p)?,
            None => self
                .list_tasks(0)?
                .into_iter()
                .filter(|t| t.parent_id.is_none() && t.done_at.is_none() && t.repeat.is_none())
                .collect(),
        };
        let Some(i) = siblings.iter().position(|t| t.id == id) else {
            return Ok(());
        };
        let j = i as i64 + dir;
        if j < 0 || j >= siblings.len() as i64 {
            return Ok(());
        }
        let mut order: Vec<i64> = siblings.iter().map(|t| t.id).collect();
        order.swap(i, j as usize);
        let tx = self.conn.transaction().map_err(err)?;
        for (pos, tid) in order.iter().enumerate() {
            tx.execute("UPDATE tasks SET position = ?1 WHERE id = ?2", params![pos as i64, tid])
                .map_err(err)?;
        }
        tx.commit().map_err(err)
    }

    /// Marks a task or step done (or not). Returns the points earned (or
    /// taken back when un-ticking).
    pub fn set_done(&self, id: i64, done: bool) -> Result<i64> {
        let task = self.get_task(id)?.ok_or("Không tìm thấy việc.")?;
        if done == task.done_at.is_some() {
            return Ok(0);
        }
        let template = match task.parent_id {
            Some(p) => self.get_task(p)?.is_some_and(|t| t.repeat.is_some()),
            None => task.repeat.is_some(),
        };
        if template {
            return Err("Việc lặp lại được đánh dấu xong ở bản của từng ngày.".into());
        }
        if done {
            self.conn
                .execute("UPDATE tasks SET done_at = ?1 WHERE id = ?2", params![now(), id])
                .map_err(err)?;
            let (amount, reason) = if task.parent_id.is_some() {
                (STEP_POINTS, "step")
            } else {
                (TASK_POINTS, "task")
            };
            self.add_points(amount, reason, Some(id))?;
            Ok(amount)
        } else {
            self.conn
                .execute("UPDATE tasks SET done_at = NULL WHERE id = ?", [id])
                .map_err(err)?;
            let taken: i64 = self
                .conn
                .query_row(
                    "SELECT COALESCE(SUM(amount), 0) FROM points
                     WHERE task_id = ? AND reason IN ('step', 'task')",
                    [id],
                    |r| r.get(0),
                )
                .map_err(err)?;
            self.conn
                .execute(
                    "DELETE FROM points WHERE task_id = ? AND reason IN ('step', 'task')",
                    [id],
                )
                .map_err(err)?;
            Ok(-taken)
        }
    }

    /// Deletes the steps of a task, or only its unfinished ones. Returns
    /// what was deleted.
    pub fn clear_steps(&self, parent: i64, only_open: bool) -> Result<Vec<Task>> {
        let gone: Vec<Task> = self
            .steps_of(parent)?
            .into_iter()
            .filter(|s| !only_open || s.done_at.is_none())
            .collect();
        for s in &gone {
            self.delete_task(s.id)?;
        }
        Ok(gone)
    }

    pub fn delete_task(&self, id: i64) -> Result<()> {
        self.conn
            .execute("DELETE FROM tasks WHERE id = ?", [id])
            .map(|_| ())
            .map_err(err)
    }

    // -- the day's plan and repeating tasks ---------------------------------

    /// Puts a top-level task on today's plan, or takes it off.
    pub fn set_plan(&self, id: i64, on: bool) -> Result<()> {
        let day = on.then(today);
        self.conn
            .execute(
                "UPDATE tasks SET plan_date = ?1 WHERE id = ?2 AND parent_id IS NULL AND repeat IS NULL",
                params![day, id],
            )
            .map(|_| ())
            .map_err(err)
    }

    /// Open tasks planned for an earlier day that never got done.
    pub fn leftovers(&self) -> Result<i64> {
        self.conn
            .query_row(
                "SELECT COUNT(*) FROM tasks WHERE parent_id IS NULL AND repeat IS NULL
                 AND done_at IS NULL AND plan_date < ?",
                [today()],
                |r| r.get(0),
            )
            .map_err(err)
    }

    /// Moves those leftovers onto today's plan. Returns how many moved.
    pub fn plan_leftovers(&self) -> Result<i64> {
        self.conn
            .execute(
                "UPDATE tasks SET plan_date = ?1 WHERE parent_id IS NULL AND repeat IS NULL
                 AND done_at IS NULL AND plan_date < ?1",
                [today()],
            )
            .map(|n| n as i64)
            .map_err(err)
    }

    /// (planned for today, of which done) for top-level tasks.
    pub fn plan_count(&self) -> Result<(i64, i64)> {
        self.conn
            .query_row(
                "SELECT COUNT(*), COALESCE(SUM(done_at IS NOT NULL), 0) FROM tasks
                 WHERE parent_id IS NULL AND repeat IS NULL AND plan_date = ?",
                [today()],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .map_err(err)
    }

    /// Makes a top-level task repeat on the weekdays in `mask`, or changes
    /// its days. A plain task turns into a template: its ticks are cleared
    /// and today's copy is made if today is one of its days.
    pub fn set_repeat(&self, id: i64, mask: i64) -> Result<()> {
        let mask = mask & EVERY_DAY;
        if mask == 0 {
            return Err("Chọn ít nhất một ngày trong tuần.".into());
        }
        let task = self.get_task(id)?.ok_or("Không tìm thấy việc.")?;
        if task.parent_id.is_some() {
            return Err("Chỉ việc chính mới lặp lại được, bước thì không.".into());
        }
        if task.origin_id.is_some() {
            return Err("Đây là bản của một việc lặp lại. Sửa ngày lặp ở việc gốc.".into());
        }
        if task.repeat.is_none() {
            self.conn
                .execute(
                    "UPDATE tasks SET done_at = NULL WHERE id = ?1 OR parent_id = ?1",
                    [id],
                )
                .map_err(err)?;
            self.conn
                .execute(
                    "UPDATE tasks SET plan_date = NULL, spawned_on = NULL WHERE id = ?",
                    [id],
                )
                .map_err(err)?;
        }
        self.conn
            .execute("UPDATE tasks SET repeat = ?1 WHERE id = ?2", params![mask, id])
            .map_err(err)?;
        self.roll_day()?;
        Ok(())
    }

    /// Today's copy of a template, if there is one.
    pub fn today_copy(&self, template: i64) -> Result<Option<Task>> {
        let sql = format!(
            "SELECT {TASK_COLS} FROM tasks t WHERE t.origin_id = ?1 AND t.plan_date = ?2
             AND t.parent_id IS NULL ORDER BY t.id DESC LIMIT 1"
        );
        self.conn
            .query_row(&sql, params![template, today()], row_task)
            .optional()
            .map_err(err)
    }

    fn spawn(&self, template: &Task) -> Result<()> {
        let day = today();
        let position: i64 = self
            .conn
            .query_row(
                "SELECT COALESCE(MAX(position), -1) + 1 FROM tasks WHERE parent_id IS NULL",
                [],
                |r| r.get(0),
            )
            .map_err(err)?;
        self.conn
            .execute(
                "INSERT INTO tasks(title, minutes, position, created_at, plan_date, origin_id)
                 VALUES(?1, ?2, ?3, ?4, ?5, ?6)",
                params![template.title, template.minutes, position, now(), day, template.id],
            )
            .map_err(err)?;
        let copy = self.conn.last_insert_rowid();
        self.copy_steps(template.id, copy)?;
        self.conn
            .execute("UPDATE tasks SET spawned_on = ?1 WHERE id = ?2", params![day, template.id])
            .map(|_| ())
            .map_err(err)
    }

    fn copy_steps(&self, from: i64, to: i64) -> Result<()> {
        self.conn
            .execute(
                "INSERT INTO tasks(title, parent_id, minutes, position, created_at)
                 SELECT title, ?2, minutes, position, ?3 FROM tasks WHERE parent_id = ?1",
                params![from, to, now()],
            )
            .map(|_| ())
            .map_err(err)
    }

    /// Starts a new day when needed: unfinished copies of repeating tasks
    /// from earlier days go away (no pile of missed habits), and templates
    /// due today get their copy. Safe to call often. Returns true when
    /// something changed.
    pub fn roll_day(&self) -> Result<bool> {
        let day = today();
        let removed = self
            .conn
            .execute(
                "DELETE FROM tasks WHERE origin_id IS NOT NULL AND parent_id IS NULL
                 AND done_at IS NULL AND plan_date < ?",
                [&day],
            )
            .map_err(err)?;
        let due: Vec<Task> = {
            let sql = format!(
                "SELECT {TASK_COLS} FROM tasks t WHERE t.parent_id IS NULL AND t.repeat IS NOT NULL
                 AND (t.repeat & ?1) != 0 AND (t.spawned_on IS NULL OR t.spawned_on < ?2)
                 ORDER BY t.position, t.id"
            );
            let mut stmt = self.conn.prepare(&sql).map_err(err)?;
            let rows = stmt.query_map(params![today_bit(), day], row_task).map_err(err)?;
            rows.collect::<rusqlite::Result<_>>().map_err(err)?
        };
        for t in &due {
            self.spawn(t)?;
        }
        Ok(removed > 0 || !due.is_empty())
    }

    /// After a template or one of its steps changed: if today's copy is
    /// still untouched, rebuild it so the change shows today, not tomorrow.
    pub fn sync_today(&self, template: i64) -> Result<()> {
        let Some(t) = self.get_task(template)?.filter(|t| t.repeat.is_some()) else {
            return Ok(());
        };
        let Some(copy) = self.today_copy(template)? else {
            return Ok(());
        };
        let started = copy.done_at.is_some() || self.steps_of(copy.id)?.iter().any(|s| s.done_at.is_some());
        if started {
            return Ok(());
        }
        self.conn
            .execute(
                "UPDATE tasks SET title = ?1, minutes = ?2 WHERE id = ?3",
                params![t.title, t.minutes, copy.id],
            )
            .map_err(err)?;
        self.conn
            .execute("DELETE FROM tasks WHERE parent_id = ?", [copy.id])
            .map_err(err)?;
        self.copy_steps(template, copy.id)
    }

    /// The top-level task a task or step belongs to.
    pub fn root_of(&self, id: i64) -> Result<Option<Task>> {
        match self.get_task(id)? {
            Some(t) => match t.parent_id {
                Some(p) => self.get_task(p),
                None => Ok(Some(t)),
            },
            None => Ok(None),
        }
    }

    // -- thoughts ----------------------------------------------------------

    pub fn list_thoughts(&self) -> Result<Vec<Thought>> {
        let mut stmt = self
            .conn
            .prepare("SELECT id, text, created_at FROM thoughts ORDER BY id DESC")
            .map_err(err)?;
        let rows = stmt
            .query_map([], |r| {
                Ok(Thought {
                    id: r.get(0)?,
                    text: r.get(1)?,
                    created_at: r.get(2)?,
                })
            })
            .map_err(err)?;
        rows.collect::<rusqlite::Result<_>>().map_err(err)
    }

    pub fn add_thought(&self, text: &str) -> Result<()> {
        let text = text.trim();
        if text.is_empty() {
            return Ok(());
        }
        self.conn
            .execute(
                "INSERT INTO thoughts(text, created_at) VALUES(?1, ?2)",
                params![text, now()],
            )
            .map(|_| ())
            .map_err(err)
    }

    pub fn delete_thought(&self, id: i64) -> Result<()> {
        self.conn
            .execute("DELETE FROM thoughts WHERE id = ?", [id])
            .map(|_| ())
            .map_err(err)
    }

    pub fn thought_to_task(&self, id: i64) -> Result<Task> {
        let text: String = self
            .conn
            .query_row("SELECT text FROM thoughts WHERE id = ?", [id], |r| r.get(0))
            .map_err(err)?;
        let task = self.add_task(&text, None, None)?;
        self.delete_thought(id)?;
        Ok(task)
    }

    // -- sessions & points -------------------------------------------------

    pub fn start_session(&self, task_id: Option<i64>, task_title: &str, planned_secs: i64) -> Result<i64> {
        self.conn
            .execute(
                "INSERT INTO sessions(task_id, task_title, started_at, planned_secs)
                 VALUES(?1, ?2, ?3, ?4)",
                params![task_id, task_title, now(), planned_secs],
            )
            .map_err(err)?;
        Ok(self.conn.last_insert_rowid())
    }

    pub fn save_progress(&self, id: i64, focused_secs: i64) -> Result<()> {
        self.conn
            .execute(
                "UPDATE sessions SET focused_secs = ?1 WHERE id = ?2",
                params![focused_secs, id],
            )
            .map(|_| ())
            .map_err(err)
    }

    /// Closes a session and returns the focus points it earned.
    pub fn end_session(&self, id: i64, focused_secs: i64, completed: bool) -> Result<i64> {
        self.conn
            .execute(
                "UPDATE sessions SET ended_at = ?1, focused_secs = ?2, completed = ?3 WHERE id = ?4",
                params![now(), focused_secs, completed, id],
            )
            .map_err(err)?;
        let minutes = focused_secs / 60;
        if minutes > 0 {
            self.add_points(minutes, "focus", None)?;
        }
        Ok(minutes)
    }

    /// Closes sessions left open by a crash or a force quit, keeping the
    /// focus time saved so far.
    pub fn close_dangling_sessions(&self) -> Result<()> {
        let open: Vec<(i64, i64)> = {
            let mut stmt = self
                .conn
                .prepare("SELECT id, focused_secs FROM sessions WHERE ended_at IS NULL")
                .map_err(err)?;
            let rows = stmt
                .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))
                .map_err(err)?;
            rows.collect::<rusqlite::Result<_>>().map_err(err)?
        };
        for (id, secs) in open {
            self.end_session(id, secs, false)?;
        }
        Ok(())
    }

    pub fn add_points(&self, amount: i64, reason: &str, task_id: Option<i64>) -> Result<()> {
        self.conn
            .execute(
                "INSERT INTO points(at, amount, reason, task_id) VALUES(?1, ?2, ?3, ?4)",
                params![now(), amount, reason, task_id],
            )
            .map(|_| ())
            .map_err(err)
    }

    /// Focus sessions of at least five minutes finished today.
    pub fn sessions_today(&self) -> Result<i64> {
        self.conn
            .query_row(
                "SELECT COUNT(*) FROM sessions
                 WHERE substr(started_at, 1, 10) = ? AND focused_secs >= 300",
                [today()],
                |r| r.get(0),
            )
            .map_err(err)
    }

    /// Days with at least five focused minutes or one finished step/task.
    fn active_days(&self) -> Result<BTreeSet<String>> {
        let mut stmt = self
            .conn
            .prepare(
                "SELECT d FROM (
                    SELECT substr(started_at, 1, 10) AS d FROM sessions
                    GROUP BY d HAVING SUM(focused_secs) >= 300
                    UNION
                    SELECT substr(done_at, 1, 10) FROM tasks WHERE done_at IS NOT NULL
                 )",
            )
            .map_err(err)?;
        let rows = stmt.query_map([], |r| r.get(0)).map_err(err)?;
        rows.collect::<rusqlite::Result<_>>().map_err(err)
    }

    /// Consecutive active days ending today; a day not yet active today does
    /// not break the streak.
    pub fn streak(&self) -> Result<i64> {
        let days = self.active_days()?;
        let mut day = Local::now().date_naive();
        if !days.contains(&day.to_string()) {
            day = day.pred_opt().unwrap_or(day);
        }
        let mut n = 0;
        while days.contains(&day.to_string()) {
            n += 1;
            day = match day.pred_opt() {
                Some(d) => d,
                None => break,
            };
        }
        Ok(n)
    }

    pub fn review(&self, date: &str) -> Result<Review> {
        let day = NaiveDate::parse_from_str(date, "%Y-%m-%d").map_err(|e| e.to_string())?;
        let (focus_secs, sessions): (i64, i64) = self
            .conn
            .query_row(
                "SELECT COALESCE(SUM(focused_secs), 0),
                        COALESCE(SUM(CASE WHEN focused_secs >= 300 THEN 1 ELSE 0 END), 0)
                 FROM sessions WHERE substr(started_at, 1, 10) = ?",
                [date],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .map_err(err)?;
        let points_today: i64 = self
            .conn
            .query_row(
                "SELECT COALESCE(SUM(amount), 0) FROM points WHERE substr(at, 1, 10) = ?",
                [date],
                |r| r.get(0),
            )
            .map_err(err)?;
        let points_total: i64 = self
            .conn
            .query_row("SELECT COALESCE(SUM(amount), 0) FROM points", [], |r| r.get(0))
            .map_err(err)?;

        let mut wins: Vec<Win> = Vec::new();
        {
            let mut stmt = self
                .conn
                .prepare(
                    "SELECT done_at, title, parent_id IS NOT NULL FROM tasks
                     WHERE substr(done_at, 1, 10) = ?",
                )
                .map_err(err)?;
            let rows = stmt
                .query_map([date], |r| {
                    let step: bool = r.get(2)?;
                    Ok(Win {
                        at: r.get(0)?,
                        title: r.get(1)?,
                        kind: if step { "step" } else { "task" }.into(),
                        minutes: None,
                    })
                })
                .map_err(err)?;
            for w in rows {
                wins.push(w.map_err(err)?);
            }
            let mut stmt = self
                .conn
                .prepare(
                    "SELECT started_at, task_title, focused_secs FROM sessions
                     WHERE substr(started_at, 1, 10) = ? AND focused_secs >= 300",
                )
                .map_err(err)?;
            let rows = stmt
                .query_map([date], |r| {
                    let secs: i64 = r.get(2)?;
                    Ok(Win {
                        at: r.get(0)?,
                        title: r.get(1)?,
                        kind: "focus".into(),
                        minutes: Some(secs / 60),
                    })
                })
                .map_err(err)?;
            for w in rows {
                wins.push(w.map_err(err)?);
            }
        }
        wins.sort_by(|a, b| a.at.cmp(&b.at));

        let mut week = Vec::new();
        for back in (0..7).rev() {
            let d = (day - Duration::days(back)).to_string();
            let secs: i64 = self
                .conn
                .query_row(
                    "SELECT COALESCE(SUM(focused_secs), 0) FROM sessions
                     WHERE substr(started_at, 1, 10) = ?",
                    [&d],
                    |r| r.get(0),
                )
                .map_err(err)?;
            week.push(DayMinutes { date: d, minutes: secs / 60 });
        }

        Ok(Review {
            date: date.to_string(),
            focus_minutes: focus_secs / 60,
            sessions,
            points_today,
            points_total,
            streak: self.streak()?,
            wins,
            week,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn steps_only_one_level() {
        let db = Db::memory().unwrap();
        let t = db.add_task("Viết báo cáo", None, None).unwrap();
        let s = db.add_task("Mở file", Some(t.id), Some(5)).unwrap();
        assert!(db.add_task("Quá sâu", Some(s.id), None).is_err());
        assert_eq!(db.steps_of(t.id).unwrap().len(), 1);
    }

    #[test]
    fn done_points_round_trip() {
        let db = Db::memory().unwrap();
        let t = db.add_task("Việc", None, None).unwrap();
        let s = db.add_task("Bước", Some(t.id), None).unwrap();
        assert_eq!(db.set_done(s.id, true).unwrap(), STEP_POINTS);
        assert_eq!(db.set_done(s.id, true).unwrap(), 0);
        assert_eq!(db.set_done(t.id, true).unwrap(), TASK_POINTS);
        assert_eq!(db.set_done(s.id, false).unwrap(), -STEP_POINTS);
        let r = db.review(&today()).unwrap();
        assert_eq!(r.points_total, TASK_POINTS);
        assert_eq!(r.wins.len(), 1);
        assert_eq!(r.streak, 1);
    }

    #[test]
    fn focus_session_counts() {
        let db = Db::memory().unwrap();
        let id = db.start_session(None, "Đọc", 600).unwrap();
        db.save_progress(id, 420).unwrap();
        db.close_dangling_sessions().unwrap();
        let r = db.review(&today()).unwrap();
        assert_eq!(r.focus_minutes, 7);
        assert_eq!(r.sessions, 1);
        assert_eq!(r.points_today, 7);
        assert_eq!(r.week.len(), 7);
        assert_eq!(r.week[6].minutes, 7);
        assert_eq!(db.sessions_today().unwrap(), 1);
    }

    #[test]
    fn move_and_delete_cascade() {
        let mut db = Db::memory().unwrap();
        let a = db.add_task("A", None, None).unwrap();
        let b = db.add_task("B", None, None).unwrap();
        db.add_task("A1", Some(a.id), None).unwrap();
        db.move_task(b.id, -1).unwrap();
        let top: Vec<String> = db
            .list_tasks(14)
            .unwrap()
            .into_iter()
            .filter(|t| t.parent_id.is_none())
            .map(|t| t.title)
            .collect();
        assert_eq!(top, ["B", "A"]);
        db.delete_task(a.id).unwrap();
        assert_eq!(db.list_tasks(14).unwrap().len(), 1);
    }

    #[test]
    fn current_step_follows_kv() {
        let db = Db::memory().unwrap();
        assert!(db.current_step().unwrap().is_none());
        let t = db.add_task("Việc", None, None).unwrap();
        let a = db.add_task("A", Some(t.id), None).unwrap();
        let b = db.add_task("B", Some(t.id), None).unwrap();
        db.set_kv("current_task", &t.id.to_string()).unwrap();
        db.set_done(a.id, true).unwrap();
        let (task, step) = db.current_step().unwrap().unwrap();
        assert_eq!(task.id, t.id);
        assert_eq!(step.unwrap().id, b.id);
    }

    #[test]
    fn plan_and_leftovers() {
        let db = Db::memory().unwrap();
        let a = db.add_task("A", None, None).unwrap();
        let b = db.add_task("B", None, None).unwrap();
        db.set_plan(a.id, true).unwrap();
        db.set_plan(b.id, true).unwrap();
        db.set_done(b.id, true).unwrap();
        assert_eq!(db.plan_count().unwrap(), (2, 1));
        db.conn
            .execute("UPDATE tasks SET plan_date = '2000-01-01'", [])
            .unwrap();
        assert_eq!(db.leftovers().unwrap(), 1);
        assert_eq!(db.plan_leftovers().unwrap(), 1);
        assert_eq!(db.plan_count().unwrap(), (1, 0));
        db.set_plan(a.id, false).unwrap();
        assert_eq!(db.get_task(a.id).unwrap().unwrap().plan_date, None);
    }

    #[test]
    fn repeating_task_copies_each_day() {
        let db = Db::memory().unwrap();
        let t = db.add_task("Uống thuốc", None, None).unwrap();
        let s = db.add_task("Lấy nước", Some(t.id), Some(1)).unwrap();
        db.set_done(s.id, true).unwrap();
        db.set_repeat(t.id, EVERY_DAY).unwrap();

        // The template's ticks are cleared and it cannot be ticked itself.
        assert!(db.steps_of(t.id).unwrap()[0].done_at.is_none());
        assert!(db.set_done(t.id, true).is_err());

        let copy = db.today_copy(t.id).unwrap().unwrap();
        assert_eq!(copy.title, "Uống thuốc");
        assert_eq!(copy.plan_date, Some(today()));
        assert_eq!(db.steps_of(copy.id).unwrap().len(), 1);
        assert!(!db.roll_day().unwrap(), "one copy per day");

        // Template edits reach an untouched copy.
        db.add_task("Uống", Some(t.id), None).unwrap();
        db.update_task(t.id, "Uống thuốc sáng", None).unwrap();
        db.sync_today(t.id).unwrap();
        let copy = db.today_copy(t.id).unwrap().unwrap();
        assert_eq!(copy.title, "Uống thuốc sáng");
        assert_eq!(db.steps_of(copy.id).unwrap().len(), 2);

        // Deleting today's copy does not bring it back today.
        db.delete_task(copy.id).unwrap();
        assert!(!db.roll_day().unwrap());
        assert!(db.today_copy(t.id).unwrap().is_none());

        // Next day: an unfinished old copy goes away and a new one comes.
        db.conn.execute("UPDATE tasks SET spawned_on = '2000-01-01' WHERE id = ?", [t.id]).unwrap();
        db.spawn(&db.get_task(t.id).unwrap().unwrap()).unwrap();
        db.conn
            .execute("UPDATE tasks SET plan_date = '2000-01-01', spawned_on = '2000-01-01' WHERE origin_id = ?1 OR id = ?1", [t.id])
            .unwrap();
        assert!(db.roll_day().unwrap());
        let copies: i64 = db
            .conn
            .query_row("SELECT COUNT(*) FROM tasks WHERE origin_id = ?", [t.id], |r| r.get(0))
            .unwrap();
        assert_eq!(copies, 1);
        assert!(db.today_copy(t.id).unwrap().is_some());
        assert!(db.set_repeat(t.id, 0).is_err());
    }

    #[test]
    fn clear_steps_keeps_done_when_asked() {
        let db = Db::memory().unwrap();
        let t = db.add_task("Việc", None, None).unwrap();
        let a = db.add_task("A", Some(t.id), None).unwrap();
        db.add_task("B", Some(t.id), None).unwrap();
        db.add_task("C", Some(t.id), None).unwrap();
        db.set_done(a.id, true).unwrap();
        assert_eq!(db.clear_steps(t.id, true).unwrap().len(), 2);
        assert_eq!(db.steps_of(t.id).unwrap().len(), 1);
        assert_eq!(db.clear_steps(t.id, false).unwrap().len(), 1);
        assert!(db.steps_of(t.id).unwrap().is_empty());
    }

    #[test]
    fn thought_becomes_task() {
        let db = Db::memory().unwrap();
        db.add_thought("  Gọi mẹ  ").unwrap();
        db.add_thought("   ").unwrap();
        let th = db.list_thoughts().unwrap();
        assert_eq!(th.len(), 1);
        let t = db.thought_to_task(th[0].id).unwrap();
        assert_eq!(t.title, "Gọi mẹ");
        assert!(db.list_thoughts().unwrap().is_empty());
    }
}
