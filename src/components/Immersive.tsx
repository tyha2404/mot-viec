// Full-window focus screen: night background, one glowing disc, the step in
// front of you. Controls fade out after a few still seconds and come back on
// any mouse move or key press.
import { useEffect, useRef, useState } from "react";
import { api, errText, prettyShortcut } from "../api";
import { useApp } from "../App";
import { typing, useSession } from "../session";
import { Disc, clock } from "./Disc";

function Breath() {
  return (
    <div className="breath" aria-hidden="true">
      <i />
      <span className="words">
        <span className="in">Hít vào</span>
        <span className="out">Thở ra</span>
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
    <div className="im-jot">
      <input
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

  const kicker = isBreak ? "Đang nghỉ" : focus.paused ? "Đang tạm dừng" : over ? "Làm thêm" : "Đang tập trung";

  return (
    <div className={`immersive${isBreak ? " is-break" : ""}${still ? " is-still" : ""}`} role="dialog" aria-label="Màn tập trung">
      <div className="im-top" data-tauri-drag-region>
        <span className="im-kicker" data-tauri-drag-region>
          <i className={focus.paused ? "" : "live"} />
          {kicker}
        </span>
        <button
          className="im-ghost fade"
          onClick={() => {
            setImmersed(false);
            if (!isBreak) api.pillMode();
          }}
        >
          {isBreak ? "Thu nhỏ" : "Thu thành khung nổi"}
        </button>
      </div>

      <div className="im-center">
        <div className="im-disc">
          <Disc
            kind={isBreak ? "break" : "focus"}
            plannedSecs={focus.planned_secs}
            elapsedSecs={focus.elapsed_secs}
            paused={focus.paused}
            size="100%"
          />
        </div>
        <div className="im-digits">{digits}</div>

        {isBreak ? (
          <>
            <Breath />
            <h1 className="im-step">Đứng dậy, uống nước, nhìn ra xa.</h1>
            {focus.task_title && <p className="im-task">Lát nữa quay lại với: {focus.task_title}</p>}
            <div className="im-actions fade">
              <button className="im-btn calm" onClick={() => s.stop()}>
                Quay lại làm
              </button>
            </div>
          </>
        ) : (
          <>
            <h1 className="im-step">
              {s.step?.title ?? (s.current && s.current.steps.length ? "Xong hết các bước rồi." : s.current?.title ?? focus.task_title) ?? "Phiên tập trung"}
            </h1>
            {s.current && (
              <p className="im-task">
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
              <p className="im-over">
                Hết giờ dự tính. Đang vào guồng thì cứ tiếp, {settings?.nudge_minutes ?? 15} phút nữa nhắc lại.
              </p>
            )}
            <div className="im-actions fade">
              {s.step && (
                <button className="im-btn primary" onClick={() => s.finishStep(s.step!)}>
                  Xong bước này
                </button>
              )}
              {s.current && !s.step && (
                <button className="im-btn primary" onClick={() => s.finishTask(s.current!)}>
                  Xong cả việc
                </button>
              )}
              {over ? (
                <button className="im-btn calm" onClick={() => s.stop(true)}>
                  Nghỉ {s.breakMin} phút
                </button>
              ) : focus.paused ? (
                <button className="im-btn" onClick={s.resume}>
                  Tiếp tục
                </button>
              ) : (
                <button className="im-btn" onClick={s.pause}>
                  Tạm dừng
                </button>
              )}
              <button className="im-btn" onClick={s.addTen}>
                Thêm 10 phút
              </button>
              <button className="im-btn quiet" onClick={() => s.stop()}>
                Kết thúc phiên
              </button>
            </div>
          </>
        )}
      </div>

      {!isBreak && (
        <div className="im-bottom fade">
          <Jot />
          <p className="im-hints">
            <kbd>Space</kbd> tạm dừng hoặc tiếp tục{s.step && <>, <kbd>Enter</kbd> xong bước</>}
          </p>
        </div>
      )}
    </div>
  );
}
