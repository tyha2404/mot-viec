//! Site and app blocking during focus sessions.
//!
//! Sites: a root-owned helper (`resources/mot-viec-hosts`) rewrites a marked
//! block in /etc/hosts. Installing it once asks for the admin password (the
//! macOS dialog, or polkit's `pkexec` on Linux) and adds a sudoers rule that
//! lets only this user run only that helper, so sessions start and stop
//! without a password prompt.
//!
//! Apps: blocked apps are hidden while a focus session runs (see `apps`).

use std::process::Command;

pub const HELPER: &str = "/usr/local/libexec/mot-viec-hosts";
pub const SUDOERS: &str = "/etc/sudoers.d/mot-viec";
const SCRIPT: &str = include_str!("../resources/mot-viec-hosts");
/// Group that owns the installed files: macOS has no `root` group.
#[cfg(target_os = "macos")]
const ROOT_GROUP: &str = "wheel";
#[cfg(not(target_os = "macos"))]
const ROOT_GROUP: &str = "root";

fn sudo() -> Command {
    let mut c = Command::new("/usr/bin/sudo");
    c.arg("-n");
    c
}

/// True when the helper is installed and this user may run it without a
/// password.
pub fn helper_ready() -> bool {
    std::path::Path::new(HELPER).exists()
        && sudo()
            .args(["-l", HELPER])
            .output()
            .map(|o| o.status.success())
            .unwrap_or(false)
}

pub fn block_sites(sites: &[String]) -> Result<(), String> {
    run_helper("on", sites)
}

pub fn unblock_sites() -> Result<(), String> {
    run_helper("off", &[])
}

fn run_helper(mode: &str, sites: &[String]) -> Result<(), String> {
    let out = sudo()
        .arg(HELPER)
        .arg(mode)
        .args(sites)
        .output()
        .map_err(|e| e.to_string())?;
    if out.status.success() {
        Ok(())
    } else {
        Err(format!(
            "Không chặn/bỏ chặn được trang web: {}",
            String::from_utf8_lossy(&out.stderr).trim()
        ))
    }
}

fn current_user() -> Result<String, String> {
    let out = Command::new("/usr/bin/id")
        .arg("-un")
        .output()
        .map_err(|e| e.to_string())?;
    let user = String::from_utf8_lossy(&out.stdout).trim().to_string();
    let ok = !user.is_empty()
        && user
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'));
    if ok { Ok(user) } else { Err("Tên người dùng không hợp lệ.".into()) }
}

/// Runs a shell command as root through the macOS admin password dialog.
/// `fail` starts the error message ("Không cài được").
#[cfg(target_os = "macos")]
pub(crate) fn run_as_admin(shell: &str, prompt: &str, fail: &str) -> Result<(), String> {
    let esc = |s: &str| s.replace('\\', "\\\\").replace('"', "\\\"");
    let script = format!(
        "do shell script \"{}\" with prompt \"{}\" with administrator privileges",
        esc(shell),
        esc(prompt)
    );
    let out = Command::new("/usr/bin/osascript")
        .args(["-e", &script])
        .output()
        .map_err(|e| e.to_string())?;
    if out.status.success() {
        return Ok(());
    }
    let err = String::from_utf8_lossy(&out.stderr);
    if err.contains("-128") {
        Err("Đã huỷ, chưa thay đổi gì.".into())
    } else {
        Err(format!("{fail}: {}", err.trim()))
    }
}

/// Runs a shell command as root through polkit's password dialog.
#[cfg(not(target_os = "macos"))]
pub(crate) fn run_as_admin(shell: &str, _prompt: &str, fail: &str) -> Result<(), String> {
    let out = match Command::new("pkexec").args(["/bin/sh", "-c", shell]).output() {
        Ok(o) => o,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            return Err("Cần pkexec để cài: sudo apt install pkexec".into());
        }
        Err(e) => return Err(e.to_string()),
    };
    match out.status.code() {
        Some(0) => Ok(()),
        // 126: the dialog was dismissed; 127: not authorised.
        Some(126) | Some(127) => Err("Đã huỷ, chưa thay đổi gì.".into()),
        _ => Err(format!("{fail}: {}", String::from_utf8_lossy(&out.stderr).trim())),
    }
}

pub(crate) fn single_quoted(p: &std::path::Path) -> Result<String, String> {
    let s = p.to_string_lossy();
    if s.contains('\'') {
        return Err("Đường dẫn tạm có ký tự lạ.".into());
    }
    Ok(format!("'{s}'"))
}

pub fn install() -> Result<(), String> {
    let user = current_user()?;
    let dir = std::env::temp_dir().join(format!("mot-viec-install-{}", std::process::id()));
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let helper = dir.join("helper");
    let rule = dir.join("sudoers");
    std::fs::write(&helper, SCRIPT).map_err(|e| e.to_string())?;
    std::fs::write(&rule, format!("{user} ALL=(root) NOPASSWD: {HELPER}\n"))
        .map_err(|e| e.to_string())?;
    let (h, r) = (single_quoted(&helper)?, single_quoted(&rule)?);
    let shell = format!(
        "set -e; /usr/sbin/visudo -cf {r} >/dev/null; \
         /usr/bin/install -d -o root -g {ROOT_GROUP} -m 755 /usr/local/libexec; \
         /usr/bin/install -o root -g {ROOT_GROUP} -m 755 {h} {HELPER}; \
         /usr/bin/install -o root -g {ROOT_GROUP} -m 440 {r} {SUDOERS}"
    );
    let result = run_as_admin(
        &shell,
        "Một Việc cần quyền quản trị một lần để chặn trang web khi bạn tập trung.",
        "Không cài được",
    );
    let _ = std::fs::remove_dir_all(&dir);
    result
}

/// Shell lines that lift the site block and delete the helper and its
/// sudoers rule; run as root.
pub(crate) fn remove_shell() -> String {
    format!("[ -x {HELPER} ] && {HELPER} off || true; /bin/rm -f {SUDOERS} {HELPER}")
}

/// True when the helper or its sudoers rule is on disk.
pub(crate) fn installed() -> bool {
    std::path::Path::new(HELPER).exists() || std::path::Path::new(SUDOERS).exists()
}

pub fn uninstall() -> Result<(), String> {
    let _ = unblock_sites();
    run_as_admin(
        &format!("/bin/rm -f {SUDOERS} {HELPER}"),
        "Một Việc gỡ bộ chặn trang web.",
        "Không gỡ được",
    )
}
