import { useEffect, useState } from "react";
import { api, errText, type TaskTree } from "../api";
import { useApp } from "../App";
import { Disc, clock } from "../components/Disc";
import { LoadError } from "../components/LoadError";
import { typing, useBreakdown, useSession } from "../session";

const MINUTES_KEY = "mv-last-minutes";
function lastMinutes(): number | null {
  try {
    const n = Number(localStorage.getItem(MINUTES_KEY));
    return n >= 1 && n <= 240 ? n : null;
  } catch {
    return null;
  }
}
function rememberMinutes(n: number) {
  try {
    localStorage.setItem(MINUTES_KEY, String(n));
  } catch {
    /* fine: it is only a convenience */
  }
}


const Thinking = () => (
  <span className="thinking" aria-hidden="true">
    <i />
    <i />
    <i />
  </span>
);

const WEEKDAYS = ["Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];

function dateLine(iso: string): string {
  const d = new Date(`${iso}T12:00:00`);
  return `${WEEKDAYS[d.getDay()]}, ${d.getDate()} tháng ${d.getMonth() + 1}`;
}

function greeting(): string {
  const h = new Date().getHours();
  if (h < 5) return "Khuya rồi, làm một chút thôi nhé";
  if (h < 11) return "Chào buổi sáng";
  if (h < 14) return "Buổi trưa";
  if (h < 18) return "Chào buổi chiều";
  return "Buổi tối";
}

function TopBar() {
  const { day, bump, toast, go } = useApp();
  if (!day) return <div className="now-top" />;
  const toggle = async (on: boolean) => {
    try {
      await api.setBadDay(on);
      bump();
      if (on) toast("Hôm nay chỉ cần một phiên 10 phút. Vậy là đủ.");
    } catch (e) {
      toast(errText(e));
    }
  };
  return (
    <header className="now-top">
      <div>
        <p className="hello">{greeting()}</p>
        <p className="date">{dateLine(day.date)}</p>
      </div>
      <div className="now-top-right">
        {day.plan_total > 0 && (
          <button className="plan-chip" onClick={() => go("tasks")} title="Xem kế hoạch hôm nay">
            <span className="plan-dots" aria-hidden="true">
              {Array.from({ length: Math.min(day.plan_total, 8) }, (_, i) => (
                <i key={i} className={i < day.plan_done ? "on" : ""} />
              ))}
            </span>
            Hôm nay xong {day.plan_done}/{day.plan_total} việc
          </button>
        )}
        {day.streak > 0 && (
          <span className="streak" title="Số ngày liên tiếp có tập trung">
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M8 1.5c.4 2.3 3.8 3.8 3.8 7.4A3.8 3.8 0 0 1 8 12.7a3.8 3.8 0 0 1-3.8-3.8c0-1.7.9-2.6 1.6-3.4.2 1 .8 1.7 1.5 1.9C7 5.6 7.2 3.3 8 1.5Z" />
            </svg>
            {day.streak} ngày liên tiếp
          </span>
        )}
        <label className="switch">
          <input type="checkbox" checked={day.bad_day} onChange={(e) => toggle(e.target.checked)} />
          Hôm nay khó khăn
        </label>
      </div>
    </header>
  );
}

function Progress({ task, redo, busy }: { task: TaskTree; redo: () => void; busy: boolean }) {
  if (task.steps.length === 0) return null;
  const done = task.steps.filter((s) => s.done_at).length;
  return (
    <div className="progress" aria-label={`Đã xong ${done} trên ${task.steps.length} bước`}>
      {task.steps.map((s) => (
        <i key={s.id} className={s.done_at ? "on" : ""} />
      ))}
      <span>
        {done}/{task.steps.length} bước
      </span>
      <button className="link small" disabled={busy} onClick={redo} title="Giữ các bước đã xong, chia lại phần còn lại">
        {busy ? "Đang chia lại…" : "Chia lại"}
      </button>
    </div>
  );
}

/** "− 25:00 +" with the number editable on click. Steps snap to 5 minutes. */
function MinuteStepper({ value, onChange }: { value: number; onChange: (m: number) => void }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const down = () => onChange(value <= 5 ? value - 1 : Math.ceil(value / 5) * 5 - 5);
  const up = () => onChange(value < 5 ? value + 1 : Math.floor(value / 5) * 5 + 5);
  const commit = () => {
    const n = parseInt(text, 10);
    if (Number.isFinite(n) && n > 0) onChange(n);
    setEditing(false);
  };
  return (
    <div className="stepper">
      <button className="step-btn" onClick={down} disabled={value <= 1} aria-label="Bớt thời gian">
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M3.5 8h9" />
        </svg>
      </button>
      {editing ? (
        <span className="digits edit">
          <input
            autoFocus
            inputMode="numeric"
            value={text}
            onChange={(e) => setText(e.target.value.replace(/\D/g, "").slice(0, 3))}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === "Enter") commit();
              if (e.key === "Escape") setEditing(false);
            }}
            aria-label="Số phút"
          />
          <small>phút</small>
        </span>
      ) : (
        <button
          className="digits"
          onClick={() => {
            setText(String(value));
            setEditing(true);
          }}
          title="Bấm để gõ số phút"
        >
          {clock(value * 60)}
        </button>
      )}
      <button className="step-btn" onClick={up} disabled={value >= 240} aria-label="Thêm thời gian">
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M3.5 8h9M8 3.5v9" />
        </svg>
      </button>
    </div>
  );
}

