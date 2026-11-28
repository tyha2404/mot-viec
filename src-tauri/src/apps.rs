//! Running apps on macOS: list them for the block-list picker and hide the
//! blocked ones during a focus session. Hiding needs no extra permission.

use crate::settings::BlockedApp;

#[cfg(target_os = "macos")]
const OWN_BUNDLE_ID: &str = "app.mot-viec.desktop";

#[cfg(target_os = "macos")]
mod imp {
    use super::*;
    use objc2_app_kit::{NSApplicationActivationPolicy, NSRunningApplication, NSWorkspace};
    use objc2_foundation::NSArray;
    use objc2::rc::Retained;

    fn running() -> Retained<NSArray<NSRunningApplication>> {
        NSWorkspace::sharedWorkspace().runningApplications()
    }

    fn info(app: &NSRunningApplication) -> Option<BlockedApp> {
        let bundle_id = app.bundleIdentifier()?.to_string();
        let name = app
            .localizedName()
            .map(|n| n.to_string())
            .unwrap_or_else(|| bundle_id.clone());
        Some(BlockedApp { name, bundle_id })
    }

    pub fn running_apps() -> Vec<BlockedApp> {
        let mut out: Vec<BlockedApp> = running()
            .iter()
            .filter(|a| a.activationPolicy() == NSApplicationActivationPolicy::Regular)
            .filter_map(|a| info(&a))
            .filter(|a| a.bundle_id != OWN_BUNDLE_ID)
            .collect();
        out.sort_by_key(|a| a.name.to_lowercase());
        out.dedup_by(|a, b| a.bundle_id == b.bundle_id);
        out
    }

    pub fn hide_blocked(blocked: &[BlockedApp]) -> Vec<String> {
        let mut hidden = Vec::new();
        for app in running().iter() {
            let Some(i) = info(&app) else { continue };
            if blocked.iter().any(|b| b.bundle_id == i.bundle_id) && !app.isHidden() {
                app.hide();
                hidden.push(i.name);
            }
        }
        hidden
    }
}

#[cfg(not(target_os = "macos"))]
mod imp {
    use super::*;

    pub fn running_apps() -> Vec<BlockedApp> {
        Vec::new()
    }

    pub fn hide_blocked(_: &[BlockedApp]) -> Vec<String> {
        Vec::new()
    }
}

pub use imp::{hide_blocked, running_apps};

#[cfg(all(test, target_os = "macos"))]
mod tests {
    #[test]
    fn lists_running_apps() {
        let apps = super::running_apps();
        assert!(!apps.is_empty());
        assert!(apps.iter().all(|a| !a.bundle_id.is_empty()));
    }
}
