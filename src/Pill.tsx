// The floating pill shown while you focus in other apps: time left, the
// step you are on, and three buttons. Drag it anywhere; it never steals
// keyboard focus.
import { useEffect, useState } from "react";
import { api, errText, nextStep, tree, type FocusStatus, type Task } from "./api";
import { on } from "./bridge";
import { Disc, clock } from "./components/Disc";
import { useOnce } from "./hooks";

const IDLE: FocusStatus = { kind: null, task_id: null, task_title: "", planned_secs: 0, elapsed_secs: 0, paused: false };

export function Pill() {
  const [focus, setFocus] = useState<FocusStatus>(IDLE);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [currentId, setCurrentId] = useState<number | null>(null);
  const [flash, setFlash] = useState<{ key: number; text: string } | null>(null);

  useEffect(() => {
    document.documentElement.classList.add("pill-doc");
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
      className={`pill${over ? " over" : ""}${focus.paused ? " paused" : ""}`}
      data-tauri-drag-region
      title="Kéo để di chuyển"
    >
      <span className="pill-disc" data-tauri-drag-region>
        <Disc kind="focus" plannedSecs={focus.planned_secs} elapsedSecs={focus.elapsed_secs} paused={focus.paused} size={36} />
      </span>
      <span className="pill-text" data-tauri-drag-region>
        <b data-tauri-drag-region>{focus.paused ? `Tạm dừng ${digits}` : digits}</b>
        <span data-tauri-drag-region>{over ? `Hết giờ dự tính. ${title}` : title}</span>
      </span>
      <span className="pill-actions">
        <button onClick={done} title={step ? "Xong bước này" : "Mở app để xong cả việc"} aria-label="Xong bước này">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3.5 8.5l3 3 6-7" />
          </svg>
        </button>
        <button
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
        <button onClick={() => run(api.openMain)} title="Mở Một Việc" aria-label="Mở Một Việc">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 3h4v4M13 3L7.5 8.5M11 9.5V13H3V5h3.5" />
          </svg>
        </button>
      </span>
      {flash && (
        <span className="pill-flash" key={flash.key}>
          {flash.text}
        </span>
      )}
    </div>
  );
}
