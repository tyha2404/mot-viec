// The floating pill shown while you focus in other apps: time left, the
// step you are on, three buttons and a close. Each session it starts in the
// top-right corner; drag it anywhere. It never steals keyboard focus.
// The dial and the time sit at the right end. While the pointer is away the
// pill folds to just those, centred: Rust watches the pointer (windows.rs
// `watch_pill_hover`), widens the window leftwards and sends `pill-hover`; the
// slip then slides open to the left, and closes before the window shrinks.
import { useEffect, useRef, useState } from "react";
import { api, errText, nextStep, tree, type FocusStatus, type Settings, type Task } from "./api";
import { inTauri, on, windowLabel } from "./bridge";
import { Disc, clock } from "./components/Disc";
import { useOnce } from "./hooks";
import { cn } from "./ui";

const actionBtn =
  "size-[26px] rounded-full grid place-items-center text-ink-2 bg-ground border-[1.5px] border-line hover:border-ink hover:text-ink " +
  "transition-[border-color,color,transform] duration-150 ease-[ease] active:scale-90 focus-visible:outline-offset-0 [&_svg]:size-3";

// The border, drawn over the content so a folded slip's clipped edge still
// shows it.
const RULE =
  "after:content-[''] after:absolute after:inset-0 after:rounded-full after:pointer-events-none " +
  "after:shadow-[inset_0_0_0_1.5px_var(--color-line)]";

type Hover = { label: string; open: boolean };

const IDLE: FocusStatus = { kind: null, task_id: null, task_title: "", planned_secs: 0, elapsed_secs: 0, paused: false };

