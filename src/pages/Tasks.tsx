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
    <div className="seg days" role="group" aria-label="Lặp lại vào các ngày">
      {WEEKDAYS_SHORT.map((d, i) => (
        <button key={d} aria-pressed={!!(mask & (1 << i))} onClick={() => onChange(mask ^ (1 << i))}>
          {d}
        </button>
      ))}
    </div>
  );
}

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

  return (
    <li className={`step${step.done_at ? " done" : ""}`}>
      {template ? (
        <span className="step-dot" aria-hidden="true" />
      ) : (
        <input
          type="checkbox"
          className="check"
          checked={!!step.done_at}
          onChange={(e) => toggle(e.target.checked)}
          aria-label={`Xong: ${step.title}`}
        />
      )}
      <AutoText className="title-in" value={title} onChange={setTitle} onCommit={save} label="Tên bước" />
      <input
        className="mins"
        value={mins}
        placeholder="phút"
        inputMode="numeric"
        onChange={(e) => setMins(e.target.value.replace(/\D/g, ""))}
        onBlur={save}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        aria-label="Số phút"
      />
      <span className="tools">
        <button className="icon-btn" title="Lên" aria-label="Chuyển lên" onClick={act(() => api.moveTask(step.id, -1))}>
          <Up />
        </button>
        <button className="icon-btn" title="Xuống" aria-label="Chuyển xuống" onClick={act(() => api.moveTask(step.id, 1))}>
          <Down />
        </button>
        <button className="icon-btn" title="Xoá bước" aria-label="Xoá bước" onClick={act(() => api.deleteTask(step.id))}>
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
    <section className="detail" aria-label="Chi tiết việc">
      {copy && (
        <p className="origin-note">
          <Repeat />
          Việc lặp lại, bản của hôm nay.
          {related && (
            <button className="link small" onClick={() => setSelected(related.id)}>
              Sửa việc gốc
            </button>
          )}
        </p>
      )}
      <AutoText className="detail-title" value={title} onChange={setTitle} onCommit={saveTitle} label="Tên việc" />

      {template ? (
        <div className="repeat-panel">
          <div className="repeat-line">
            <RepeatPicker mask={task.repeat!} onChange={setRepeat} />
            <span className="repeat-label">{repeatLabel(task.repeat!)}</span>
          </div>
          <p className="muted small">Vào những ngày này, việc tự có trong Hôm nay. Bỏ lỡ thì thôi, không dồn lại.</p>
        </div>
      ) : (
        open && (
          <div className="detail-bar">
            <button className="btn primary" onClick={doNow}>
              {isCurrent ? "Mở ở Bây giờ" : "Làm việc này ngay"}
            </button>
            {total > 0 && <span className="muted small">Khoảng {total} phút</span>}
          </div>
        )
      )}

      {task.steps.length > 0 && (
        <ul className="steps">
          {task.steps.map((s) => (
            <StepRow key={s.id} step={s} template={template} onChange={onChange} />
          ))}
        </ul>
      )}
      {open && task.steps.length > 0 && (
        <div className="steps-tools">
          <button className="btn ghost" disabled={ai.busy !== null} onClick={() => ai.split(task.id, true)}>
            {splitting ? (
              <>
                <span className="thinking" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
                Đang chia lại
              </>
            ) : (
              <>
                <Sparkle />
                Chia lại bằng AI
              </>
            )}
          </button>
          <button className="btn ghost" disabled={ai.busy !== null} onClick={() => ai.clearAll(task.id)}>
            Xoá hết bước
          </button>
        </div>
      )}
      {open && (
        <div className="add-row">
          <input
            className="field"
            value={newStep}
            placeholder={task.steps.length ? "Thêm bước" : "Thêm bước nhỏ, hoặc để AI chia giúp"}
            onChange={(e) => setNewStep(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && addStep()}
          />
          {task.steps.length > 0 || newStep.trim() ? (
            <button className="btn" disabled={!newStep.trim()} onClick={addStep}>
              Thêm bước
            </button>
          ) : (
            <button className="btn" disabled={ai.busy !== null} onClick={() => ai.split(task.id)}>
              {splitting ? (
                <>
                  <span className="thinking" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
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
        <div className="repeat-panel boxed">
          <p className="step-title">Lặp lại vào</p>
          <div className="repeat-line">
            <RepeatPicker mask={repeatDraft} onChange={setRepeatDraft} />
            <span className="repeat-label">{repeatDraft ? repeatLabel(repeatDraft) : "Chưa chọn ngày"}</span>
          </div>
          <p className="muted small">Vào những ngày này, việc tự có trong Hôm nay, kèm đủ các bước.</p>
          <div className="row">
            <button className="btn primary" disabled={!repeatDraft} onClick={() => setRepeat(repeatDraft)}>
              Lặp lại
            </button>
            <button className="btn ghost" onClick={() => setRepeatDraft(null)}>
              Huỷ
            </button>
          </div>
        </div>
      )}

      <div className="detail-foot">
        {confirmDelete ? (
          <span className="row">
            <span className="small">
              {template
                ? "Xoá việc lặp lại này? Bản của hôm nay vẫn được giữ."
                : copy && open
                  ? "Bỏ bản của hôm nay? Lần lặp sau vẫn có như thường."
                  : "Xoá việc này và mọi bước của nó?"}
            </span>
            <button className="btn danger" onClick={remove}>
              {copy && open ? "Bỏ qua" : "Xoá hẳn"}
            </button>
            <button className="btn ghost" onClick={() => setConfirmDelete(false)}>
              Giữ lại
            </button>
          </span>
        ) : (
          <>
            {!template && !copy && open && (
              <button className="btn ghost" onClick={() => act(() => api.setPlan(task.id, !planned))}>
                <Sun />
                {planned ? "Để sau" : "Đưa vào hôm nay"}
              </button>
            )}
            {!template && !copy && open && repeatDraft === null && (
              <button className="btn ghost" onClick={() => setRepeatDraft(EVERY_DAY)}>
                <Repeat />
                Lặp lại
              </button>
            )}
            <button className="btn ghost danger" onClick={() => setConfirmDelete(true)}>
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
    <li className={`task-row${t.done_at ? " done" : ""}`} aria-current={selected ? "true" : undefined}>
      {template ? (
        <span className="rep-ic" aria-hidden="true">
          <Repeat />
        </span>
      ) : (
        <input
          type="checkbox"
          className="check"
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
      <button className="pick" onClick={onPick}>
        <span className="t" title={t.title}>
          {t.title}
        </span>
        {t.origin_id !== null && (
          <span className="rep-mini" title="Việc lặp lại">
            <Repeat />
          </span>
        )}
        {t.steps.length > 0 && !template && (
          <span className="n">
            {done}/{t.steps.length}
          </span>
        )}
        {template && <span className="sub">{repeatLabel(t.repeat!)}</span>}
        {current && <span className="now-mark">Việc chính hiện tại</span>}
      </button>
      {!template && t.origin_id === null && !t.done_at && (
        <button
          className="icon-btn plan"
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

function Fold({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  if (count === 0) return null;
  return (
    <details className="fold list-fold">
      <summary>
        {title}
        <span>{count}</span>
      </summary>
      <ul className="task-list">{children}</ul>
    </details>
  );
}

export function TasksPage() {
  const { version, bump, selected, setSelected, day, toast } = useApp();
  const { data: tasks, error: loadError } = useLoad(() => api.listTasks(), [version]);
  const [title, setTitle] = useState("");
  const once = useOnce();

  const d0 = todayIso();
  const trees = tree(tasks ?? []);
  const templates = trees.filter((t) => t.repeat !== null);
  const work = trees.filter((t) => t.repeat === null);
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
        <div className="page-head">
          <h1>Việc</h1>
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
      <div className="page-head">
        <h1>Việc</h1>
      </div>
      <div className="tasks">
        <div className="task-col">
          <input
            className="field"
            value={title}
            placeholder="Thêm việc rồi bấm Enter"
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && add()}
            aria-label="Thêm việc cho hôm nay"
          />

          <section className="list-sec">
            <header className="list-head">
              <h2>Hôm nay</h2>
              {todayAll.length > 0 && (
                <span>
                  xong {todayDone.length}/{todayAll.length}
                </span>
              )}
            </header>
            {todayAll.length === 0 && <p className="list-empty">Việc bạn thêm ở trên sẽ vào đây.</p>}
            {todayAll.length > 0 && <ul className="task-list">{[...todayOpen, ...todayDone].map(item)}</ul>}
            {!!day?.leftovers && (
              <p className="leftover">
                Còn {day.leftovers} việc của hôm trước chưa xong.
                <button className="link small" onClick={pullLeftovers}>
                  Đưa vào hôm nay
                </button>
              </p>
            )}
          </section>

          <div className="folds">
            <Fold title="Để sau" count={later.length}>
              {later.map(item)}
            </Fold>
            <Fold title="Lặp lại" count={templates.length}>
              {templates.map(item)}
            </Fold>
            <Fold title="Đã xong gần đây" count={done.length}>
              {done.map(item)}
            </Fold>
          </div>
        </div>
        {sel ? (
          <Detail key={sel.id} task={sel} isCurrent={day?.current_task_id === sel.id} related={related} onChange={bump} />
        ) : (
          <section className="detail detail-empty">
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