function PickList({ tasks, onPick }: { tasks: TaskTree[]; onPick: (id: number) => void }) {
  return (
    <ul className="pick-list">
      {tasks.map((t) => {
        const done = t.steps.filter((x) => x.done_at).length;
        return (
          <li key={t.id}>
            <button onClick={() => onPick(t.id)}>
              <span>{t.title}</span>
              {t.steps.length > 0 && (
                <span className="muted small">
                  {done}/{t.steps.length} bước
                </span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function NowPage() {
  const { focus, day, lastSession, setLastSession, setImmersed, settings, bump } = useApp();
  const s = useSession();
  const ai = useBreakdown();
  const [minutes, setMinutes] = useState<number | null>(lastMinutes);
  const [newTitle, setNewTitle] = useState("");

  // A hard day suggests its own short session; otherwise keep what you used last.
  const chosen = (day?.bad_day ? null : minutes) ?? day?.focus_minutes ?? 25;
  const canStart = !!s.current && !focus.kind;

  // Space starts the session from anywhere on the page.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Space" && canStart && !typing(e)) {
        e.preventDefault();
        s.start(chosen);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!s.loaded || !day) return s.loadError ? <LoadError text={s.loadError} retry={bump} /> : null;

  const options = settings?.quick_minutes ?? [10, 15, 25, 45];
  const setChosen = (m: number) => {
    const n = Math.min(240, Math.max(1, Math.round(m)));
    setMinutes(n);
    rememberMinutes(n);
  };

  // -- a session runs while the immersive screen is minimised ------------
  if (focus.kind) {
    return (
      <>
        <TopBar />
        <section className="running">
          <Disc kind={focus.kind} plannedSecs={focus.planned_secs} elapsedSecs={focus.elapsed_secs} paused={focus.paused} size={88} />
          <div>
            <p className="kicker">{focus.kind === "break" ? "Đang nghỉ" : "Đang tập trung"}</p>
            <p className="running-title">{s.step?.title ?? s.current?.title ?? focus.task_title}</p>
            <p className="muted">
              Còn {clock(Math.max(0, focus.planned_secs - focus.elapsed_secs))}
            </p>
          </div>
          <div className="running-actions">
            {focus.kind === "focus" && (
              <button className="btn primary" onClick={() => api.pillMode()}>
                Thu thành khung nổi
              </button>
            )}
            <button className={focus.kind === "focus" ? "btn" : "btn primary"} onClick={() => setImmersed(true)}>
              Mở toàn cửa sổ
            </button>
          </div>
        </section>
      </>
    );
  }

  // -- nothing chosen yet -------------------------------------------------
  if (!s.current) {
    return (
      <>
        <TopBar />
        <section className="empty-now">
          <h1>Làm gì tiếp?</h1>
          <p className="muted">Chọn một việc thôi. Những việc khác cứ để đó.</p>
          <form
            className="big-input add-row"
            onSubmit={(e) => {
              e.preventDefault();
              s.create(newTitle);
              setNewTitle("");
            }}
          >
            <input
              className="field"
              autoFocus
              value={newTitle}
              placeholder="Gõ việc mới rồi bấm Enter"
              onChange={(e) => setNewTitle(e.target.value)}
              aria-label="Việc cần làm ngay"
            />
            <button className="btn primary" type="submit" disabled={!newTitle.trim()}>
              Làm việc này
            </button>
          </form>
          {s.planned.length > 0 && (
            <>
              <p className="pick-label">Hoặc chọn trong kế hoạch hôm nay</p>
              <PickList tasks={s.planned} onPick={s.pick} />
            </>
          )}
          {s.unplanned.length > 0 &&
            (s.planned.length > 0 ? (
              <details className="fold pick-fold">
                <summary>Việc khác ({s.unplanned.length})</summary>
                <PickList tasks={s.unplanned} onPick={s.pick} />
              </details>
            ) : (
              <>
                <p className="pick-label">Hoặc chọn một việc đã có</p>
                <PickList tasks={s.unplanned.slice(0, 5)} onPick={s.pick} />
              </>
            ))}
        </section>
      </>
    );
  }

  // -- ready to start ------------------------------------------------------
  const cur = s.current;
  return (
    <>
      <TopBar />
      <section className="now">
        <div className="now-text">
          <p className="kicker">Việc tiếp theo</p>
          <h1 className="task-title">{cur.title}</h1>
          <Progress task={cur} redo={() => ai.split(cur.id, true)} busy={ai.busy === cur.id} />

          {s.step ? (
            <div className="next-step">
              <span className="step-no" aria-hidden="true">
                {s.doneSteps + 1}
              </span>
              <div>
                <p className="small muted">Bước tiếp theo</p>
                <p className="step-title">{s.step.title}</p>
                {s.step.minutes && <p className="small muted">Khoảng {s.step.minutes} phút</p>}
              </div>
            </div>
          ) : cur.steps.length > 0 ? (
            <div className="next-step all-done">
              <span className="step-no" aria-hidden="true">
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3.5 8.5l3 3 6-7" />
                </svg>
              </span>
              <div>
                <p className="step-title">Xong hết các bước rồi.</p>
                <button className="btn calm" style={{ marginTop: 8 }} onClick={() => s.finishTask(cur)}>
                  Đánh dấu xong cả việc
                </button>
              </div>
            </div>
          ) : (
            <div className="next-step hint">
              <div>
                <p className="step-title">Thấy khó bắt đầu?</p>
                <p className="small muted">Chia thành vài bước nhỏ, bước đầu chỉ mất vài phút. Hoặc cứ bắt đầu luôn.</p>
                <button className="btn" style={{ marginTop: 10 }} disabled={ai.busy !== null} onClick={() => ai.split(cur.id)}>
                  {ai.busy === cur.id ? (
                    <>
                      <Thinking />
                      Đang chia nhỏ
                    </>
                  ) : (
                    <>
                      Chia nhỏ bằng AI
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {lastSession !== null && (
            <div className="after-note">
              <p>
                <strong>Phiên vừa xong{lastSession > 0 ? `: ${lastSession} phút` : ""}.</strong> Nghỉ ngắn rồi làm tiếp sẽ giữ
                sức lâu hơn.
              </p>
              <div className="actions">
                <button className="btn calm" onClick={() => s.stop(true)}>
                  Nghỉ {s.breakMin} phút
                </button>
                <button className="btn ghost" onClick={() => setLastSession(null)}>
                  Bỏ qua
                </button>
              </div>
            </div>
          )}

          <div className="seg-row">
            <div className="seg" role="radiogroup" aria-label="Thời lượng phiên, phút">
              {options.map((m) => (
                <button key={m} role="radio" aria-checked={m === chosen} onClick={() => setChosen(m)}>
                  {m}
                </button>
              ))}
            </div>
            <span className="muted">phút</span>
          </div>
          <div className="actions">
            <button className="btn primary big" onClick={() => s.start(chosen)}>
              Bắt đầu tập trung
              <kbd className="on-sun">Space</kbd>
            </button>
            {cur.steps.length === 0 && (
              <button className="btn" onClick={() => s.finishTask(cur)}>
                Xong rồi
              </button>
            )}
            <button className="btn ghost" onClick={() => s.pick(null)}>
              Đổi việc
            </button>
          </div>
        </div>
        <div className="dish">
          <Disc kind="focus" plannedSecs={chosen * 60} elapsedSecs={0} onPick={setChosen} size="100%" />
          <MinuteStepper value={chosen} onChange={setChosen} />
          <div className="caption">
            {day.bad_day ? "ngày khó thì làm ít thôi" : "kéo quanh đĩa hoặc bấm vào số để chỉnh"}
          </div>
        </div>
      </section>
    </>
  );
}
