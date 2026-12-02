//! User settings, stored as one JSON value in the `kv` table.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct BlockedApp {
    pub name: String,
    pub bundle_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    pub focus_minutes: u32,
    /// Quick-pick session lengths on the Now page.
    pub quick_minutes: Vec<u32>,
    pub break_minutes: u32,
    /// Focus sessions per day; a bad day lowers it to one.
    pub daily_goal: u32,
    /// Minutes between gentle nudges once a session runs over.
    pub nudge_minutes: u32,
    pub capture_shortcut: String,
    pub block_sites: bool,
    pub blocked_sites: Vec<String>,
    pub block_apps: bool,
    pub blocked_apps: Vec<BlockedApp>,
    /// Run `claude` with the claude.ai login, ignoring API keys from the
    /// environment and the user's Claude Code settings.
    pub ai_claude_login: bool,
    /// Show the full-window focus screen instead of the floating pill.
    pub focus_fullscreen: bool,
    /// Show the floating pill while focusing.
    pub pill_enabled: bool,
    /// One pill on every screen instead of only the main one.
    pub pill_all_screens: bool,
    /// Shrink the pill to the dial and the time; the buttons show on hover.
    pub pill_compact: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            focus_minutes: 25,
            quick_minutes: vec![10, 15, 25, 45],
            break_minutes: 5,
            daily_goal: 4,
            nudge_minutes: 15,
            capture_shortcut: "Alt+Shift+Space".into(),
            block_sites: false,
            blocked_sites: [
                "facebook.com",
                "youtube.com",
                "tiktok.com",
                "instagram.com",
                "x.com",
                "reddit.com",
            ]
            .map(String::from)
            .to_vec(),
            block_apps: false,
            blocked_apps: Vec::new(),
            ai_claude_login: true,
            focus_fullscreen: false,
            pill_enabled: true,
            pill_all_screens: true,
            pill_compact: false,
        }
    }
}

impl Settings {
    /// Clamps numbers and cleans the site list (lowercase, no scheme/path,
    /// no `www.`, valid host names only, no duplicates).
    pub fn normalized(mut self) -> Self {
        self.focus_minutes = self.focus_minutes.clamp(1, 240);
        let mut quick: Vec<u32> = self.quick_minutes.iter().map(|m| (*m).clamp(1, 240)).collect();
        quick.sort_unstable();
        quick.dedup();
        quick.truncate(6);
        self.quick_minutes = if quick.is_empty() { Settings::default().quick_minutes } else { quick };
        self.break_minutes = self.break_minutes.clamp(1, 60);
        self.daily_goal = self.daily_goal.clamp(1, 20);
        self.nudge_minutes = self.nudge_minutes.clamp(5, 60);
        let mut sites: Vec<String> = Vec::new();
        for s in &self.blocked_sites {
            if let Some(h) = clean_host(s)
                && !sites.contains(&h)
            {
                sites.push(h);
            }
        }
        sites.truncate(200);
        self.blocked_sites = sites;
        self.blocked_apps.dedup_by(|a, b| a.bundle_id == b.bundle_id);
        self
    }
}

/// "https://www.Facebook.com/feed" → "facebook.com". None if not a host name.
pub fn clean_host(input: &str) -> Option<String> {
    let s = input.trim().to_lowercase();
    let s = s.split("://").last().unwrap_or("");
    let s = s.split(['/', '?', '#', ':']).next().unwrap_or("");
    let s = s.strip_prefix("www.").unwrap_or(s);
    valid_host(s).then(|| s.to_string())
}

/// Same rule as the root helper script: labels of letters, digits and
/// inner hyphens, at least two labels.
pub fn valid_host(s: &str) -> bool {
    let labels: Vec<&str> = s.split('.').collect();
    s.len() <= 253
        && labels.len() >= 2
        && labels.iter().all(|l| {
            !l.is_empty()
                && l.len() <= 63
                && l.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
                && !l.starts_with('-')
                && !l.ends_with('-')
        })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cleans_hosts() {
        assert_eq!(clean_host("https://www.Facebook.com/feed").as_deref(), Some("facebook.com"));
        assert_eq!(clean_host("m.youtube.com:443").as_deref(), Some("m.youtube.com"));
        assert_eq!(clean_host("localhost"), None);
        assert_eq!(clean_host("bad host.com"), None);
        assert_eq!(clean_host("a.com; rm -rf /"), None);
        assert_eq!(clean_host("-a.com"), None);
    }

    #[test]
    fn normalizes() {
        let s = Settings {
            focus_minutes: 0,
            blocked_sites: vec!["x.com".into(), "https://x.com".into(), "nope".into()],
            ..Settings::default()
        }
        .normalized();
        assert_eq!(s.focus_minutes, 1);
        let q = Settings { quick_minutes: vec![90, 5, 5, 0, 300, 20, 30, 40, 50], ..Settings::default() }.normalized();
        assert_eq!(q.quick_minutes, [1, 5, 20, 30, 40, 50]);
        let e = Settings { quick_minutes: vec![], ..Settings::default() }.normalized();
        assert_eq!(e.quick_minutes, [10, 15, 25, 45]);
        assert_eq!(s.blocked_sites, ["x.com"]);
    }
}
