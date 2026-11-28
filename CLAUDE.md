# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## Commands

```sh
npm run tauri dev                       # run the app (Vite on :1420 + Rust)
npm run mock                            # UI only, in a browser: http://localhost:1430/?page=now&focus=1
npm run build                           # tsc --noEmit + vite build (this is the frontend type check; there is no linter)
npm run tauri build -- --bundles app    # src-tauri/target/release/bundle/macos/Một Việc.app
cd src-tauri && cargo test              # Rust tests (the only test suite)
cd src-tauri && cargo test roll_day     # a single test, by name substring
cargo test real_breakdown -- --ignored  # calls the real Claude CLI (spends quota)
```

Mock URL flags (parsed at the top of `src/mock.ts`): `page=now|tasks|thoughts|review|settings`,
`focus=1`, `over=1`, `break=1`, `empty=1`, `bad=1`, `mini=1`, `noplan=1`, `sel=<id>`.

## Architecture

Tauri 2 macOS app: Rust owns all state and logic, React is a thin view. Data lives in SQLite at
`~/Library/Application Support/app.mot-viec.desktop/mot-viec.db`.

**Frontend ↔ backend.** All calls go through `src/bridge.ts`: `call()` uses Tauri `invoke` when
`__TAURI_INTERNALS__` exists, otherwise `mockInvoke` from `src/mock.ts`, an in-memory
reimplementation of the backend. Backend behaviour changes (e.g. repeating-task logic) need mirroring
in `mock.ts` or the mock UI drifts. `src/api.ts` holds the typed wrappers and the TS types that mirror
the Rust serde structs.

**Events, not polling.** Rust pushes state to all windows: `focus-status` (every tick), `data-changed`
(emitted by `commands::changed` after any mutation; the frontend bumps a `version` counter in the
`App` context and pages refetch), `step-done`, `focus-due`, `notice`, `pill-open`, `capture-open`.
After a mutating command, call `changed(&app)` so other windows (pill, main) refresh.

**Windows.** One React bundle, routed by URL hash in `src/main.tsx`: `main` → `App`, `#capture` →
`Capture` (quick-thought popup on the global shortcut), `#pill` → `Pill`. Pill windows (`pill-*`) are
created dynamically per monitor in `windows.rs` when focus starts; the main window hides during focus
and returns for breaks. Closing `main` only hides it; the tray menu keeps the app alive.

**State (`state.rs`).** `AppState` holds `Mutex`es for the `Db`, `Settings` (persisted as JSON in the
`kv` table), the active focus session (`Option<focus::Active>`), and site-block/pill bookkeeping. Small
per-day flags (bad day, current task, pill positions) also live in `kv`.

**Background loop (`lib.rs`).** A 1 s interval calls `focus::tick` (tray title, nudges when time is up,
auto-ending breaks, hiding blocked apps every 2 s, saving session progress every 15 s) and `commands::roll_day`
every 60 s. Focus sessions never auto-stop; breaks do. On startup, dangling sessions are closed and any
leftover `/etc/hosts` block is cleared.

**Database (`db.rs`).** Schema is `CREATE TABLE IF NOT EXISTS` plus additive migrations: new `tasks`
columns go in `ADDED_TASK_COLUMNS` (checked via `pragma_table_info`), with no version table. Tasks are a
tree (steps are rows with `parent_id`). Repeating tasks are *templates* (`repeat` = weekday bitmask,
Monday = bit 0); `roll_day` spawns a dated copy (`origin_id`, `plan_date`) each due day and deletes
unfinished copies from earlier days. `sync_today` rebuilds today's copy when the template is edited and
the copy is still untouched. DB tests use `Db::memory()`.

**Blocking.** Sites: `blocker.rs` shells out to the root helper `resources/mot-viec-hosts` (installed to
`/usr/local/libexec` with a sudoers rule) which rewrites a marked block in `/etc/hosts`. Apps: `apps.rs`
hides listed apps via `NSWorkspace` (objc2).

**AI breakdown (`ai.rs`).** Runs `claude -p` with a JSON schema for `{steps:[{title,minutes}]}`. GUI apps
launched from Finder lack the shell PATH, so `login_path()` asks the login shell for it once.
