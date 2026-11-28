//! AI task breakdown through the Claude Code CLI (`claude -p`), which uses
//! the user's existing sign-in, so the app needs no API key of its own.
//! The CLI runs with no tools and no MCP servers: it only writes text.

use std::process::Stdio;
use std::sync::OnceLock;
use std::time::Duration;

use serde_json::{Value, json};
use tokio::io::AsyncWriteExt;
use tokio::process::Command;

use crate::db::NewStep;

/// GUI apps started from Finder do not get the login shell's PATH, so ask
/// the shell for it once.
pub fn login_path() -> &'static str {
    static PATH: OnceLock<String> = OnceLock::new();
    PATH.get_or_init(|| {
        let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/sh".into());
        std::process::Command::new(shell)
            .args(["-ilc", "printf '__PATH__%s' \"$PATH\""])
            .output()
            .ok()
            .and_then(|o| {
                let out = String::from_utf8_lossy(&o.stdout).into_owned();
                out.rsplit_once("__PATH__").map(|(_, p)| p.trim().to_string())
            })
            .filter(|p| !p.is_empty())
            .unwrap_or_else(|| std::env::var("PATH").unwrap_or_default())
    })
}

fn schema() -> Value {
    json!({
        "type": "object",
        "properties": {
            "steps": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "title": {"type": "string"},
                        "minutes": {"type": "integer"}
                    },
                    "required": ["title", "minutes"]
                }
            }
        },
        "required": ["steps"]
    })
}

/// `existing`: steps to keep (already there or already done). `rejected`: a
/// previous split the user found unhelpful, to be replaced by a different one.
pub fn prompt(title: &str, note: &str, existing: &[String], rejected: &[String]) -> String {
    let mut p = String::from(
        "Bạn giúp một người bị ADHD bắt đầu và làm xong một việc. \
         Chia việc dưới đây thành 3 đến 8 bước cụ thể, theo đúng thứ tự làm.\n\n\
         Quy tắc:\n\
         - Bước đầu tiên phải cực dễ, xong trong 2 đến 5 phút (ví dụ: mở đúng file, \
         đặt sách lên bàn), để việc bắt đầu không còn đáng sợ.\n\
         - Mỗi bước mở đầu bằng một động từ và là một hành động nhìn thấy được. \
         Viết \"Viết 3 ý chính cho phần mở đầu\", không viết \"Làm phần mở đầu\".\n\
         - Mỗi bước từ 5 đến 25 phút; `minutes` là ước lượng thực tế.\n\
         - Tên bước ngắn, dưới 14 từ, cùng ngôn ngữ với tên việc.\n\n",
    );
    p.push_str(&format!("Việc: {}\n", title.trim()));
    if !note.trim().is_empty() {
        p.push_str(&format!("Ghi chú của người dùng: {}\n", note.trim()));
    }
    if !existing.is_empty() {
        p.push_str("Các bước đã có (đừng lặp lại, chỉ thêm phần còn thiếu):\n");
        for s in existing {
            p.push_str(&format!("- {s}\n"));
        }
    }
    if !rejected.is_empty() {
        p.push_str(
            "Cách chia trước đây chưa hợp lý với người dùng. Hãy chia lại theo cách khác \
             (gộp hoặc tách khác đi, sát với việc thật hơn), đừng chép lại các bước này:\n",
        );
        for s in rejected {
            p.push_str(&format!("- {s}\n"));
        }
    }
    p
}

/// Reads the `claude -p --output-format json` result object.
pub fn parse_output(stdout: &str) -> Result<Vec<NewStep>, String> {
    let v: Value = serde_json::from_str(stdout.trim())
        .map_err(|_| "Claude trả về kết quả không đọc được.".to_string())?;
    if v["is_error"].as_bool().unwrap_or(false) {
        let msg = v["result"].as_str().unwrap_or("không rõ lỗi");
        return Err(format!("Claude báo lỗi: {msg}"));
    }
    let steps = v["structured_output"]["steps"]
        .as_array()
        .ok_or("Claude không trả về danh sách bước.")?;
    let out: Vec<NewStep> = steps
        .iter()
        .filter_map(|s| {
            let title = s["title"].as_str()?.trim().to_string();
            (!title.is_empty()).then(|| NewStep {
                title,
                minutes: s["minutes"].as_i64().map(|m| m.clamp(1, 120)),
            })
        })
        .collect();
    if out.is_empty() {
        return Err("Claude không chia được việc này. Thử thêm ghi chú cho rõ hơn.".into());
    }
    Ok(out)
}

