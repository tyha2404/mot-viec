// Full-window focus screen: a blank notebook page with the disc and the step
// in front of you. Controls fade out after a few still seconds and come back
// on any mouse move or key press.
import { useEffect, useRef, useState } from "react";
import { api, errText, isMac, prettyShortcut } from "../api";
import { useApp } from "../App";
import { typing, useSession } from "../session";
import { Disc, clock } from "./Disc";
import { btn, cn, paper } from "../ui";

const STEP =
  "max-w-[24em] mt-[2.4vh] mb-1.5 short:mt-[1.4vh] text-[length:clamp(24px,3.6vh,32px)] font-semibold " +
  "tracking-[-0.01em] leading-[1.3] text-balance wrap-anywhere";

function Breath() {
  return (
    <div className="flex items-center justify-center gap-3 mt-[2.4vh] text-calm font-semibold" aria-hidden="true">
      <i className="size-4 rounded-full bg-aqua ring-4 ring-aqua/25 animate-breathe motion-reduce:animate-none" />
      <span className="grid min-w-[5.5em] text-left">
        <span className="[grid-area:1/1] animate-say-in motion-reduce:animate-none">Hít vào</span>
        <span className="[grid-area:1/1] animate-say-out motion-reduce:hidden">Thở ra</span>
      </span>
    </div>
  );
}

function Jot() {
  const { toast, bump, settings } = useApp();
  const [text, setText] = useState("");
  const save = async () => {
    const t = text;
    if (!t.trim()) return;
    setText(""); // clear first so a second Enter has nothing to save
    try {
      await api.addThought(t);
      bump();
      toast("Đã cất vào Ý nghĩ. Quay lại việc thôi.");
    } catch (e) {
      setText(t);
      toast(errText(e));
    }
  };
  return (
    <div className="flex items-center gap-2.5 w-[min(540px,100%)] py-2 px-0.5 border-b-[1.5px] border-line focus-within:border-ink">
      <input
        className="flex-1 min-w-0 bg-transparent appearance-none outline-none placeholder:text-muted"
        value={text}
        placeholder="Nảy ra ý khác? Ghi vào đây, Enter để cất đi"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") save();
          if (e.key === "Escape") (e.target as HTMLInputElement).blur();
        }}
        aria-label="Ghi nhanh ý nghĩ"
      />
      {settings && <kbd>{prettyShortcut(settings.capture_shortcut)}</kbd>}
    </div>
  );
}

