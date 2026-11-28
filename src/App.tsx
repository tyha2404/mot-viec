import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { api, errText, type Day, type FocusStatus, type Settings } from "./api";
import { on } from "./bridge";
import { DiscMark, clock } from "./components/Disc";
import { Immersive } from "./components/Immersive";
import { NowPage } from "./pages/Now";
import { TasksPage } from "./pages/Tasks";
import { ThoughtsPage } from "./pages/Thoughts";
import { ReviewPage } from "./pages/Review";
import { SettingsPage } from "./pages/Settings";
import { useUpdate, type Update } from "./update";
import { UpdateDialog } from "./components/UpdateDialog";

export type Page = "now" | "tasks" | "thoughts" | "review" | "settings";

const icon = {
  now: (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6">
      <circle cx="10" cy="10" r="7.2" />
      <path d="M10 10V2.8A7.2 7.2 0 0 1 16.9 12.1Z" fill="currentColor" stroke="none" />
    </svg>
  ),
  tasks: (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3.5 5.5l1.5 1.5 2.5-3" />
      <path d="M10 5.5h6.5M10 10h6.5M10 14.5h6.5" />
      <circle cx="5.2" cy="10" r="1" fill="currentColor" stroke="none" />
      <circle cx="5.2" cy="14.5" r="1" fill="currentColor" stroke="none" />
    </svg>
  ),
  thoughts: (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M7.5 15.5h5M8.3 18h3.4" />
      <path d="M10 2.5a5 5 0 0 0-3 9c.6.5 1 1.2 1 2h4c0-.8.4-1.5 1-2a5 5 0 0 0-3-9Z" />
    </svg>
  ),
  review: (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
      <path d="M4 16.5V11M8 16.5V6M12 16.5V9M16 16.5V3.5" />
    </svg>
  ),
  settings: (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
      <path d="M3 6h8M15 6h2M3 14h2M9 14h8" />
      <circle cx="13" cy="6" r="2" />
      <circle cx="7" cy="14" r="2" />
    </svg>
  ),
};

const PAGES: { id: Page; label: string }[] = [
  { id: "now", label: "Bây giờ" },
  { id: "tasks", label: "Việc" },
  { id: "thoughts", label: "Ý nghĩ" },
  { id: "review", label: "Nhìn lại" },
  { id: "settings", label: "Cài đặt" },
];

export type ToastAction = { label: string; run: () => void };
type Toast = { id: number; text: string; win: boolean; action?: ToastAction };

type Ctx = {
  page: Page;
  go: (p: Page, taskId?: number) => void;
  selected: number | null;
  setSelected: (id: number | null) => void;
  version: number;
  bump: () => void;
  toast: (text: string, win?: boolean, action?: ToastAction) => void;
  celebrate: (points: number, big?: boolean) => void;
  focus: FocusStatus;
  setFocus: (s: FocusStatus) => void;
  day: Day | null;
  settings: Settings | null;
  setSettings: (s: Settings) => void;
  immersed: boolean;
  setImmersed: (v: boolean) => void;
  /** Minutes of the focus session that just ended, for the "take a break?" note. */
  lastSession: number | null;
  setLastSession: (m: number | null) => void;
  update: Update;
};

const AppCtx = createContext<Ctx | null>(null);

export function useApp(): Ctx {
  const c = useContext(AppCtx);
  if (!c) throw new Error("useApp outside App");
  return c;
}

const IDLE: FocusStatus = { kind: null, task_id: null, task_title: "", planned_secs: 0, elapsed_secs: 0, paused: false };

type BurstState = { key: number; points: number; big: boolean } | null;

