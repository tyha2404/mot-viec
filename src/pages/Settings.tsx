import { useEffect, useRef, useState } from "react";
import {
  api,
  errText,
  isMac,
  type BlockedApp,
  type BlockerStatus,
  type Settings,
} from "../api";
import { useApp } from "../App";
import { LoadError } from "../components/LoadError";
import { APP_VERSION, INSTALL_COMMAND } from "../update";

function Num({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
}) {
  return (
    <label>
      {label}
      <input
        className="field"
        type="number"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}

function clockOf(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** This build's version, whether a newer one is out, and how to get it. */
function UpdateSection() {
  const { update: u, focus } = useApp();
  const [copied, setCopied] = useState(false);
  const focusing = focus.kind === "focus";
  const installing = u.installing;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(INSTALL_COMMAND);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // The clipboard can be blocked; the command stays selectable.
    }
  };

  return (
    <section className="set-section" id="update">
      <div className="set-head">
        <h2>Phiên bản {APP_VERSION}</h2>
        <p>App tự kiểm tra bản mới lúc mở và mỗi 6 giờ.</p>
      </div>
      <div className="set-body">
        <div className="status-line">
          {u.checking ? (
            <>
              <i />
              Đang kiểm tra bản mới
            </>
          ) : u.available ? (
            <>
              <i className="new" />
              Có bản {u.latest}.
            </>
          ) : u.latest ? (
            <>
              <i className="ok" />
              Đang là bản mới nhất.
            </>
          ) : null}
          {u.checkedAt && !u.checking && <span className="small muted">Kiểm tra lúc {clockOf(u.checkedAt)}</span>}
          <button className="btn" onClick={() => u.check()} disabled={u.checking || installing !== null}>
            Kiểm tra cập nhật
          </button>
        </div>

        {u.available && u.notes && (
          <ul className="update-notes">
            {u.notes
              .split("\n")
              .filter((l) => l.trim())
              .map((l, i) => (
                <li key={i}>{l.replace(/^[-*]\s*/, "")}</li>
              ))}
          </ul>
        )}
        {u.available && u.canInstall && (
          <div className="stack">
            <button className="btn primary" onClick={u.install} disabled={installing !== null || focusing}>
              {installing === null ? `Cập nhật lên ${u.latest}` : `Đang tải ${Math.round(installing * 100)}%`}
            </button>
            {installing !== null && <progress className="update-bar" value={installing} max={1} />}
            <p className="small muted">
              {focusing
                ? "Đang tập trung. Xong phiên rồi hãy cập nhật."
                : "App tự mở lại. Việc, điểm và cài đặt vẫn giữ nguyên."}
            </p>
          </div>
        )}
        {u.installError && <p className="error">{u.installError}</p>}

        <p className="small muted">
          {u.available
            ? "Hoặc thoát app, chạy lệnh dưới trong Terminal rồi mở lại. Dữ liệu vẫn giữ nguyên."
            : "Lệnh này cài app trên máy mới, và cập nhật lên bản mới nhất khi chạy lại."}
        </p>
        <div className="install-cmd">
          <code>{INSTALL_COMMAND}</code>
          <button className="btn" onClick={copy}>
            {copied ? "Đã chép" : "Chép lệnh"}
          </button>
        </div>
        {u.error && <p className="small muted">{u.error}</p>}
      </div>
    </section>
  );
}

