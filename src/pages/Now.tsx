import { useEffect, useState } from "react";
import { api, errText, type TaskTree } from "../api";
import { useApp } from "../App";
import { Disc, clock } from "../components/Disc";
import { LoadError } from "../components/LoadError";
import { typing, useBreakdown, useSession } from "../session";
import { Thinking, addRow, btn, cn, field, fold, linkSmall, seg, segBtn, switchInput, switchLabel } from "../ui";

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

const kicker = "text-muted mb-2";
const actions = "flex gap-2.5 items-center flex-wrap";
// Old `all: unset` buttons also dropped the focus outline offset.
const plainFocus = "focus-visible:outline-offset-0";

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

const nowTop = "flex items-start justify-between gap-5 mb-10";

function TopBar() {
  const { day, bump, toast, go } = useApp();
  if (!day) return <div className={nowTop} />;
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
    <header className={nowTop}>
      <div>
        <p className="font-bold text-mid">{greeting()}</p>
        <p className="text-muted">{dateLine(day.date)}</p>
      </div>
      <div className="flex items-center gap-[22px] text-ink-2">
        {day.plan_total > 0 && (
          <button
            className="inline-flex items-center gap-2 font-semibold text-left rounded-md hover:text-ink focus-visible:outline-offset-[3px]"
            onClick={() => go("tasks")}
            title="Xem kế hoạch hôm nay"
          >
            <span className="inline-flex gap-[3px]" aria-hidden="true">
              {Array.from({ length: Math.min(day.plan_total, 8) }, (_, i) => (
                <i
                  key={i}
                  className={cn(
                    "size-2 rounded-full border-[1.5px] border-muted/70",
                    i < day.plan_done && "bg-calm border-calm",
                  )}
                />
              ))}
            </span>
            Hôm nay xong {day.plan_done}/{day.plan_total} việc
          </button>
        )}
        {day.streak > 0 && (
          <span className="inline-flex items-center gap-1.5 font-semibold" title="Số ngày liên tiếp có tập trung">
            <svg className="size-4 fill-sun" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M8 1.5c.4 2.3 3.8 3.8 3.8 7.4A3.8 3.8 0 0 1 8 12.7a3.8 3.8 0 0 1-3.8-3.8c0-1.7.9-2.6 1.6-3.4.2 1 .8 1.7 1.5 1.9C7 5.6 7.2 3.3 8 1.5Z" />
            </svg>
            {day.streak} ngày liên tiếp
          </span>
        )}
        <label className={switchLabel}>
          <input className={switchInput} type="checkbox" checked={day.bad_day} onChange={(e) => toggle(e.target.checked)} />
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
    <div className="flex items-center gap-1 mb-6" aria-label={`Đã xong ${done} trên ${task.steps.length} bước`}>
      {task.steps.map((s) => (
        <i key={s.id} className={cn("h-1.5 flex-1 max-w-10 rounded-[3px] bg-line", s.done_at && "bg-calm")} />
      ))}
      <span className="ml-2.5 text-small text-muted tabular-nums">
        {done}/{task.steps.length} bước
      </span>
      <button className={cn(linkSmall, "ml-3")} disabled={busy} onClick={redo} title="Giữ các bước đã xong, chia lại phần còn lại">
        {busy ? "Đang chia lại…" : "Chia lại"}
      </button>
    </div>
  );
}

const stepBtn = cn(
  "grid place-items-center size-10 rounded-[10px] bg-raised text-ink-2 shadow-soft border border-line",
  "enabled:hover:text-ink enabled:hover:border-muted disabled:opacity-40 disabled:cursor-default [&_svg]:size-4",
  plainFocus,
);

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
    <div className="flex items-center justify-center gap-3.5 mt-[22px]">
      <button className={stepBtn} onClick={down} disabled={value <= 1} aria-label="Bớt thời gian">
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M3.5 8h9" />
        </svg>
      </button>
      {editing ? (
        <span className="inline-flex items-baseline gap-1.5 text-[54px] font-extrabold tracking-[-0.035em] tabular-nums leading-none">
          <input
            className="w-[2.4em] p-0 text-right border-0 border-b-[3px] border-sun bg-transparent outline-none text-ink"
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
          <small className="text-mid font-semibold tracking-normal text-muted">phút</small>
        </span>
      ) : (
        <button
          className={cn(
            "text-[length:clamp(40px,4.4vw,54px)] font-extrabold tracking-[-0.035em] tabular-nums leading-none",
            "rounded-[10px] py-0.5 px-2 cursor-text hover:bg-ink/6",
            plainFocus,
          )}
          onClick={() => {
            setText(String(value));
            setEditing(true);
          }}
          title="Bấm để gõ số phút"
        >
          {clock(value * 60)}
        </button>
      )}
      <button className={stepBtn} onClick={up} disabled={value >= 240} aria-label="Thêm thời gian">
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M3.5 8h9M8 3.5v9" />
        </svg>
      </button>
    </div>
  );
}

