// Full-window focus screen: night background, one glowing disc, the step in
// front of you. Controls fade out after a few still seconds and come back on
// any mouse move or key press.
import { useEffect, useRef, useState } from "react";
import { api, errText, prettyShortcut } from "../api";
import { useApp } from "../App";
import { typing, useSession } from "../session";
import { Disc, clock } from "./Disc";
import { cn } from "../ui";

// Night-screen controls: translucent white on the dark background instead of
// the day-side raised look.
const IM_BTN =
  "h-10 px-3.5 rounded-[10px] border border-white/12 bg-white/6 text-ink text-base leading-none font-semibold " +
  "transition-[background-color] duration-150 ease-[ease]";
const IM_BTN_KIND = {
  plain: "hover:bg-white/12",
  primary:
    "px-5 bg-sun border-transparent text-sun-ink font-bold shadow-[0_8px_26px_rgb(242_160_7/0.3)] hover:bg-[#f8b738]",
  calm: "bg-[#1f9e88] border-transparent text-white font-bold",
  quiet: "bg-transparent border-transparent text-muted hover:text-ink",
};
const imBtn = (kind: keyof typeof IM_BTN_KIND = "plain") => cn(IM_BTN, IM_BTN_KIND[kind]);

const STEP =
  "max-w-[24em] mt-[2.4vh] mb-1.5 short:mt-[1.4vh] text-[length:clamp(20px,3.2vh,28px)] font-bold " +
  "tracking-[-0.015em] leading-[1.3] text-balance";

const KBD = "bg-white/6 border-white/14 text-muted";

function Breath() {
  return (
    <div className="flex items-center justify-center gap-3 mt-[2.4vh] text-[#8fe0cf] font-semibold" aria-hidden="true">
      <i className="size-4 rounded-full bg-night-calm animate-breathe motion-reduce:animate-none" />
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
    <div className="flex items-center gap-2.5 w-[min(540px,100%)] py-2.5 px-3.5 rounded-[14px] bg-white/5 border border-white/9 focus-within:border-white/25">
      <input
        className="flex-1 appearance-none outline-none placeholder:text-muted"
        value={text}
        placeholder="Nảy ra ý khác? Ghi vào đây, Enter để cất đi"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") save();
          if (e.key === "Escape") (e.target as HTMLInputElement).blur();
        }}
        aria-label="Ghi nhanh ý nghĩ"
      />
      {settings && <kbd className={KBD}>{prettyShortcut(settings.capture_shortcut)}</kbd>}
    </div>
  );
}

export function Immersive() {
  const { focus, setImmersed, settings } = useApp();
  const s = useSession();
  const [still, setStill] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  const isBreak = focus.kind === "break";
  const over = focus.elapsed_secs > focus.planned_secs;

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
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (typing(e) || isBreak) return;
      if (e.code === "Space") {
        e.preventDefault();
        if (focus.paused) s.resume();
        else s.pause();
      } else if (e.key === "Enter" && s.step) {
        e.preventDefault();
        s.finishStep(s.step);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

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
        // The disc and dial colours switch to night values for this screen.
        "fixed inset-0 z-10 grid grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden select-none text-ink",
        "[--color-face:#161b2d] [--color-face-drained:#1d2338] [--color-ink:#eef1f8] [--color-muted:#8b93ad]",
        "animate-im-in motion-reduce:[animation-duration:0.01s]",
        isBreak
          ? "bg-[#08121a] bg-[image:radial-gradient(900px_620px_at_50%_34%,#11292b_0%,#08121a_70%)]"
          : "bg-night bg-[image:radial-gradient(900px_620px_at_50%_34%,var(--color-night-2)_0%,var(--color-night)_70%)]",
      )}
      role="dialog"
      aria-label="Màn tập trung"
    >
      <div className="flex items-center justify-between pt-3.5 pr-5 pl-[92px] min-h-[46px]" data-tauri-drag-region>
        <span className="inline-flex items-center gap-2 text-muted" data-tauri-drag-region>
          <i
            className={cn(
              "size-2 rounded-full bg-muted",
              !focus.paused &&
                (isBreak
                  ? "bg-night-calm shadow-[0_0_0_4px_rgb(60_194_168/0.18)]"
                  : "bg-sun shadow-[0_0_0_4px_rgb(242_160_7/0.18)]"),
            )}
          />
          {kicker}
        </span>
        <button
          className={cn(
            "px-3 py-1.5 rounded-lg text-muted hover:text-ink hover:bg-white/6 focus-visible:outline-offset-0",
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
            "before:content-[''] before:absolute before:-inset-[22%] before:rounded-full before:pointer-events-none",
            isBreak
              ? "before:bg-[image:radial-gradient(circle,rgb(60_194_168/0.28)_0%,transparent_62%)]"
              : "before:bg-[image:radial-gradient(circle,rgb(242_160_7/0.32)_0%,transparent_62%)]",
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
        <div className="mt-[2.6vh] short:mt-[1.6vh] text-[length:clamp(48px,9vh,76px)] short:text-[7.4vh] font-extrabold tracking-[-0.04em] tabular-nums leading-none text-white">{digits}</div>

        {isBreak ? (
          <>
            <Breath />
            <h1 className={STEP}>Đứng dậy, uống nước, nhìn ra xa.</h1>
            {focus.task_title && <p className="text-muted max-w-[34em]">Lát nữa quay lại với: {focus.task_title}</p>}
            <div className={cn("flex flex-wrap justify-center gap-2.5 mt-[3.4vh] short:mt-[2vh]", fade)}>
              <button className={imBtn("calm")} onClick={() => s.stop()}>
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
              <p className="mt-2.5 text-[#8fe0cf] max-w-[32em]">
                Hết giờ dự tính. Đang vào guồng thì cứ tiếp, {settings?.nudge_minutes ?? 15} phút nữa nhắc lại.
              </p>
            )}
            <div className={cn("flex flex-wrap justify-center gap-2.5 mt-[3.4vh] short:mt-[2vh]", fade)}>
              {s.step && (
                <button className={imBtn("primary")} onClick={() => s.finishStep(s.step!)}>
                  Xong bước này
                </button>
              )}
              {s.current && !s.step && (
                <button className={imBtn("primary")} onClick={() => s.finishTask(s.current!)}>
                  Xong cả việc
                </button>
              )}
              {over ? (
                <button className={imBtn("calm")} onClick={() => s.stop(true)}>
                  Nghỉ {s.breakMin} phút
                </button>
              ) : focus.paused ? (
                <button className={imBtn()} onClick={s.resume}>
                  Tiếp tục
                </button>
              ) : (
                <button className={imBtn()} onClick={s.pause}>
                  Tạm dừng
                </button>
              )}
              <button className={imBtn()} onClick={s.addTen}>
                Thêm 10 phút
              </button>
              <button className={imBtn("quiet")} onClick={() => s.stop()}>
                Kết thúc phiên
              </button>
            </div>
          </>
        )}
      </div>

      {!isBreak && (
        <div className={cn("grid justify-items-center gap-2.5 px-6 pb-[22px] short:pb-3.5", fade)}>
          <Jot />
          <p className="text-small text-muted">
            <kbd className={KBD}>Space</kbd> tạm dừng hoặc tiếp tục{s.step && <>, <kbd className={KBD}>Enter</kbd> xong bước</>}
          </p>
        </div>
      )}
    </div>
  );
}