function Burst({ burst }: { burst: BurstState }) {
  const dots = useMemo(() => {
    if (!burst) return [];
    const n = burst.big ? 28 : 14;
    return Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.4;
      const d = (burst.big ? 180 : 100) + Math.random() * 70;
      return {
        x: `${Math.cos(a) * d}px`,
        y: `${Math.sin(a) * d}px`,
        s: `${6 + Math.random() * (burst.big ? 12 : 7)}px`,
        c: i % 3 === 0 ? "var(--calm)" : "var(--sun)",
      };
    });
  }, [burst]);
  if (!burst) return null;
  return (
    <div className="burst" key={burst.key} aria-hidden="true">
      {dots.map((d, i) => (
        <i key={i} style={{ "--x": d.x, "--y": d.y, "--s": d.s, "--c": d.c } as React.CSSProperties} />
      ))}
      <b>+{burst.points}</b>
    </div>
  );
}

/** Today's sessions against the goal, as a segmented ring. */
function DayRing({ day }: { day: Day }) {
  const n = Math.max(day.goal, 1);
  const r = 15;
  const len = 2 * Math.PI * r;
  const gap = n > 1 ? 3 : 0;
  const seg = len / n - gap;
  return (
    <svg className="day-ring" viewBox="0 0 40 40" aria-hidden="true">
      {Array.from({ length: n }, (_, i) => (
        <circle
          key={i}
          cx="20"
          cy="20"
          r={r}
          fill="none"
          strokeWidth="5"
          stroke={i < day.sessions_today ? "var(--sun)" : "var(--line)"}
          strokeDasharray={`${seg} ${len - seg}`}
          strokeDashoffset={-(i * (seg + gap)) + len / 4}
        />
      ))}
    </svg>
  );
}

