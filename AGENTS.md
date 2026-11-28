# Một Việc: notes for agents

- Communicate with the user in Vietnamese; UI copy is Vietnamese.
- Adding a command touches: `src-tauri/src/commands.rs`, `generate_handler!` in `lib.rs`,
  `src/api.ts` (camelCase args, snake_case fields) and `mockInvoke` in `src/mock.ts`.
- The focus timer lives in Rust (`focus.rs`, ticked once a second from `lib.rs`), not in React.
- `resources/mot-viec-hosts` runs as root via sudoers: keep its input validation strict
  and keep `settings::valid_host` in sync with it.
- The AI call (`ai.rs`) must keep `--tools ""` and `--strict-mcp-config`.
- `cargo build` alone produces a binary that loads the dev server; use `npm run tauri build` for a real app.
- To restart the bundled app, kill it by PID (`pgrep -f MacOS/mot-viec`): `pkill -f "Một Việc.app"` does not match because macOS stores the path in decomposed Unicode.
