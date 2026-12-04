import { useEffect, useState, type ReactNode } from "react";
import { AutoText } from "../components/AutoText";
import { LoadError } from "../components/LoadError";
import { useLoad, useOnce } from "../hooks";
import {
  EVERY_DAY,
  WEEKDAYS_SHORT,
  api,
  errText,
  repeatLabel,
  todayIso,
  tree,
  type Task,
  type TaskTree,
} from "../api";
import { useApp } from "../App";
import { useBreakdown } from "../session";
import { Thinking, addRow, btn, check, cn, field, fold, iconBtn, linkSmall, mark, pageHead, pageTitle, seg, segBtn } from "../ui";

const muted = "text-muted text-small";
const row = "flex flex-wrap items-center gap-2.5";
const focusShadow = "outline-none focus:shadow-[0_0_0_2px_var(--color-focus-ring)]";

const Up = () => (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 10l4-4 4 4" />
  </svg>
);
const Down = () => (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 6l4 4 4-4" />
  </svg>
);
const Cross = () => (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
    <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />
  </svg>
);

const Sun = () => (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
    <circle cx="8" cy="8" r="2.8" />
    <path d="M8 1.6v1.6M8 12.8v1.6M1.6 8h1.6M12.8 8h1.6M3.5 3.5l1.1 1.1M11.4 11.4l1.1 1.1M3.5 12.5l1.1-1.1M11.4 4.6l1.1-1.1" />
  </svg>
);
const Sparkle = () => (
  <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
    <path d="M10 1.5l1.7 5 5 1.8-5 1.7-1.7 5-1.8-5-5-1.7 5-1.8zM16 12.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z" />
  </svg>
);
const Repeat = () => (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <path d="M2.5 7.5V7a3 3 0 0 1 3-3h7.5M11 1.8L13.2 4 11 6.2M13.5 8.5V9a3 3 0 0 1-3 3H3M5 14.2L2.8 12 5 9.8" />
  </svg>
);

/** Seven weekday toggles, Monday first. */
function RepeatPicker({ mask, onChange }: { mask: number; onChange: (m: number) => void }) {
  return (
    <div className={cn(seg, "gap-0.5")} role="group" aria-label="Lặp lại vào các ngày">
      {WEEKDAYS_SHORT.map((d, i) => (
        <button
          key={d}
          className={cn(
            segBtn,
            "min-w-9 h-9 px-1.5 font-sans text-base font-semibold text-muted aria-pressed:text-ink aria-pressed:shadow-[inset_0_0_0_1.5px_var(--color-ink)]",
          )}
          aria-pressed={!!(mask & (1 << i))} onClick={() => onChange(mask ^ (1 << i))}>
          {d}
        </button>
      ))}
    </div>
  );
}

const taskList = "grid gap-0.5";
// The right-hand page of the open notebook: a fold down its left edge.
const detail =
  "relative min-h-[300px] pl-[clamp(24px,3vw,40px)] py-1 border-l-[1.5px] border-line " +
  "before:content-[''] before:absolute before:inset-y-0 before:left-0 before:w-7 before:pointer-events-none " +
  "before:bg-[linear-gradient(to_right,rgb(0_0_0/0.05),transparent)]";
const repeatPanel = "grid justify-items-start gap-2.5 mt-4 mb-[22px]";
const repeatLine = "flex flex-wrap items-center gap-x-3.5 gap-y-2";
const repeatLabelCls = "text-ink-2 font-semibold";

function minutesOf(v: string): number | null {
  const n = parseInt(v, 10);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 240) : null;
}