export function SettingsPage() {
  const { settings, setSettings, toast, focus } = useApp();
  const [s, setS] = useState<Settings | null>(settings);
  const [sites, setSites] = useState("");
  const [quick, setQuick] = useState("");
  const [blocker, setBlocker] = useState<BlockerStatus | null>(null);
  const [apps, setApps] = useState<BlockedApp[]>([]);
  const [claude, setClaude] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  const saveTimer = useRef<number | undefined>(undefined);
  const savedTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    api.getSettings().then(
      (x) => {
        setS(x);
        setSites(x.blocked_sites.join("\n"));
        setQuick(x.quick_minutes.join(", "));
        setLoadError(null);
      },
      (e) => setLoadError(errText(e)),
    );
    // Side information: if it cannot be read, the section just shows less.
    api.blockerStatus().then(setBlocker, () => setBlocker(null));
    api.runningApps().then(setApps, () => setApps([]));
    api.claudeVersion().then(setClaude, () => setClaude(null));
  }, [tries]);

  if (!s) return loadError ? <LoadError text={loadError} retry={() => setTries((n) => n + 1)} /> : null;

  const parseList = (text: string, nums: boolean) =>
    nums ? text.split(/[^0-9]+/).filter(Boolean).map(Number) : text.split(/[\s,]+/).filter(Boolean);

  // Changes save on their own, shortly after you stop typing.
  const persist = async (next: Settings, reformat = false) => {
    try {
      const saved = await api.saveSettings({
        ...next,
        blocked_sites: parseList(sites, false) as string[],
        quick_minutes: parseList(quick, true) as number[],
      });
      setSettings(saved);
      if (reformat) {
        setSites(saved.blocked_sites.join("\n"));
        setQuick(saved.quick_minutes.join(", "));
      }
      setSaved(true);
      clearTimeout(savedTimer.current);
      savedTimer.current = window.setTimeout(() => setSaved(false), 1800);
    } catch (e) {
      toast(errText(e));
    }
  };
  const set = (patch: Partial<Settings>) => {
    const next = { ...s, ...patch };
    setS(next);
    clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => persist(next), 500);
  };
  const commitText = () => persist(s, true);

  const install = async (remove = false) => {
    setBusy(true);
    try {
      await (remove ? api.blockerUninstall() : api.blockerInstall());
      setBlocker(await api.blockerStatus());
      toast(remove ? "Đã gỡ bộ chặn trang web." : "Đã cài bộ chặn trang web.");
    } catch (e) {
      toast(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const unpicked = apps.filter(
    (a) => !s.blocked_apps.some((b) => b.bundle_id === a.bundle_id),
  );

  const blockSection = (
    <section className="set-section">
      <div className="set-head">
        <h2>Chặn xao nhãng</h2>
        <p>Chỉ trong lúc tập trung. Hết phiên là mọi thứ mở lại như cũ.</p>
      </div>
      <div className="set-body">
        <label className="switch">
          <input type="checkbox" checked={s.block_sites} onChange={(e) => set({ block_sites: e.target.checked })} />
          Chặn các trang web này trên mọi trình duyệt
        </label>
        {s.block_sites && (
          <>
            {blocker && !blocker.helper_ready && (
              <div className="status-line">
                <i />
                Cần cài bộ chặn một lần, máy sẽ hỏi mật khẩu quản trị.
                <button className="btn" disabled={busy} onClick={() => install()}>
                  Cài bộ chặn
                </button>
              </div>
            )}
            <textarea
              className="field"
              rows={4}
              value={sites}
              onChange={(e) => setSites(e.target.value)}
              onBlur={commitText}
              placeholder="Mỗi dòng một trang, ví dụ facebook.com"
              aria-label="Danh sách trang web bị chặn"
            />
          </>
        )}
        {isMac && (
          <label className="switch">
            <input type="checkbox" checked={s.block_apps} onChange={(e) => set({ block_apps: e.target.checked })} />
            Ẩn các app gây xao nhãng khi chúng được mở
          </label>
        )}
        {isMac && s.block_apps && (
          <>
            {s.blocked_apps.length > 0 && (
              <div className="app-tags">
                {s.blocked_apps.map((a) => (
                  <span className="app-tag" key={a.bundle_id}>
                    {a.name}
                    <button
                      className="icon-btn"
                      aria-label={`Bỏ ${a.name}`}
                      onClick={() => set({ blocked_apps: s.blocked_apps.filter((b) => b.bundle_id !== a.bundle_id) })}
                    >
                      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
                        <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />
                      </svg>
                    </button>
                  </span>
                ))}
              </div>
            )}
            <div className="stack">
              <select
                className="field"
                value=""
                onFocus={() => api.runningApps().then(setApps, () => {})}
                onChange={(e) => {
                  const a = apps.find((x) => x.bundle_id === e.target.value);
                  if (a) set({ blocked_apps: [...s.blocked_apps, a] });
                }}
                aria-label="Thêm app đang mở"
              >
                <option value="">Thêm một app đang mở…</option>
                {unpicked.map((a) => (
                  <option key={a.bundle_id} value={a.bundle_id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
          </>
        )}
      </div>
    </section>
  );

  return (
    <div className="settings">
      <div className="page-head">
        <h1>Cài đặt</h1>
        <p className={saved ? "saved-note on" : "saved-note"}>{saved ? "Đã lưu" : "Thay đổi được lưu ngay"}</p>
      </div>

      <section className="set-section">
        <div className="set-head">
          <h2>Phiên tập trung</h2>
          <p>Hết giờ thì nhắc nhẹ chứ không dừng phiên.</p>
        </div>
        <div className="set-body">
          <div className="num-grid">
            <Num label="Phút mỗi phiên" value={s.focus_minutes} min={1} max={240} onChange={(n) => set({ focus_minutes: n })} />
            <Num label="Phút nghỉ" value={s.break_minutes} min={1} max={60} onChange={(n) => set({ break_minutes: n })} />
          </div>
          <label className="field-label">
            Các mốc phút để chọn nhanh
            <input
              className="field"
              value={quick}
              placeholder="10, 15, 25, 45"
              onChange={(e) => setQuick(e.target.value)}
              onBlur={commitText}
            />
          </label>
        </div>
      </section>

      {blockSection}

      <UpdateSection />

      <details className="fold set-more">
        <summary>Tuỳ chọn khác</summary>

        <section className="set-section">
          <div className="set-head">
            <h2>Nhịp trong ngày</h2>
          </div>
          <div className="set-body">
            <div className="num-grid">
              <Num label="Số phiên mỗi ngày" value={s.daily_goal} min={1} max={20} onChange={(n) => set({ daily_goal: n })} />
              <Num
                label="Nhắc lại sau (phút)"
                value={s.nudge_minutes}
                min={5}
                max={60}
                onChange={(n) => set({ nudge_minutes: n })}
              />
            </div>
          </div>
        </section>

        <section className="set-section">
          <div className="set-head">
            <h2>Khung nổi</h2>
            <p>Khung nhỏ luôn nằm trên cùng, hiện giờ còn lại và bước đang làm.</p>
          </div>
          <div className="set-body">
            <div className="switches">
              <label className="switch">
                <input
                  type="checkbox"
                  checked={s.pill_enabled}
                  disabled={s.focus_fullscreen}
                  onChange={(e) => set({ pill_enabled: e.target.checked })}
                />
                Hiện khung nổi khi tập trung
              </label>
              <label className="switch sub">
                <input
                  type="checkbox"
                  checked={s.pill_all_screens}
                  disabled={!s.pill_enabled || s.focus_fullscreen}
                  onChange={(e) => set({ pill_all_screens: e.target.checked })}
                />
                Trên mọi màn hình
              </label>
              <label className="switch">
                <input
                  type="checkbox"
                  checked={s.focus_fullscreen}
                  onChange={(e) => set({ focus_fullscreen: e.target.checked })}
                />
                Dùng màn tập trung toàn cửa sổ thay cho khung nổi
              </label>
            </div>
          </div>
        </section>

        <section className="set-section">
          <div className="set-head">
            <h2>Phím ghi nhanh ý nghĩ</h2>
            <p>
              Dùng được ở mọi app. Ví dụ <kbd>Alt+Shift+Space</kbd>.
            </p>
          </div>
          <div className="set-body">
            <input className="field" value={s.capture_shortcut} onChange={(e) => set({ capture_shortcut: e.target.value })} />
            {!isMac && (
              <p className="small muted">
                Trên Ubuntu, phím này chỉ chạy ở phiên đăng nhập Xorg. Ở phiên Wayland, ghi nhanh từ biểu tượng
                Một Việc trên thanh trên cùng.
              </p>
            )}
          </div>
        </section>

        <section className="set-section">
          <div className="set-head">
            <h2>AI chia nhỏ việc</h2>
            <p>Dùng Claude Code trên máy. Chỉ tên việc được gửi đi.</p>
          </div>
          <div className="set-body">
            <div className="status-line">
              <i className={claude ? "ok" : ""} />
              {claude === undefined
                ? "Đang kiểm tra Claude Code"
                : claude
                  ? `Đã có Claude Code ${claude.replace(" (Claude Code)", "")}`
                  : "Chưa thấy Claude Code. Cài bằng: curl -fsSL https://claude.ai/install.sh | bash"}
            </div>
            <label className="switch">
              <input type="checkbox" checked={s.ai_claude_login} onChange={(e) => set({ ai_claude_login: e.target.checked })} />
              Dùng tài khoản claude.ai đã đăng nhập
            </label>
          </div>
        </section>

        {blocker?.helper_ready && (
          <section className="set-section">
            <div className="set-head">
              <h2>Bộ chặn trang web</h2>
              <p>Đã cài. Gỡ nếu không cần chặn trang web nữa.</p>
            </div>
            <div className="set-body">
              <div className="stack">
                <button className="btn ghost" disabled={busy || focus.kind === "focus"} onClick={() => install(true)}>
                  Gỡ bộ chặn
                </button>
              </div>
            </div>
          </section>
        )}
      </details>
    </div>
  );
}