export function App() {
  const q = new URLSearchParams(location.search);
  const [page, setPage] = useState<Page>((q.get("page") as Page | null) ?? "now");
  const [selected, setSelected] = useState<number | null>(q.has("sel") ? Number(q.get("sel")) : null);
  const [version, setVersion] = useState(0);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [burst, setBurst] = useState<BurstState>(null);
  const [focus, setFocus] = useState<FocusStatus>(IDLE);
  const [day, setDay] = useState<Day | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [thoughtCount, setThoughtCount] = useState(0);
  const [points, setPoints] = useState<number | null>(null);
  const [immersed, setImmersed] = useState(!q.has("mini"));
  const [lastSession, setLastSession] = useState<number | null>(null);
  const [showUpdate, setShowUpdate] = useState(false);
  const toastId = useRef(0);
  const update = useUpdate();
  const toldUpdate = useRef<string | null>(null);

  const bump = useCallback(() => setVersion((v) => v + 1), []);

  const toast = useCallback((text: string, win = false, action?: ToastAction) => {
    const id = ++toastId.current;
    setToasts((t) => [...t, { id, text, win, action }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), action ? 7000 : win ? 3200 : 4200);
  }, []);

  const celebrate = useCallback((pts: number, big = false) => {
    if (pts <= 0) return;
    setBurst({ key: Date.now(), points: pts, big });
    setTimeout(() => setBurst(null), 1200);
  }, []);

  const go = useCallback((p: Page, taskId?: number) => {
    if (taskId !== undefined) setSelected(taskId);
    setPage(p);
  }, []);

  useEffect(() => {
    api.focusStatus().then(setFocus, (e) => toast(errText(e)));
    api.getSettings().then(setSettings, (e) => toast(errText(e)));
    const offs = [
      on<FocusStatus>("focus-status", setFocus),
      on<string>("notice", (m) => toast(m)),
      on("data-changed", bump),
      on<number>("step-done", (p) => celebrate(p)),
    ];
    return () => offs.forEach((f) => f());
  }, [bump, toast, celebrate]);

  // A break opens the full-window screen. A focus session uses the floating
  // pill (the backend hides this window) unless the user asked for the screen.
  const kind = focus.kind;
  const prevKind = useRef(kind);
  const keepMini = useRef(q.has("mini"));
  useEffect(() => {
    const wantsScreen = kind === "break" || (kind === "focus" && !!settings?.focus_fullscreen);
    if (kind && kind !== prevKind.current) setImmersed(wantsScreen && !keepMini.current);
    if (kind) keepMini.current = false;
    prevKind.current = kind;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind]);

  // An update this build can install opens the dialog; otherwise Settings
  // shows the install command.
  const offerUpdate = () => (update.canInstall ? setShowUpdate(true) : setPage("settings"));

  // Say once per version that an installable release is out; the rail keeps
  // a button to it until the app is updated.
  const { available, canInstall, latest } = update;
  useEffect(() => {
    if (!available || !canInstall || !latest || toldUpdate.current === latest) return;
    toldUpdate.current = latest;
    toast(`Có bản mới ${latest}.`, false, { label: "Cập nhật", run: () => setShowUpdate(true) });
  }, [available, canInstall, latest, toast]);

  useEffect(() => {
    api.getDay().then(setDay, (e) => toast(errText(e)));
    // Rail badges only: the pages report their own load errors.
    api.listThoughts().then((t) => setThoughtCount(t.length), () => {});
    api.review().then((r) => setPoints(r.points_total), () => {});
  }, [version, kind]);

  const ctx: Ctx = {
    page,
    go,
    selected,
    setSelected,
    version,
    bump,
    toast,
    celebrate,
    focus,
    setFocus,
    day,
    settings,
    setSettings,
    immersed,
    setImmersed,
    lastSession,
    setLastSession,
    update,
  };

  const over = focus.elapsed_secs > focus.planned_secs;
  const showImmersive = !!focus.kind && immersed;

  return (
    <AppCtx.Provider value={ctx}>
      <div className="drag" data-tauri-drag-region />
      <div className="shell" inert={showImmersive}>
        <aside className="rail">
          <div className="brand" data-tauri-drag-region>
            <DiscMark />
            Một Việc
          </div>
          <nav className="nav" aria-label="Trang">
            {PAGES.map((p) => (
              <button key={p.id} aria-current={page === p.id ? "page" : undefined} onClick={() => setPage(p.id)}>
                {icon[p.id]}
                {p.label}
                {p.id === "thoughts" && thoughtCount > 0 && <span className="count">{thoughtCount}</span>}
              </button>
            ))}
          </nav>
          {focus.kind && page !== "now" && (
            <button
              className={`mini-clock ${focus.kind}`}
              onClick={() => (focus.kind === "break" ? setImmersed(true) : setPage("now"))}
            >
              <span>{focus.kind === "break" ? "Đang nghỉ" : focus.paused ? "Tạm dừng" : "Đang tập trung"}</span>
              <b>
                {over ? `+${clock(focus.elapsed_secs - focus.planned_secs)}` : clock(focus.planned_secs - focus.elapsed_secs)}
              </b>
              <span className="small">{focus.kind === "break" ? "Mở màn nghỉ" : "Xem phiên"}</span>
            </button>
          )}
          {update.available && (
            <button className="rail-update" onClick={offerUpdate}>
              Có bản {update.latest}
              <span>
                {update.installing !== null ? "Đang cập nhật" : update.canInstall ? "Bấm để cập nhật" : "Xem cách cập nhật"}
              </span>
            </button>
          )}
          {day && (
            <div className="rail-foot">
              <DayRing day={day} />
              <div>
                <strong>
                  {day.sessions_today}/{day.goal}
                </strong>
                phiên hôm nay
              </div>
              {points !== null && (
                <div className="rail-points">
                  <strong>{points}</strong>
                  điểm
                </div>
              )}
            </div>
          )}
        </aside>
        <main className="page">
          {page === "now" && <NowPage />}
          {page === "tasks" && <TasksPage />}
          {page === "thoughts" && <ThoughtsPage />}
          {page === "review" && <ReviewPage />}
          {page === "settings" && <SettingsPage />}
        </main>
      </div>
      {showImmersive && <Immersive />}
      <div className={`toasts${showImmersive ? " on-night" : ""}`} role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast${t.win ? " win" : ""}`}>
            {t.text}
            {t.action && (
              <button
                onClick={() => {
                  t.action!.run();
                  setToasts((all) => all.filter((x) => x.id !== t.id));
                }}
              >
                {t.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
      <Burst burst={burst} />
      {showUpdate && <UpdateDialog update={update} onClose={() => setShowUpdate(false)} />}
    </AppCtx.Provider>
  );
}