function StepRow({ step, template = false, onChange }: { step: Task; template?: boolean; onChange: () => void }) {
  const { celebrate, toast } = useApp();
  const [title, setTitle] = useState(step.title);
  const [mins, setMins] = useState(step.minutes ? String(step.minutes) : "");
  useEffect(() => {
    setTitle(step.title);
    setMins(step.minutes ? String(step.minutes) : "");
  }, [step.title, step.minutes]);

  const attempt = async (f: () => Promise<unknown>) => {
    try {
      await f();
      onChange();
    } catch (e) {
      toast(errText(e));
    }
  };
  // Buttons run one at a time; saving an edit (on blur) is never held back by them.
  const once = useOnce();
  const act = (f: () => Promise<unknown>) => () => once(() => attempt(f));
  const save = () => {
    const m = minutesOf(mins);
    if (title.trim() === step.title && m === step.minutes) return;
    if (!title.trim()) return setTitle(step.title);
    attempt(() => api.updateTask(step.id, title, m));
  };
  const toggle = (done: boolean) =>
    once(() => attempt(async () => {
      const p = await api.setDone(step.id, done);
      if (p > 0) celebrate(p);
    }));

  const deleteWithUndo = () =>
    once(() =>
      attempt(async () => {
        const snapshot = { title: step.title, parentId: step.parent_id, minutes: step.minutes, done: !!step.done_at };
        await api.deleteTask(step.id);
        toast("Đã xoá bước.", false, {
          label: "Hoàn tác",
          run: async () => {
            try {
              const restored = await api.addTask(snapshot.title, snapshot.parentId, snapshot.minutes);
              if (snapshot.done) await api.setDone(restored.id, true);
              onChange();
            } catch (e) {
              toast(errText(e));
            }
          },
        });
      }),
    );

  return (
    <li className="group relative flex items-start gap-3 py-[9px] border-b border-line">
      {template ? (
        <span
          className="flex-none grid place-items-center size-[18px] mt-[3px] after:content-[''] after:size-1.5 after:rounded-full after:bg-ink/55"
          aria-hidden="true"
        />
      ) : (
        <input
          type="checkbox"
          className={cn(check, "mt-[3px]")}
          checked={!!step.done_at}
          onChange={(e) => toggle(e.target.checked)}
          aria-label={`Xong: ${step.title}`}
        />
      )}
      <AutoText
        className={cn(
          "flex-1 min-w-0 leading-[1.45] rounded-[5px] px-1 py-0.5",
          focusShadow,
          !!step.done_at && "text-muted line-through",
        )}
        value={title} onChange={setTitle} onCommit={save} label="Tên bước" />
      <input
        className={cn(
          "box-content w-[3.4em] mt-[3px] px-1 py-0.5 rounded-[5px] text-right text-small text-muted tabular-nums focus:text-ink",
          focusShadow,
        )}
        value={mins}
        placeholder="phút"
        inputMode="numeric"
        onChange={(e) => setMins(e.target.value.replace(/\D/g, ""))}
        onBlur={save}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        aria-label="Số phút"
      />
      {/* Move and delete appear over the row on hover, so they take no width
          from the step name the rest of the time. */}
      <span className="absolute right-0 top-1/2 -translate-y-1/2 flex pl-7 bg-[linear-gradient(to_right,transparent,var(--color-ground)_26px)] opacity-40 transition-opacity duration-[120ms] group-hover:opacity-100 group-focus-within:opacity-100">
        <button className={iconBtn} title="Lên" aria-label="Chuyển lên" onClick={act(() => api.moveTask(step.id, -1))}>
          <Up />
        </button>
        <button className={iconBtn} title="Xuống" aria-label="Chuyển xuống" onClick={act(() => api.moveTask(step.id, 1))}>
          <Down />
        </button>
        <button className={iconBtn} title="Xoá bước" aria-label="Xoá bước" onClick={deleteWithUndo}>
          <Cross />
        </button>
      </span>
    </li>
  );
}

type DetailProps = {
  task: TaskTree;
  isCurrent: boolean;
  /** For a repeating task: today's copy. For a copy: its template. */
  related: TaskTree | null;
  onChange: () => void;
};