export function Immersive() {
  const { focus, setImmersed, settings } = useApp();
  const s = useSession();
  const [still, setStill] = useState(false);
  const [confirmStop, setConfirmStop] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  const isBreak = focus.kind === "break";
  const over = focus.elapsed_secs > focus.planned_secs;

  useEffect(() => {
    if (over || isBreak) setConfirmStop(false);
  }, [over, isBreak]);

  // Fade the controls after 4 s without input.
  useEffect(() => {
    const wake = () => {
      setStill(false);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setStill(true), 4000);
    };
    wake();
    const evs = ["mousemove", "mousedown", "keydown", "wheel"] as const;
    evs.forEach((e) => window.addEventListener(e, wake));
    return () => {
      evs.forEach((e) => window.removeEventListener(e, wake));
      window.clearTimeout(timer.current);
    };
  }, []);

  // Space pauses or resumes, Enter finishes the step.
  const keyState = useRef({ isBreak, paused: focus.paused, step: s.step, pause: s.pause, resume: s.resume, finishStep: s.finishStep });
  keyState.current = { isBreak, paused: focus.paused, step: s.step, pause: s.pause, resume: s.resume, finishStep: s.finishStep };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = keyState.current;
      if (typing(e) || k.isBreak) return;
      if (e.code === "Space") {
        e.preventDefault();
        if (k.paused) k.resume();
        else k.pause();
      } else if (e.key === "Enter" && k.step) {
        e.preventDefault();
        k.finishStep(k.step);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const digits = over
    ? `+${clock(focus.elapsed_secs - focus.planned_secs)}`
    : clock(focus.planned_secs - focus.elapsed_secs);

  // Controls fade after a still moment; hovering or focusing one brings it back.
  const fade = cn(
    "transition-opacity duration-700 ease-[ease]",
    still && "opacity-10 hover:opacity-100 focus-within:opacity-100",
  );

  const kicker = isBreak ? "Đang nghỉ" : focus.paused ? "Đang tạm dừng" : over ? "Làm thêm" : "Đang tập trung";

  return (
    <div
      className={cn(
        "fixed inset-0 z-10 grid grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden select-none text-ink",
        paper,
        "animate-im-in motion-reduce:[animation-duration:0.01s]",
      )}
      role="dialog"
      aria-label="Màn tập trung"
    >
      <div className={cn("flex items-center justify-between pt-3.5 pr-5 min-h-[46px]", isMac ? "pl-[92px]" : "pl-5")} data-tauri-drag-region>
        <span className="inline-flex items-center gap-2 text-muted" data-tauri-drag-region>
          <i
            className={cn(
              "size-2.5 rounded-full bg-muted",
              !focus.paused && (isBreak ? "bg-aqua ring-2 ring-aqua/40" : "bg-sun ring-2 ring-aqua/55"),
            )}
          />
          {kicker}
        </span>
        <button
          className={cn(
            "px-3 py-1.5 rounded-lg text-muted hover:text-ink hover:bg-ink/6 focus-visible:outline-offset-0",
            fade,
          )}
          onClick={() => {
            setImmersed(false);
            if (!isBreak) api.pillMode();
          }}
        >
          {isBreak ? "Thu nhỏ" : "Thu thành khung nổi"}
        </button>
      </div>

      <div className="flex flex-col items-center justify-center-safe text-center px-8 py-2 min-h-0 overflow-y-auto">
        <div
          className={cn(
            "relative flex-none aspect-square w-[min(40vh,380px)] short:w-[min(31vh,380px)]",
            "animate-disc-in motion-reduce:[animation-duration:0.01s]",
          )}
        >
          {/* Inline on the baseline as before preflight: the line box's descender
              gap below the disc is part of the screen's vertical rhythm. */}
          <Disc
            className="relative inline align-baseline"
            kind={isBreak ? "break" : "focus"}
            plannedSecs={focus.planned_secs}
            elapsedSecs={focus.elapsed_secs}
            paused={focus.paused}
            size="100%"
          />
        </div>
        <div className="mt-[2.6vh] short:mt-[1.6vh] text-[length:clamp(52px,9.6vh,84px)] short:text-[7.8vh] font-semibold tabular-nums leading-none text-ink">{digits}</div>

        {isBreak ? (
          <>
            <Breath />
            <h1 className={STEP}>Đứng dậy, uống nước, nhìn ra xa.</h1>
            {focus.task_title && <p className="text-muted max-w-[34em]">Lát nữa quay lại với: {focus.task_title}</p>}
            <div className={cn("flex flex-wrap justify-center gap-2.5 mt-[3.4vh] short:mt-[2vh]", fade)}>
              <button className={btn("calm")} onClick={() => s.stop()}>
                Quay lại làm
              </button>
            </div>
          </>
        ) : (
          <>
            <h1 className={STEP}>
              {s.step?.title ?? (s.current && s.current.steps.length ? "Xong hết các bước rồi." : s.current?.title ?? focus.task_title) ?? "Phiên tập trung"}
            </h1>
            {s.current && (
              <p className="text-muted max-w-[34em]">
                {s.step || s.current.steps.length ? (
                  <>
                    {s.current.title}
                    {s.current.steps.length > 0 &&
                      (s.step ? `, bước ${s.doneSteps + 1} trên ${s.current.steps.length}` : ", đánh dấu xong cả việc nhé")}
                  </>
                ) : (
                  "Một việc duy nhất lúc này"
                )}
              </p>
            )}
            {over && (
              <p className="mt-2.5 text-calm max-w-[32em]">
                Hết giờ dự tính. Đang vào guồng thì cứ tiếp, {settings?.nudge_minutes ?? 15} phút nữa nhắc lại.
              </p>
            )}
            <div className={cn("flex flex-wrap justify-center gap-2.5 mt-[3.4vh] short:mt-[2vh]", fade)}>
              {s.step && (
                <button className={btn("primary")} onClick={() => s.finishStep(s.step!)}>
                  Xong bước này
                </button>
              )}
              {s.current && !s.step && (
                <button className={btn("primary")} onClick={() => s.finishTask(s.current!)}>
                  Xong cả việc
                </button>
              )}
              {over ? (
                <button className={btn("calm")} onClick={() => s.stop(true)}>
                  Nghỉ {s.breakMin} phút
                </button>
              ) : focus.paused ? (
                <button className={btn()} onClick={s.resume}>
                  Tiếp tục
                </button>
              ) : (
                <button className={btn()} onClick={s.pause}>
                  Tạm dừng
                </button>
              )}
              <button className={btn()} onClick={s.addTen}>
                Thêm 10 phút
              </button>
              {over ? (
                <button className={btn("ghost")} onClick={() => s.stop()}>
                  Kết thúc phiên
                </button>
              ) : confirmStop ? (
                <span className="inline-flex items-center gap-2">
                  <button className={btn("ghost", "danger")} onClick={() => s.stop()}>
                    Dừng hẳn
                  </button>
                  <button className={btn("ghost")} onClick={() => setConfirmStop(false)}>
                    Làm tiếp
                  </button>
                </span>
              ) : (
                <button className={btn("ghost")} onClick={() => setConfirmStop(true)}>
                  Kết thúc phiên
                </button>
              )}
            </div>
          </>
        )}
      </div>

      {!isBreak && (
        <div className={cn("grid justify-items-center gap-2.5 px-6 pb-[22px] short:pb-3.5", fade)}>
          <Jot />
          <p className="text-small text-muted">
            <kbd>Space</kbd> tạm dừng hoặc tiếp tục{s.step && <>, <kbd>Enter</kbd> xong bước</>}
          </p>
        </div>
      )}
    </div>
  );
}
