import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { api, errText, isMac, type Day, type FocusStatus, type Settings } from "./api";
import { playChime } from "./sound";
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
import { cn, paper, mark } from "./ui";

export type Page = "now" | "tasks" | "thoughts" | "review" | "settings";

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
        c: i % 3 === 0 ? "var(--color-aqua)" : i % 3 === 1 ? "var(--color-sun)" : "var(--color-tick)",
      };
    });
  }, [burst]);
  if (!burst) return null;
  return (
    <div className="fixed inset-0 pointer-events-none z-30 grid place-items-center" key={burst.key} aria-hidden="true">
      {dots.map((d, i) => (
        <i
          key={i}
          className="absolute w-(--s) h-(--s) rounded-[2px] rotate-45 bg-(--c) animate-fly motion-reduce:hidden"
          style={{ "--x": d.x, "--y": d.y, "--s": d.s, "--c": d.c } as React.CSSProperties}
        />
      ))}
      <b className="absolute text-[44px] font-semibold animate-rise motion-reduce:[animation-duration:0.01s]">
        <span className={mark}>+{burst.points}</span>
      </b>
    </div>
  );
}

/** Today's sessions against the goal, as a segmented ring. */
function DayRing({ day }: { day: Day }) {
  const n = Math.max(day.goal, 1);
  const r = 15;
  const len = 2 * Math.PI * r;
  const gap = n > 1 ? 4 : 0;
  const seg = len / n - gap;
  return (
    <svg className="size-[22px] flex-none" viewBox="0 0 40 40" aria-hidden="true">
      {Array.from({ length: n }, (_, i) => (
        <circle
          key={i}
          cx="20"
          cy="20"
          r={r}
          fill="none"
          strokeWidth="6"
          stroke={i < day.sessions_today ? "var(--color-sun)" : "var(--color-line)"}
          strokeDasharray={`${seg} ${len - seg}`}
          strokeDashoffset={-(i * (seg + gap)) + len / 4}
        />
      ))}
    </svg>
  );
}

