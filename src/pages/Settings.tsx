import { useEffect, useRef, useState } from "react";
import {
  api,
  errText,
  type BlockedApp,
  type BlockerStatus,
  type Settings,
} from "../api";
import { useApp } from "../App";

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
  const saveTimer = useRef<number | undefined>(undefined);
  const savedTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    api.getSettings().then((x) => {
      setS(x);
      setSites(x.blocked_sites.join("\n"));
      setQuick(x.quick_minutes.join(", "));
    });
    api.blockerStatus().then(setBlocker);
    api.runningApps().then(setApps);
    api.claudeVersion().then(setClaude);
  }, []);

  if (!s) return null;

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
                Cần cài bộ chặn một lần, macOS sẽ hỏi mật khẩu.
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
        <label className="switch">
          <input type="checkbox" checked={s.block_apps} onChange={(e) => set({ block_apps: e.target.checked })} />
          Ẩn các app gây xao nhãng khi chúng được mở
        </label>
        {s.block_apps && (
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
                onFocus={() => api.runningApps().then(setApps)}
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