export function Pill() {
  const [focus, setFocus] = useState<FocusStatus>(IDLE);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [currentId, setCurrentId] = useState<number | null>(null);
  const [flash, setFlash] = useState<{ key: number; text: string } | null>(null);
  const [fold, setFold] = useState(true);
  const [open, setOpen] = useState(false);
  // Bumped each time the pills are shown, to play the entrance again.
  const [shown, setShown] = useState(0);
  const label = useRef<string | null>(null);

  useEffect(() => {
    // A see-through window exactly the pill's size.
    document.documentElement.classList.add("bg-transparent", "overflow-hidden");
    document.body.classList.add("bg-transparent", "overflow-hidden");
    // The browser mock has no window to size: give it the whole pill's.
    document.getElementById("root")?.classList.add("h-16", ...(inTauri ? [] : ["w-[380px]"]));
    windowLabel().then((l) => (label.current = l));
    api.getSettings().then((s) => setFold(s.pill_fold), () => {});
    const load = () => {
      api.listTasks().then(setTasks, (e) => show(errText(e)));
      api.getDay().then((d) => setCurrentId(d.current_task_id), () => {});
    };
    load();
    api.focusStatus().then(setFocus, () => {});
    const offs = [
      on<FocusStatus>("focus-status", setFocus),
      on("data-changed", load),
      on("pill-open", () => {
        load();
        setShown((n) => n + 1);
      }),
      on<number>("step-done", (p) => show(`+${p}`)),
      on<Settings>("settings-changed", (s) => setFold(s.pill_fold)),
      on<Hover>("pill-hover", (h) => {
        if (h.label === "" || h.label === label.current) setOpen(h.open);
      }),
    ];
    const onBlur = () => {
      if (inTauri) api.pillPointer(false).catch(() => {});
    };
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("blur", onBlur);
      offs.forEach((f) => f());
    };
  }, []);

  const show = (text: string) => {
    setFlash({ key: Date.now(), text });
    setTimeout(() => setFlash(null), 1300);
  };

  const current = tree(tasks).find((t) => t.id === currentId && !t.done_at) ?? null;
  const step = current ? nextStep(current) : null;
  const over = focus.elapsed_secs > focus.planned_secs;
  const title = step?.title ?? (current && current.steps.length ? "Xong hết các bước" : current?.title ?? focus.task_title) ?? "";

  const once = useOnce();
  // One click at a time: a double click must not finish two steps.
  const run = (f: () => Promise<unknown>) =>
    once(async () => {
      try {
        await f();
      } catch (e) {
        show(errText(e));
      }
    });

  const done = () =>
    run(async () => {
      if (step) {
        const p = await api.setDone(step.id, true);
        if (p > 0) show(`+${p}`);
      } else {
        // Nothing left: the main window takes over to wrap the task up.
        await api.openMain();
      }
    });

  const digits = over ? `+${clock(focus.elapsed_secs - focus.planned_secs)}` : clock(focus.planned_secs - focus.elapsed_secs);
  const note = over ? `Hết giờ dự tính. ${title}` : focus.paused ? `Tạm dừng. ${title}` : title;

  // Folded: only the dial and the time; the rest fades and the slip narrows.
  const folded = fold && !open;
  const tucked = cn(
    "transition-opacity ease-out",
    folded ? "opacity-0 pointer-events-none duration-150" : "opacity-100 duration-300 delay-100",
  );

  return (
    <div
      key={shown}
      className={cn(
        "relative m-1 ml-auto h-14 overflow-hidden rounded-full bg-raised/95 backdrop-blur-md text-ink shadow-card cursor-grab",
        "transition-[width] duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none",
        "animate-pill-in motion-reduce:animate-none",
        folded ? "w-[132px]" : "w-[372px]",
        RULE,
        over &&
          "after:animate-pill-glow motion-reduce:after:animate-none motion-reduce:after:shadow-[inset_0_0_0_2px_var(--color-sun)]",
      )}
      data-tauri-drag-region
      title="Kéo để di chuyển"
      // The mock has no Rust to watch the pointer.
      onMouseEnter={inTauri ? () => api.pillPointer(true).catch(() => {}) : () => setOpen(true)}
      onMouseLeave={inTauri ? () => api.pillPointer(false).catch(() => {}) : () => setOpen(false)}
    >
      {/* Laid out at full width from the right edge, so folding clips the left
          part instead of reflowing. */}
      <div className="absolute inset-y-0 right-0 w-[372px] flex items-center" data-tauri-drag-region>
        <span className={cn("flex-1 min-w-0 flex items-center gap-2 pl-2.5", tucked)} data-tauri-drag-region>
          <span className="flex gap-[3px] flex-none items-center">
            <button
              className={cn(actionBtn, "size-5 bg-transparent border-transparent text-muted hover:border-transparent [&_svg]:size-2.5")}
              onClick={() => run(api.hidePills)}
              title="Ẩn khung nổi. Hiện lại từ biểu tượng trên thanh menu."
              aria-label="Ẩn khung nổi"
            >
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M4 4l8 8M12 4l-8 8" />
              </svg>
            </button>
            <button
              className={cn(actionBtn, "bg-sun border-sun-ink text-sun-ink hover:bg-sun-strong hover:border-sun-ink hover:text-sun-ink")}
              onClick={done}
              title={step ? "Xong bước này" : "Mở app để xong cả việc"}
              aria-label="Xong bước này"
            >
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3.5 8.5l3 3 6-7" />
              </svg>
            </button>
            <button
              className={actionBtn}
              onClick={() => run(async () => setFocus(await (focus.paused ? api.focusResume() : api.focusPause())))}
              title={focus.paused ? "Tiếp tục" : "Tạm dừng"}
              aria-label={focus.paused ? "Tiếp tục" : "Tạm dừng"}
            >
              {focus.paused ? (
                <svg viewBox="0 0 16 16" fill="currentColor">
                  <path d="M5 3.5v9l7.5-4.5z" />
                </svg>
              ) : (
                <svg viewBox="0 0 16 16" fill="currentColor">
                  <rect x="4" y="3.5" width="2.6" height="9" rx="1" />
                  <rect x="9.4" y="3.5" width="2.6" height="9" rx="1" />
                </svg>
              )}
            </button>
            <button className={actionBtn} onClick={() => run(api.openMain)} title="Mở Một Việc" aria-label="Mở Một Việc">
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <path d="M9 3h4v4M13 3L7.5 8.5M11 9.5V13H3V5h3.5" />
              </svg>
            </button>
          </span>
          <span
            className={cn("flex-1 min-w-0 pointer-events-none text-[13px] leading-[1.25] text-muted text-right text-balance line-clamp-2 wrap-anywhere", over && "text-calm")}
            data-tauri-drag-region
          >
            {note}
          </span>
        </span>
        {/* The folded slip's width: the dial and the time centred in it. */}
        <span className="relative w-[132px] flex-none h-full flex items-center justify-center gap-2" data-tauri-drag-region>
          <Disc kind="focus" plannedSecs={focus.planned_secs} elapsedSecs={focus.elapsed_secs} paused={focus.paused} size={34} className="pointer-events-none flex-none" />
          <b
            className={cn("pointer-events-none text-[21px] font-semibold tabular-nums text-ink leading-none", focus.paused && "text-muted")}
            data-tauri-drag-region
          >
            {digits}
          </b>
          {flash && (
            <span
              className="absolute right-3 top-0.5 font-semibold text-[13px] text-tick pointer-events-none animate-rise-slow"
              key={flash.key}
            >
              {flash.text}
            </span>
          )}
        </span>
      </div>
    </div>
  );
}