// The page header's numbers (sessions today, points).
const headNumber = "text-base font-semibold text-ink tabular-nums";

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
      on<Settings>("settings-changed", setSettings),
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

  // Say once per version that an installable release is out; the header keeps
  // a button to it until the app is updated.
  const { available, canInstall, latest } = update;
  useEffect(() => {
    if (!available || !canInstall || !latest || toldUpdate.current === latest) return;
    toldUpdate.current = latest;
    toast(`Có bản mới ${latest}.`, false, { label: "Cập nhật", run: () => setShowUpdate(true) });
  }, [available, canInstall, latest, toast]);

  useEffect(() => {
    api.getDay().then(setDay, (e) => toast(errText(e)));
    // Header numbers only: the pages report their own load errors.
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

  const prevOver = useRef(false);
  useEffect(() => {
    const isOver = !!focus.kind && focus.planned_secs > 0 && focus.elapsed_secs >= focus.planned_secs;
    if (isOver && !prevOver.current) playChime();
    prevOver.current = isOver;
  }, [focus.kind, focus.elapsed_secs, focus.planned_secs]);

  const over = focus.elapsed_secs > focus.planned_secs;
  const showImmersive = !!focus.kind && immersed;

  return (
    <AppCtx.Provider value={ctx}>
      <div className={cn("flex flex-col h-full", paper)} inert={showImmersive}>
        {/* The page header: the window's traffic lights sit at its left end. */}
        <header
          className={cn(
            "flex-none flex items-stretch gap-[clamp(10px,2vw,28px)] h-[58px] pr-[clamp(14px,2.4vw,28px)] bg-raised/85 backdrop-blur-md border-b border-line",
            isMac ? "pl-[88px]" : "pl-[clamp(14px,2.4vw,28px)]",
          )}
          data-tauri-drag-region
        >
          {/* Brand mark */}
          <div className="flex items-center self-center gap-2 h-9 px-2.5 rounded-[10px] border border-line bg-ground/75 [&_svg]:size-5" data-tauri-drag-region>
            <DiscMark />
            <span className="text-[19px] font-semibold tracking-[-0.01em] leading-none max-[1000px]:hidden" data-tauri-drag-region>
              Một Việc
            </span>
          </div>
          <nav className="flex items-stretch gap-[clamp(8px,1.6vw,20px)] overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Trang">
            {PAGES.map((p) => (
              <button
                key={p.id}
                aria-current={page === p.id ? "page" : undefined}
                onClick={() => setPage(p.id)}
                className={cn(
                  "relative flex items-center gap-1.5 px-1 whitespace-nowrap text-ink-2 hover:text-ink transition-colors duration-150 focus-visible:outline-offset-[-4px]",
                  // The rule under the open tab draws out from its middle in Luminous Blue.
                  "after:content-[''] after:absolute after:inset-x-0 after:-bottom-px after:h-[2.5px] after:rounded-full after:bg-sun",
                  "after:scale-x-0 after:transition-transform after:duration-300 after:ease-[cubic-bezier(0.2,0.8,0.2,1)]",
                  "motion-reduce:after:transition-none",
                  page === p.id && "text-ink font-semibold after:scale-x-100",
                )}
              >
                {p.label}
                {p.id === "thoughts" && thoughtCount > 0 && (
                  <span
                    className="min-w-[20px] h-[20px] px-1.5 rounded-full grid place-items-center text-[12px] font-semibold bg-calm-wash text-calm border border-aqua/60 tabular-nums"
                    aria-label={`${thoughtCount} ý đang chờ`}
                  >
                    {thoughtCount}
                  </span>
                )}
              </button>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-[clamp(12px,1.8vw,22px)] min-w-0 text-small text-muted" data-tauri-drag-region>
            {focus.kind && page !== "now" && (
              <button
                className="flex items-center gap-2 h-8 pl-2.5 pr-3 rounded-full border-[1.5px] border-sun/45 bg-ground/80 text-ink whitespace-nowrap hover:border-sun hover:bg-calm-wash/50 transition-colors"
                onClick={() => (focus.kind === "break" ? setImmersed(true) : setPage("now"))}
                title={focus.kind === "break" ? "Mở màn nghỉ" : "Xem phiên"}
              >
                <i
                  className={cn(
                    "size-2.5 rounded-full",
                    focus.paused ? "bg-muted" : focus.kind === "break" ? "bg-calm ring-2 ring-aqua/50" : "bg-sun ring-2 ring-aqua/60",
                  )}
                />
                <b className="text-base font-semibold tabular-nums">
                  {over ? `+${clock(focus.elapsed_secs - focus.planned_secs)}` : clock(focus.planned_secs - focus.elapsed_secs)}
                </b>
                <span className="max-[1100px]:hidden">
                  {focus.kind === "break" ? "Đang nghỉ" : focus.paused ? "Tạm dừng" : "Đang tập trung"}
                </span>
              </button>
            )}
            {update.available && (
              <button
                className="h-8 px-3 rounded-full border-[1.5px] border-dashed border-ink text-ink font-semibold whitespace-nowrap hover:bg-ink/6"
                onClick={offerUpdate}
                title={update.installing !== null ? "Đang cập nhật" : update.canInstall ? "Bấm để cập nhật" : "Xem cách cập nhật"}
              >
                Có bản {update.latest}
              </button>
            )}
            {day && (
              <span className="flex items-center gap-2 whitespace-nowrap" title="Số phiên hôm nay trên mục tiêu">
                <DayRing day={day} />
                <span>
                  <b className={headNumber}>
                    {day.sessions_today}/{day.goal}
                  </b>{" "}
                  <span className="max-[680px]:hidden">phiên</span>
                </span>
              </span>
            )}
            {points !== null && (
              <span className={cn("whitespace-nowrap", focus.kind && page !== "now" && "max-[980px]:hidden")}>
                <b className={headNumber}>{points}</b> <span className="max-[680px]:hidden">điểm</span>
              </span>
            )}
          </div>
        </header>
        <main className="flex-1 min-h-0 overflow-y-auto pt-10 short:pt-6 px-[clamp(28px,4.6vw,64px)] pb-12">
          {/* Keyed by page so each one settles in as it opens. */}
          <div key={page} className="animate-page-in motion-reduce:animate-none">
            {page === "now" && <NowPage />}
            {page === "tasks" && <TasksPage />}
            {page === "thoughts" && <ThoughtsPage />}
            {page === "review" && <ReviewPage />}
            {page === "settings" && <SettingsPage />}
          </div>
        </main>
      </div>
      {showImmersive && <Immersive />}
      <div
        className={cn(
          "fixed bottom-6 left-1/2 -translate-x-1/2 grid justify-items-center gap-2 z-20 pointer-events-none",
          // Above the immersive screen's buttons.
          showImmersive && "bottom-[120px]",
        )}
        role="status"
        aria-live="polite"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className={cn(
              "bg-ink text-ground rounded-xl py-2.5 px-4 max-w-[32em] shadow-card animate-toast-in motion-reduce:[animation-duration:0.01s]",
              t.win && "bg-calm text-sun-ink font-semibold",
            )}
          >
            {t.text}
            {t.action && (
              <button
                className="inline pointer-events-auto ml-3.5 font-semibold underline decoration-[1.5px] underline-offset-[3px] rounded focus-visible:outline-offset-0"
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