pub async fn breakdown(
    title: &str,
    note: &str,
    existing: &[String],
    rejected: &[String],
    claude_login: bool,
) -> Result<Vec<NewStep>, String> {
    let workdir = std::env::temp_dir().join("mot-viec-ai");
    std::fs::create_dir_all(&workdir).map_err(|e| e.to_string())?;

    let mut cmd = Command::new("claude");
    cmd.args([
        "-p",
        "--output-format",
        "json",
        "--no-session-persistence",
        "--tools",
        "",
        "--strict-mcp-config",
        "--model",
        "sonnet",
        "--json-schema",
        &schema().to_string(),
    ])
    .current_dir(&workdir)
    .env("PATH", login_path())
    .stdin(Stdio::piped())
    .stdout(Stdio::piped())
    .stderr(Stdio::piped())
    .kill_on_drop(true);
    if claude_login {
        // The temp workdir has no project settings, so nothing is loaded;
        // dropping API credentials makes the CLI use the claude.ai login.
        cmd.args(["--setting-sources", "project"]);
        cmd.env_remove("ANTHROPIC_API_KEY");
        cmd.env_remove("ANTHROPIC_AUTH_TOKEN");
    }
    for (key, _) in std::env::vars() {
        if key == "CLAUDECODE" || key.starts_with("CLAUDE_CODE_") {
            cmd.env_remove(key);
        }
    }

    let mut child = cmd.spawn().map_err(|e| {
        if e.kind() == std::io::ErrorKind::NotFound {
            "Chưa cài Claude Code. Cài bằng: curl -fsSL https://claude.ai/install.sh | bash, \
             rồi chạy `claude` một lần để đăng nhập."
                .to_string()
        } else {
            format!("Không chạy được claude: {e}")
        }
    })?;
    if let Some(mut stdin) = child.stdin.take() {
        stdin
            .write_all(prompt(title, note, existing, rejected).as_bytes())
            .await
            .map_err(|e| e.to_string())?;
    }
    let out = tokio::time::timeout(Duration::from_secs(120), child.wait_with_output())
        .await
        .map_err(|_| "Claude trả lời quá 2 phút. Thử lại sau nhé.".to_string())?
        .map_err(|e| e.to_string())?;
    let stdout = String::from_utf8_lossy(&out.stdout);
    match parse_output(&stdout) {
        Ok(steps) => Ok(steps),
        Err(e) if !out.status.success() && stdout.trim().is_empty() => {
            let stderr = String::from_utf8_lossy(&out.stderr);
            let line = stderr.lines().last().unwrap_or("").trim();
            Err(if line.is_empty() { e } else { format!("claude lỗi: {line}") })
        }
        Err(e) => Err(e),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_structured_output() {
        let out = r#"{"type":"result","is_error":false,"result":"",
            "structured_output":{"steps":[{"title":" Mở file ","minutes":3},
            {"title":"","minutes":5},{"title":"Viết","minutes":500}]}}"#;
        let steps = parse_output(out).unwrap();
        assert_eq!(steps.len(), 2);
        assert_eq!(steps[0].title, "Mở file");
        assert_eq!(steps[1].minutes, Some(120));
    }

    #[test]
    fn reports_agent_error() {
        let out = r#"{"is_error":true,"result":"Invalid API key"}"#;
        assert!(parse_output(out).unwrap_err().contains("Invalid API key"));
    }

    #[test]
    fn prompt_lists_existing_steps() {
        let p = prompt("Ôn thi", "chương 3", &["Mở sách".into()], &[]);
        assert!(p.contains("Việc: Ôn thi"));
        assert!(p.contains("chương 3"));
        assert!(p.contains("- Mở sách"));
    }

    /// Real `claude -p` round trip; uses the signed-in account's quota.
    #[tokio::test]
    #[ignore]
    async fn real_breakdown() {
        let steps = breakdown("Dọn bàn làm việc", "", &[], &[], true).await.unwrap();
        assert!(steps.len() >= 3, "{steps:?}");
        eprintln!("{steps:#?}");
    }
}
