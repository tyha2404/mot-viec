// The floating pill shown while you focus in other apps: time left, the
// step you are on, three buttons, a compact switch and a close. Each session
// it starts in the top-right corner; drag it anywhere. It never steals
// keyboard focus. Compact, it shows only the dial and the time; Rust watches
// the pointer (windows.rs `watch_pill_hover`), widens the window and sends
// `pill-hover` so the buttons show, on the side the window grew.
import { useEffect, useRef, useState } from "react";
import { api, errText, nextStep, tree, type FocusStatus, type Settings, type Task } from "./api";
import { inTauri, on, windowLabel } from "./bridge";
import { Disc, clock } from "./components/Disc";
import { useOnce } from "./hooks";
import { cn } from "./ui";

const actionBtn =
  "size-[26px] rounded-full grid place-items-center text-ink-2 bg-ground border-[1.5px] border-line hover:border-ink hover:text-ink " +
  "transition-[border-color,color] duration-150 ease-[ease] focus-visible:outline-offset-0 [&_svg]:size-3";

const smallBtn = "size-5 self-center bg-transparent border-transparent text-muted hover:border-transparent [&_svg]:size-2.5";

/** Window widths from windows.rs, used only to size the page in the browser mock. */
const MOCK_W = { full: 336, compact: 140, open: 285 };

type Hover = { label: string; open: boolean; left: boolean };

const IDLE: FocusStatus = { kind: null, task_id: null, task_title: "", planned_secs: 0, elapsed_secs: 0, paused: false };

export function Pill() {
  const [focus, setFocus] = useState<FocusStatus>(IDLE);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [currentId, setCurrentId] = useState<number | null>(null);
  const [flash, setFlash] = useState<{ key: number; text: string } | null>(null);
  const [compact, setCompact] = useState(false);
  const [hover, setHover] = useState({ open: false, left: true });
  const label = useRef<string | null>(null);

  useEffect(() => {
    // A see-through window exactly the pill's size.
    document.documentElement.classList.add("bg-transparent", "overflow-hidden");
    document.body.classList.add("bg-transparent", "overflow-hidden");
    document.getElementById("root")?.classList.add("h-16");
    windowLabel().then((l) => (label.current = l));
    api.getSettings().then((s) => setCompact(s.pill_compact), () => {});
    const load = () => {
      api.listTasks().then(setTasks, (e) => show(errText(e)));
      api.getDay().then((d) => setCurrentId(d.current_task_id), () => {});
    };
    load();
    api.focusStatus().then(setFocus, () => {});
    const offs = [
      on<FocusStatus>("focus-status", setFocus),
      on("data-changed", load),
      on("pill-open", load),
      on<number>("step-done", (p) => show(`+${p}`)),
      on<Settings>("settings-changed", (s) => setCompact(s.pill_compact)),
      on<Hover>("pill-hover", (h) => {
        if (h.label === "" || h.label === label.current) setHover({ open: h.open, left: h.left });
      }),
    ];
    return () => offs.forEach((f) => f());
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

  // Compact and closed: the dial and the time only. Opened leftwards, the
  // buttons go before the dial so the time stays under the pointer.
  const bare = compact && !hover.open;
  const buttonsFirst = compact && hover.open && hover.left;

  const width = !compact ? MOCK_W.full : hover.open ? MOCK_W.open : MOCK_W.compact;
  useEffect(() => {
    const root = document.getElementById("root");
    if (!inTauri && root) root.style.width = `${width}px`;
  }, [width]);

  return (
    <div
      className={cn(
        // A slip of rag paper inside a printed double rule.
        "relative m-1 h-14 flex items-center gap-[9px] pl-2.5 pr-[9px] rounded-[4px] bg-raised text-ink cursor-grab",
        // Inner ring only: an outer shadow would be clipped by the window edge
        // and show as a blurred rectangle around the pill.
        "shadow-[inset_0_0_0_1.5px_var(--color-ink),inset_0_0_0_3.5px_var(--color-raised),inset_0_0_0_4.5px_var(--color-ink)]",
        over &&
          "animate-pill-glow motion-reduce:animate-none motion-reduce:shadow-[inset_0_0_0_2px_rgb(242_160_7/0.9)]",
      )}
      data-tauri-drag-region
      title={bare ? `${focus.paused ? "Tạm dừng. " : ""}${title}` : "Kéo để di chuyển"}
      // The mock has no Rust to watch the pointer.
      onMouseEnter={inTauri ? undefined : () => setHover({ open: true, left: true })}
      onMouseLeave={inTauri ? undefined : () => setHover({ open: false, left: true })}
    >
      <span className="flex-none grid" data-tauri-drag-region>
        <Disc kind="focus" plannedSecs={focus.planned_secs} elapsedSecs={focus.elapsed_secs} paused={focus.paused} size={36} className="pointer-events-none" />
      </span>
      <span className={cn("min-w-0 grid leading-[1.25]", compact ? "flex-none" : "flex-1")} data-tauri-drag-region>
        <b
          className={cn(
            "pointer-events-none text-[21px] font-semibold tabular-nums text-ink",
            focus.paused && "text-muted",
            focus.paused && !compact && "text-[15px]",
          )}
          data-tauri-drag-region
        >
          {focus.paused && !compact ? `Tạm dừng ${digits}` : digits}
        </b>
        {!compact && (
          <span
            className={cn("pointer-events-none text-[13px] text-muted truncate", over && "text-calm")}
            data-tauri-drag-region
          >
            {over ? `Hết giờ dự tính. ${title}` : title}
          </span>
        )}
      </span>
      {!bare && (
        <span className={cn("flex gap-[3px] flex-none", buttonsFirst && "order-first")}>
          <button
            className={cn(actionBtn, "bg-sun border-sun-ink text-sun-ink hover:bg-sun-strong hover:border-sun-ink hover:text-sun-ink")}
            onClick={done}           title={step ? "Xong bước này" : "Mở app để xong cả việc"}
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
          <button
            className={cn(actionBtn, smallBtn)}
            onClick={() => run(() => api.pillCompact(!compact))}
            title={compact ? "Mở rộng: hiện cả bước đang làm" : "Thu gọn: chỉ hiện đồng hồ"}
            aria-label={compact ? "Mở rộng khung nổi" : "Thu gọn khung nổi"}
          >
            {compact ? (
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M9.5 2.5h4v4M13.5 2.5L9 7M6.5 13.5h-4v-4M2.5 13.5L7 9" />
              </svg>
            ) : (
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M13 7H9V3M9 7l4.5-4.5M3 9h4v4M7 9l-4.5 4.5" />
              </svg>
            )}
          </button>
          <button
            className={cn(actionBtn, smallBtn)}
            onClick={() => run(api.hidePills)}
            title="Ẩn khung nổi. Hiện lại từ biểu tượng trên thanh menu."
            aria-label="Ẩn khung nổi"
          >
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M4 4l8 8M12 4l-8 8" />
            </svg>
          </button>
        </span>
      )}
      {flash && (
        <span
          className="absolute left-[22px] top-0.5 font-semibold text-[13px] text-tick pointer-events-none animate-rise-slow"
          key={flash.key}
        >
          {flash.text}
        </span>
      )}
    </div>
  );
}
