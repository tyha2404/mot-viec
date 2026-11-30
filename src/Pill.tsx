// The floating pill shown while you focus in other apps: time left, the
// step you are on, three buttons and a close. Each session it starts in the
// top-right corner; drag it anywhere. It never steals keyboard focus.
import { useEffect, useState } from "react";
import { api, errText, nextStep, tree, type FocusStatus, type Task } from "./api";
import { on } from "./bridge";
import { Disc, clock } from "./components/Disc";
import { useOnce } from "./hooks";
import { cn } from "./ui";

const actionBtn =
  "size-[26px] rounded-full grid place-items-center text-[#c9cfe0] bg-white/7 hover:bg-white/16 hover:text-white " +
  "transition-[background,color] duration-150 ease-[ease] focus-visible:outline-offset-0 [&_svg]:size-3";

const IDLE: FocusStatus = { kind: null, task_id: null, task_title: "", planned_secs: 0, elapsed_secs: 0, paused: false };

export function Pill() {
  const [focus, setFocus] = useState<FocusStatus>(IDLE);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [currentId, setCurrentId] = useState<number | null>(null);
  const [flash, setFlash] = useState<{ key: number; text: string } | null>(null);

  useEffect(() => {
    // A see-through window exactly the pill's size.
    document.documentElement.classList.add("bg-transparent", "overflow-hidden");
    document.body.classList.add("bg-transparent", "overflow-hidden");
    document.getElementById("root")?.classList.add("w-[316px]", "h-16");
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

  return (
    <div
      className={cn(
        // Night colours whatever the system scheme.
        "[--color-face:#161b2d] [--color-face-drained:#232a42] [--color-ink:#eef1f8] [--color-muted:#9aa2bb]",
        "relative m-1 h-14 flex items-center gap-[9px] pl-2.5 pr-[9px] rounded-[28px] bg-[rgb(13_16_29/0.94)] text-ink cursor-grab",
        // Inner ring only: an outer shadow would be clipped by the window edge
        // and show as a blurred rectangle around the pill.
        "shadow-[inset_0_0_0_1px_rgb(255_255_255/0.12)]",
        over &&
          "animate-pill-glow motion-reduce:animate-none motion-reduce:shadow-[inset_0_0_0_2px_rgb(242_160_7/0.9)]",
      )}
      data-tauri-drag-region
      title="Kéo để di chuyển"
    >
      <span className="flex-none grid" data-tauri-drag-region>
        <Disc kind="focus" plannedSecs={focus.planned_secs} elapsedSecs={focus.elapsed_secs} paused={focus.paused} size={36} className="pointer-events-none" />
      </span>
      <span className="flex-1 min-w-0 grid leading-[1.25]" data-tauri-drag-region>
        <b
          className={cn(
            "pointer-events-none text-[17px] font-extrabold tracking-[-0.02em] tabular-nums text-white",
            focus.paused && "text-muted text-[14px]",
          )}
          data-tauri-drag-region
        >
          {focus.paused ? `Tạm dừng ${digits}` : digits}
        </b>
        <span
          className={cn("pointer-events-none text-[11.5px] text-muted truncate", over && "text-[#8fe0cf]")}
          data-tauri-drag-region
        >{over ? `Hết giờ dự tính. ${title}` : title}</span>
      </span>
      <span className="flex gap-[3px] flex-none">
        <button
          className={cn(actionBtn, "bg-sun text-sun-ink hover:bg-[#f8b738] hover:text-sun-ink")}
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
          className={cn(actionBtn, "size-5 self-center bg-transparent text-muted [&_svg]:size-2.5")}
          onClick={() => run(api.hidePills)}
          title="Ẩn khung nổi. Hiện lại từ biểu tượng trên thanh menu."
          aria-label="Ẩn khung nổi"
        >
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M4 4l8 8M12 4l-8 8" />
          </svg>
        </button>
      </span>
      {flash && (
        <span
          className="absolute left-[22px] top-0.5 font-extrabold text-[13px] text-sun pointer-events-none animate-rise-slow"
          key={flash.key}
        >
          {flash.text}
        </span>
      )}
    </div>
  );
}