// content-box like the old `all: unset` button: the row reaches 8px past the column.
const pickBtn = cn(
  "flex justify-between gap-3 box-content w-full py-3 px-1 border-t border-line font-semibold text-left",
  "hover:text-sun-strong",
  plainFocus,
);

function PickList({ tasks, onPick }: { tasks: TaskTree[]; onPick: (id: number) => void }) {
  return (
    <ul>
      {tasks.map((t) => {
        const done = t.steps.filter((x) => x.done_at).length;
        return (
          <li key={t.id}>
            <button className={pickBtn} onClick={() => onPick(t.id)}>
              <span>{t.title}</span>
              {t.steps.length > 0 && (
                <span className="text-muted text-small">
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

const nextStep = "flex gap-3.5 items-start bg-raised rounded-[14px] py-4 px-[18px] mb-7 shadow-soft";
const stepNo =
  "flex-none grid place-items-center size-[30px] rounded-full bg-sun text-sun-ink font-extrabold tabular-nums";
const stepTitle = "text-mid font-bold leading-[1.35]";
const pickLabel = "mt-[34px] mb-2 text-muted";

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
        <section className="flex items-center gap-[22px] py-[18px] px-[22px] rounded-[18px] bg-raised shadow-card max-w-[44em]">
          <Disc kind={focus.kind} plannedSecs={focus.planned_secs} elapsedSecs={focus.elapsed_secs} paused={focus.paused} size={88} />
          <div className="flex-1 min-w-0">
            <p className="text-muted mb-0.5">{focus.kind === "break" ? "Đang nghỉ" : "Đang tập trung"}</p>
            <p className="text-mid font-bold">{s.step?.title ?? s.current?.title ?? focus.task_title}</p>
            <p className="text-muted">
              Còn {clock(Math.max(0, focus.planned_secs - focus.elapsed_secs))}
            </p>
          </div>
          <div className="flex flex-col gap-2 flex-1 min-w-0">
            {focus.kind === "focus" && (
              <button className={btn("primary")} onClick={() => api.pillMode()}>
                Thu thành khung nổi
              </button>
            )}
            <button className={focus.kind === "focus" ? btn() : btn("primary")} onClick={() => setImmersed(true)}>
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
        <section className="max-w-[34em] mt-6">
          <h1 className="text-title leading-[1.12] font-extrabold tracking-[-0.03em] mb-2.5 text-balance">Làm gì tiếp?</h1>
          <p className="text-muted">Chọn một việc thôi. Những việc khác cứ để đó.</p>
          <form
            className={cn(addRow, "mt-6")}
            onSubmit={(e) => {
              e.preventDefault();
              s.create(newTitle);
              setNewTitle("");
            }}
          >
            <input
              className={field}
              autoFocus
              value={newTitle}
              placeholder="Gõ việc mới rồi bấm Enter"
              onChange={(e) => setNewTitle(e.target.value)}
              aria-label="Việc cần làm ngay"
            />
            <button className={btn("primary")} type="submit" disabled={!newTitle.trim()}>
              Làm việc này
            </button>
          </form>
          {s.planned.length > 0 && (
            <>
              <p className={pickLabel}>Hoặc chọn trong kế hoạch hôm nay</p>
              <PickList tasks={s.planned} onPick={s.pick} />
            </>
          )}
          {s.unplanned.length > 0 &&
            (s.planned.length > 0 ? (
              <details className={cn(fold, "mt-[30px] [&>summary]:mb-2")}>
                <summary>Việc khác ({s.unplanned.length})</summary>
                <PickList tasks={s.unplanned} onPick={s.pick} />
              </details>
            ) : (
              <>
                <p className={pickLabel}>Hoặc chọn một việc đã có</p>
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
      <section
        className={cn(
          "[--disc:clamp(220px,min(28vw,44vh),320px)] grid grid-cols-[minmax(0,1fr)_auto] gap-[clamp(28px,4vw,56px)] items-center",
          "max-[760px]:grid-cols-1 max-[760px]:gap-7",
        )}
      >
        <div className="min-w-0 max-w-[32em]">
          <p className={kicker}>Việc tiếp theo</p>
          <h1 className="text-[length:clamp(28px,2.9vw,38px)] leading-[1.12] font-extrabold tracking-[-0.03em] mb-4 text-balance">
            {cur.title}
          </h1>
          <Progress task={cur} redo={() => ai.split(cur.id, true)} busy={ai.busy === cur.id} />

          {s.step ? (
            <div className={nextStep}>
              <span className={stepNo} aria-hidden="true">
                {s.doneSteps + 1}
              </span>
              <div>
                <p className="text-small text-muted">Bước tiếp theo</p>
                <p className={stepTitle}>{s.step.title}</p>
                {s.step.minutes && <p className="text-small text-muted">Khoảng {s.step.minutes} phút</p>}
              </div>
            </div>
          ) : cur.steps.length > 0 ? (
            <div className={nextStep}>
              <span className={cn(stepNo, "bg-calm text-white")} aria-hidden="true">
                <svg className="size-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3.5 8.5l3 3 6-7" />
                </svg>
              </span>
              <div>
                <p className={stepTitle}>Xong hết các bước rồi.</p>
                <button className={cn(btn("calm"), "mt-2")} onClick={() => s.finishTask(cur)}>
                  Đánh dấu xong cả việc
                </button>
              </div>
            </div>
          ) : (
            <div className={cn(nextStep, "bg-transparent border-[1.5px] border-dashed border-line shadow-none")}>
              <div>
                <p className={stepTitle}>Thấy khó bắt đầu?</p>
                <p className="text-small text-muted">Chia thành vài bước nhỏ, bước đầu chỉ mất vài phút. Hoặc cứ bắt đầu luôn.</p>
                <button className={cn(btn(), "mt-2.5")} disabled={ai.busy !== null} onClick={() => ai.split(cur.id)}>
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
            <div className="bg-calm-wash rounded-[14px] py-3.5 px-[18px] mb-[26px]">
              <p>
                <strong>Phiên vừa xong{lastSession > 0 ? `: ${lastSession} phút` : ""}.</strong> Nghỉ ngắn rồi làm tiếp sẽ giữ
                sức lâu hơn.
              </p>
              <div className={cn(actions, "mt-2.5")}>
                <button className={btn("calm")} onClick={() => s.stop(true)}>
                  Nghỉ {s.breakMin} phút
                </button>
                <button className={btn("ghost")} onClick={() => setLastSession(null)}>
                  Bỏ qua
                </button>
              </div>
            </div>
          )}

          <div className="flex items-center gap-2.5 mb-[22px]">
            <div className={seg} role="radiogroup" aria-label="Thời lượng phiên, phút">
              {options.map((m) => (
                <button key={m} className={cn(segBtn, "box-content")} role="radio" aria-checked={m === chosen} onClick={() => setChosen(m)}>
                  {m}
                </button>
              ))}
            </div>
            <span className="text-muted">phút</span>
          </div>
          <div className={actions}>
            <button className={btn("primary", "big")} onClick={() => s.start(chosen)}>
              Bắt đầu tập trung
              <kbd className="bg-white/35 border-[rgb(42_28_0/0.18)] text-sun-ink font-semibold">Space</kbd>
            </button>
            {cur.steps.length === 0 && (
              <button className={btn()} onClick={() => s.finishTask(cur)}>
                Xong rồi
              </button>
            )}
            <button className={btn("ghost")} onClick={() => s.pick(null)}>
              Đổi việc
            </button>
          </div>
        </div>
        <div className="text-center max-[760px]:-order-1">
          {/* Inline on the baseline like before preflight: text-center centres it, the line box adds its gap. */}
          <Disc
            kind="focus"
            plannedSecs={chosen * 60}
            elapsedSecs={0}
            onPick={setChosen}
            size="100%"
            className="inline align-baseline size-(--disc) [filter:drop-shadow(0_22px_30px_rgb(25_29_44/0.13))_drop-shadow(0_2px_4px_rgb(25_29_44/0.08))]"
          />
          <MinuteStepper value={chosen} onChange={setChosen} />
          <div className="text-muted mt-2">
            {day.bad_day ? "ngày khó thì làm ít thôi" : "kéo quanh đĩa hoặc bấm vào số để chỉnh"}
          </div>
        </div>
      </section>
    </>
  );
}
