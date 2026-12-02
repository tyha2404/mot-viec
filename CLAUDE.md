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
./scripts/release.sh X.Y.Z && git push --follow-tags   # release (see docs/development.md)
```

Mock URL flags (parsed at the top of `src/mock.ts`): `page=now|tasks|thoughts|review|settings`,
`focus=1`, `over=1`, `break=1`, `empty=1`, `bad=1`, `mini=1`, `noplan=1`, `sel=<id>`, `update=1`, `update=manual`,
`linux=1` (renders as on Linux: `isMac` in `src/api.ts`), `full=1` (focus opens the full-window screen).

## Architecture

Tauri 2 app for macOS and Ubuntu: Rust owns all state and logic, React is a thin view. Data lives in
SQLite (`mot-viec.db`) in the app data dir: `~/Library/Application Support/app.mot-viec.desktop/` or
`~/.local/share/app.mot-viec.desktop/`.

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

**Styling.** Tailwind v4 (`@tailwindcss/vite`), utilities in the markup; do not add CSS classes.
`src/styles.css` holds only the `@theme` tokens (the app's own colours, type scale `text-small|base|mid|big|title`
and shadow `shadow-card`; stock Tailwind colours and sizes are switched off), the dark-mode overrides
of those tokens, base element rules and keyframes (`animate-*`), plus the `short:` variant (max-height 780px).
Shared control looks live in `src/ui.tsx` as class strings: `btn("primary")`, `field`, `select`, `textarea`,
`iconBtn`, `switchLabel`/`switchInput`, `check`, `link`, `fold`, `seg`/`segBtn`, `mark` (vermilion, the one thing now), `paper` (the rag-paper page, from `--paper` in styles.css), `<Thinking />`. Combine with
`cn()` (tailwind-merge configured for the custom scale) so the caller's classes win. In inline styles and
SVG attributes use `var(--color-ink)` etc.

**State (`state.rs`).** `AppState` holds `Mutex`es for the `Db`, `Settings` (persisted as JSON in the
`kv` table), the active focus session (`Option<focus::Active>`), and site-block/pill bookkeeping. Small
per-day flags (bad day, current task) also live in `kv`.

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

**In-app update (`update.rs`, `src/update.ts`).** `tauri-plugin-updater` reads `latest.json` from the
latest GitHub release of `tyha2404/mot-viec` (endpoint and minisign `pubkey` in `tauri.conf.json`).
`check_update` keeps the found `Update` in `PendingUpdate`; `install_update` refuses during a focus
session, emits `update-progress`, installs and calls `app.restart()`. `useUpdate` (one instance in `App`,
exposed as `useApp().update`) checks at start and every 6 hours: the updater first (`canInstall`), then the
GitHub `releases/latest` API when the updater fails (repo from `VITE_GITHUB_REPO`, set by `release.yml`).
An installable version toasts once; the toast and the rail button open `UpdateDialog` (or Settings, with
the copyable install command, when `canInstall` is false). Settings has the "Phiên bản" section, modelled
on redmine-logtime's `AboutCard`. The version shown comes from `__APP_VERSION__`
(`vite.config.ts` reads `tauri.conf.json`). Release pipeline: `scripts/release.sh` bumps all three
version files and tags; `.github/workflows/release.yml` runs `package-macos.sh`, signs the tarball with
the `TAURI_SIGNING_PRIVATE_KEY` secret (`scripts/ci/sign-update.sh`) and writes `latest.json`
(`scripts/ci/latest-json.sh`). The archive name `Mot-Viec_<v>_macos-universal.tar.gz` is shared by those
scripts and `scripts/install.sh`; change it everywhere at once.

**Uninstall (`uninstall.rs`, `src/components/UninstallDialog.tsx`).** Settings → Tuỳ chọn khác → Gỡ cài đặt.
`uninstall_app(keepData)` refuses during focus and in a dev build (no `.app` ancestor of the exe / not the
installed `.deb`), removes the site-block helper and the app in one admin prompt when root is needed (always
on Linux: `apt-get remove` via `pkexec`), then quits; without `keepData` a detached `sh` waits for the PID to
exit and deletes every path named after the identifier (data, cache, WebKit, prefs).

**Linux.** Built as a `.deb` on Ubuntu 22.04. Differences live behind `cfg(target_os)`: `blocker.rs`
installs through `pkexec` (exit 126/127 = cancelled) with group `root` instead of `wheel`; `apps.rs`
(hiding apps) is a no-op and Settings hides that option (`isMac`); `prefer_x11()` in `lib.rs` sets
`GDK_BACKEND=x11` on Wayland so the pill can stay on top and be positioned. Global shortcuts do not work
under Wayland. `tauri.linux.conf.json` sets `productName` to `mot-viec` because a Debian package
name must be ASCII (the menu entry keeps "Một Việc" via `linux/mot-viec.desktop`); the asset name
`mot-viec_<v>_amd64.deb` is shared by `release.yml`, `latest-json.sh` and `install.sh`. Check Linux builds in an `ubuntu:22.04` container with the packages from docs/development.md.