function Detail({ task, isCurrent, related, onChange }: DetailProps) {
  const { go, toast, setSelected } = useApp();
  const ai = useBreakdown();
  const [title, setTitle] = useState(task.title);
  const [newStep, setNewStep] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [repeatDraft, setRepeatDraft] = useState<number | null>(null);
  useEffect(() => {
    setTitle(task.title);
    setConfirmDelete(false);
    setRepeatDraft(null);
  }, [task.id, task.title]);

  const template = task.repeat !== null;
  const copy = task.origin_id !== null;
  const planned = task.plan_date === todayIso();
  const open = !task.done_at;

  const attempt = async (f: () => Promise<unknown>) => {
    try {
      await f();
      onChange();
    } catch (e) {
      toast(errText(e));
    }
  };
  // Buttons run one at a time; saving an edit (on blur) is never held back by them.
  const once = useOnce();
  const act = (f: () => Promise<unknown>) => once(() => attempt(f));
  const saveTitle = async () => {
    if (!title.trim()) return setTitle(task.title);
    if (title.trim() !== task.title) attempt(() => api.updateTask(task.id, title, task.minutes));
  };
  const addStep = async () => {
    const t = newStep;
    if (!t.trim()) return;
    setNewStep(""); // clear first so a second Enter has nothing to add
    try {
      await api.addTask(t, task.id, null);
      onChange();
    } catch (e) {
      setNewStep(t);
      toast(errText(e));
    }
  };
  const doNow = () =>
    act(async () => {
      await api.setCurrentTask(task.id);
      go("now");
    });
  const setRepeat = (mask: number) => {
    if (!(mask & EVERY_DAY)) return toast("Chọn ít nhất một ngày trong tuần.");
    act(() => api.setRepeat(task.id, mask));
  };
  const remove = () =>
    act(async () => {
      await api.deleteTask(task.id);
      setSelected(null);
    });

  const total = task.steps.filter((s) => !s.done_at).reduce((n, s) => n + (s.minutes ?? 0), 0);
  const splitting = ai.busy === task.id;

  return (
    <section className={detail} aria-label="Chi tiết việc">
      {copy && (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1.5 mb-2.5 text-muted text-small [&_svg]:size-3.5 [&_svg]:text-ink-2">
          <Repeat />
          Việc lặp lại, bản của hôm nay.
          {related && (
            <button className={linkSmall} onClick={() => setSelected(related.id)}>
              Sửa việc gốc
            </button>
          )}
        </p>
      )}
      <AutoText
        className={cn(
          "text-[32px] font-semibold tracking-[-0.01em] leading-[1.2] rounded-[3px]",
          focusShadow,
        )}
        value={title} onChange={setTitle} onCommit={saveTitle} label="Tên việc" />

      {template ? (
        <div className={repeatPanel}>
          <div className={repeatLine}>
            <RepeatPicker mask={task.repeat!} onChange={setRepeat} />
            <span className={repeatLabelCls}>{repeatLabel(task.repeat!)}</span>
          </div>
          <p className={cn(muted, "max-w-[60ch]")}>Vào những ngày này, việc tự có trong Hôm nay. Bỏ lỡ thì thôi, không dồn lại.</p>
        </div>
      ) : (
        open && (
          <div className="flex flex-wrap items-center gap-2 mt-4 mb-[22px]">
            <button className={btn("primary")} onClick={doNow}>
              {isCurrent ? "Mở ở Bây giờ" : "Làm việc này ngay"}
            </button>
            {total > 0 && <span className={muted}>Khoảng {total} phút</span>}
          </div>
        )
      )}

      {task.steps.length > 0 && (
        <ul className="mb-2.5">
          {task.steps.map((s) => (
            <StepRow key={s.id} step={s} template={template} onChange={onChange} />
          ))}
        </ul>
      )}
      {open && task.steps.length > 0 && (
        <div className="flex flex-wrap gap-1 -mt-1 mb-2.5">
          <button className={btn("ghost")} disabled={ai.busy !== null} onClick={() => ai.split(task.id, true)}>
            {splitting ? (
              <>
                <Thinking />
                Đang chia lại
              </>
            ) : (
              <>
                <Sparkle />
                Chia lại bằng AI
              </>
            )}
          </button>
          <button className={btn("ghost")} disabled={ai.busy !== null} onClick={() => ai.clearAll(task.id)}>
            Xoá hết bước
          </button>
        </div>
      )}
      {open && (
        <div className={addRow}>
          <input
            className={field}
            value={newStep}
            placeholder={task.steps.length ? "Thêm bước" : "Thêm bước nhỏ, hoặc để AI chia giúp"}
            onChange={(e) => setNewStep(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && addStep()}
          />
          {task.steps.length > 0 || newStep.trim() ? (
            <button className={btn()} disabled={!newStep.trim()} onClick={addStep}>
              Thêm bước
            </button>
          ) : (
            <button className={btn()} disabled={ai.busy !== null} onClick={() => ai.split(task.id)}>
              {splitting ? (
                <>
                  <Thinking />
                  Đang chia
                </>
              ) : (
                <>
                  <Sparkle />
                  Chia nhỏ bằng AI
                </>
              )}
            </button>
          )}
        </div>
      )}

      {repeatDraft !== null && (
        <div className={cn(repeatPanel, "mt-[26px] mb-0 p-[18px] border border-dashed border-line rounded-lg bg-raised")}>
          <p className="max-w-[60ch]">Lặp lại vào</p>
          <div className={repeatLine}>
            <RepeatPicker mask={repeatDraft} onChange={setRepeatDraft} />
            <span className={repeatLabelCls}>{repeatDraft ? repeatLabel(repeatDraft) : "Chưa chọn ngày"}</span>
          </div>
          <p className={cn(muted, "max-w-[60ch]")}>Vào những ngày này, việc tự có trong Hôm nay, kèm đủ các bước.</p>
          <div className={row}>
            <button className={btn("primary")} disabled={!repeatDraft} onClick={() => setRepeat(repeatDraft)}>
              Lặp lại
            </button>
            <button className={btn("ghost")} onClick={() => setRepeatDraft(null)}>
              Huỷ
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2 mt-[30px]">
        {confirmDelete ? (
          <span className={row}>
            <span className="text-small">
              {template
                ? "Xoá việc lặp lại này? Bản của hôm nay vẫn được giữ."
                : copy && open
                  ? "Bỏ bản của hôm nay? Lần lặp sau vẫn có như thường."
                  : "Xoá việc này và mọi bước của nó?"}
            </span>
            <button className={btn("danger")} onClick={remove}>
              {copy && open ? "Bỏ qua" : "Xoá hẳn"}
            </button>
            <button className={btn("ghost")} onClick={() => setConfirmDelete(false)}>
              Giữ lại
            </button>
          </span>
        ) : (
          <>
            {!template && !copy && open && (
              <button className={btn("ghost")} onClick={() => act(() => api.setPlan(task.id, !planned))}>
                <Sun />
                {planned ? "Để sau" : "Đưa vào hôm nay"}
              </button>
            )}
            {!template && !copy && open && repeatDraft === null && (
              <button className={btn("ghost")} onClick={() => setRepeatDraft(EVERY_DAY)}>
                <Repeat />
                Lặp lại
              </button>
            )}
            <button className={btn("ghost", "danger")} onClick={() => setConfirmDelete(true)}>
              {copy && open ? "Bỏ qua hôm nay" : "Xoá"}
            </button>
          </>
        )}
      </div>
    </section>
  );
}

type ItemProps = {
  t: TaskTree;
  selected: boolean;
  current: boolean;
  onPick: () => void;
  onChange: () => void;
};

function TaskItem({ t, selected, current, onPick, onChange }: ItemProps) {
  const { celebrate, toast } = useApp();
  const done = t.steps.filter((s) => s.done_at).length;
  const template = t.repeat !== null;
  const planned = t.plan_date === todayIso();
  const once = useOnce();

  const act = (f: () => Promise<unknown>) =>
    once(async () => {
      try {
        await f();
        onChange();
      } catch (e) {
        toast(errText(e));
      }
    });

  return (
    <li
      className={cn(
        "group flex items-center gap-3 pl-3 pr-1 rounded-lg",
        selected ? "bg-calm-wash/75 shadow-[inset_3px_0_0_var(--color-sun)]" : "hover:bg-calm-wash/40",
      )}
      aria-current={selected ? "true" : undefined}
    >
      {template ? (
        <span className="flex-none grid place-items-center size-[18px] text-ink-2 [&_svg]:size-4" aria-hidden="true">
          <Repeat />
        </span>
      ) : (
        <input
          type="checkbox"
          className={check}
          checked={!!t.done_at}
          onChange={(e) =>
            act(async () => {
              const p = await api.setDone(t.id, e.target.checked);
              if (p > 0) celebrate(p, true);
            })
          }
          aria-label={`Xong: ${t.title}`}
        />
      )}
      <button
        className="flex-1 min-w-0 grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-2 gap-y-0.5 py-[11px] rounded-md text-left"
        onClick={onPick}
      >
        <span className={cn("font-semibold truncate", !!t.done_at && "text-muted line-through font-normal")} title={t.title}>
          {t.title}
        </span>
        {t.origin_id !== null && (
          <span className="inline-grid text-muted [&_svg]:size-[13px]" title="Việc lặp lại">
            <Repeat />
          </span>
        )}
        {t.steps.length > 0 && !template && (
          <span className={cn(muted, "tabular-nums")}>
            {done}/{t.steps.length}
          </span>
        )}
        {template && <span className={cn(muted, "col-span-full")}>{repeatLabel(t.repeat!)}</span>}
        {current && (
          <span className="col-span-full justify-self-start text-small">
            <span className={mark}>Việc chính hiện tại</span>
          </span>
        )}
      </button>
      {!template && t.origin_id === null && !t.done_at && (
        <button
          className={cn(
            iconBtn,
            "flex-none opacity-40 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100",
            planned && "opacity-100 text-ink",
          )}
          aria-pressed={planned}
          title={planned ? "Bỏ khỏi hôm nay" : "Đưa vào hôm nay"}
          aria-label={planned ? `Bỏ "${t.title}" khỏi hôm nay` : `Đưa "${t.title}" vào hôm nay`}
          onClick={() => act(() => api.setPlan(t.id, !planned))}
        >
          <Sun />
        </button>
      )}
    </li>
  );
}

function Fold({ title, count, open, children }: { title: string; count: number; open?: boolean; children: ReactNode }) {
  if (count === 0) return null;
  return (
    <details className={fold} open={open || undefined}>
      <summary className="px-3 py-2 font-semibold">
        {title}
        <span className="ml-auto text-small font-normal tabular-nums">{count}</span>
      </summary>
      <ul className={cn(taskList, "mb-2")}>{children}</ul>
    </details>
  );
}

export function TasksPage() {
  const { version, bump, selected, setSelected, day, toast } = useApp();
  const { data: tasks, error: loadError } = useLoad(() => api.listTasks(), [version]);
  const [title, setTitle] = useState("");
  const [query, setQuery] = useState("");
  const once = useOnce();

  const d0 = todayIso();
  const q = query.trim().toLowerCase();
  const matches = (t: TaskTree) =>
    !q || t.title.toLowerCase().includes(q) || t.steps.some((s) => s.title.toLowerCase().includes(q));
  const trees = tree(tasks ?? []);
  const filtered = trees.filter(matches);
  const templates = filtered.filter((t) => t.repeat !== null);
  const work = filtered.filter((t) => t.repeat === null);
  const todayAll = work.filter((t) => t.plan_date === d0);
  const todayOpen = todayAll.filter((t) => !t.done_at);
  const todayDone = todayAll.filter((t) => t.done_at);
  const later = work.filter((t) => !t.done_at && t.plan_date !== d0);
  const done = work.filter((t) => t.done_at && t.plan_date !== d0 && t.origin_id === null);
  const sel = trees.find((t) => t.id === selected) ?? todayOpen[0] ?? later[0] ?? null;
  const related = sel
    ? sel.repeat !== null
      ? (trees.find((t) => t.origin_id === sel.id && t.plan_date === d0) ?? null)
      : sel.origin_id !== null
        ? (trees.find((t) => t.id === sel.origin_id) ?? null)
        : null
    : null;

  const add = async () => {
    const text = title;
    if (!text.trim()) return;
    setTitle(""); // clear first so a second Enter has nothing to add
    try {
      const t = await api.addTask(text, null, null, true);
      setSelected(t.id);
      bump();
    } catch (e) {
      setTitle(text);
      toast(errText(e));
    }
  };
  const pullLeftovers = () =>
    once(async () => {
      try {
        const n = await api.planLeftovers();
        toast(`Đã đưa ${n} việc vào hôm nay.`);
        bump();
      } catch (e) {
        toast(errText(e));
      }
    });

  if (!tasks) {
    return (
      <>
        <div className={pageHead}>
          <h1 className={pageTitle}>Việc</h1>
        </div>
        {loadError && <LoadError text={loadError} retry={bump} />}
      </>
    );
  }

  const item = (t: TaskTree) => (
    <TaskItem
      key={t.id}
      t={t}
      selected={sel?.id === t.id}
      current={day?.current_task_id === t.id}
      onPick={() => setSelected(t.id)}
      onChange={bump}
    />
  );

  return (
    <>
      <div className={pageHead}>
        <h1 className={pageTitle}>Việc</h1>
      </div>
      <div className="grid grid-cols-[minmax(220px,320px)_minmax(0,1fr)] max-[760px]:grid-cols-1 gap-[clamp(24px,3vw,40px)] items-start">
        <div className="grid gap-[22px]">
          <input
            className={field}
            value={title}
            placeholder="Thêm việc rồi bấm Enter"
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && add()}
            aria-label="Thêm việc cho hôm nay"
          />
          {trees.length > 3 && (
            <div className="relative">
              <input
                className={cn(field, "h-8 text-small pr-7")}
                value={query}
                placeholder="Tìm nhanh việc…"
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Tìm nhanh việc"
              />
              {query && (
                <button
                  className={cn(iconBtn, "absolute right-0 top-1/2 -translate-y-1/2 size-6")}
                  onClick={() => setQuery("")}
                  aria-label="Xoá tìm kiếm"
                >
                  <Cross />
                </button>
              )}
            </div>
          )}

          <section>
            <header className="flex flex-wrap items-baseline justify-between gap-2.5 px-3 mb-1">
              <h2 className="whitespace-nowrap text-big font-semibold">Hôm nay</h2>
              {todayAll.length > 0 && (
                <span className={cn(muted, "tabular-nums")}>
                  xong {todayDone.length}/{todayAll.length}
                </span>
              )}
            </header>
            {todayAll.length === 0 && <p className={cn(muted, "mx-3 mt-0.5 mb-2.5 leading-[1.5]")}>Việc bạn thêm ở trên sẽ vào đây.</p>}
            {todayAll.length > 0 && <ul className={taskList}>{[...todayOpen, ...todayDone].map(item)}</ul>}
            {!!day?.leftovers && (
              <p className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1 mt-3 py-2.5 px-3 rounded-xl border border-dashed border-line bg-raised text-small">
                Còn {day.leftovers} việc của hôm trước chưa xong.
                <button className={linkSmall} onClick={pullLeftovers}>
                  Đưa vào hôm nay
                </button>
              </p>
            )}
          </section>

          <div className="grid gap-1 pt-3 border-t border-line">
            <Fold title="Để sau" count={later.length} open={!!q}>
              {later.map(item)}
            </Fold>
            <Fold title="Lặp lại" count={templates.length} open={!!q}>
              {templates.map(item)}
            </Fold>
            <Fold title="Đã xong gần đây" count={done.length} open={!!q}>
              {done.map(item)}
            </Fold>
          </div>
        </div>
        {sel ? (
          <Detail key={sel.id} task={sel} isCurrent={day?.current_task_id === sel.id} related={related} onChange={bump} />
        ) : (
          <section className={cn(detail, "grid place-items-center text-center text-muted")}>
            <p>
              Viết ra việc đang chiếm chỗ trong đầu bạn.
              <br />
              Phần còn lại để sau.
            </p>
          </section>
        )}
      </div>
    </>
  );
}
