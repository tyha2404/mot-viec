use std::collections::HashMap;
use std::sync::Mutex;

use crate::db::{Db, today};
use crate::focus::Active;
use crate::settings::Settings;

pub struct AppState {
    pub db: Mutex<Db>,
    pub settings: Mutex<Settings>,
    pub focus: Mutex<Option<Active>>,
    /// Whether /etc/hosts currently holds our block.
    pub sites_blocked: Mutex<bool>,
    /// Pill window label to the screen it belongs to.
    pub pill_screens: Mutex<HashMap<String, String>>,
    /// Pills unfolded by the pointer, to how far each was pushed left to fit
    /// on its screen.
    pub pill_open: Mutex<HashMap<String, i32>>,
    /// Pills whose webview reported pointer-leave, plus the cursor coordinates
    /// at that moment (to ignore stale XWayland coordinates over Wayland apps).
    pub pill_left: Mutex<HashMap<String, Option<(i64, i64)>>>,
}

pub const KV_SETTINGS: &str = "settings";
pub const KV_BAD_DAY: &str = "bad_day";
pub const KV_CURRENT: &str = "current_task";

impl AppState {
    pub fn new(db: Db) -> Self {
        let settings = db
            .get_kv(KV_SETTINGS)
            .ok()
            .flatten()
            .and_then(|s| serde_json::from_str::<Settings>(&s).ok())
            .unwrap_or_default()
            .normalized();
        Self {
            db: Mutex::new(db),
            settings: Mutex::new(settings),
            focus: Mutex::new(None),
            sites_blocked: Mutex::new(false),
            pill_screens: Mutex::new(HashMap::new()),
            pill_open: Mutex::new(HashMap::new()),
            pill_left: Mutex::new(HashMap::new()),
        }
    }

    pub fn bad_day(&self) -> bool {
        let db = self.db.lock().unwrap();
        db.get_kv(KV_BAD_DAY).ok().flatten().as_deref() == Some(today().as_str())
    }
}
