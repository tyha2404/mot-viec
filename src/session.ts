// The current task, its next step and the session actions, shared by the
// Now page and the immersive focus screen.
import { useState } from "react";
import { api, errText, nextStep, todayIso, tree, type Task, type TaskTree } from "./api";
import { useApp } from "./App";
import { useLoad, useOnce } from "./hooks";

export function useSession() {
  const { version, day, focus, settings, toast, celebrate, bump, setFocus, setLastSession } = useApp();
  const { data: tasks, error: loadError } = useLoad(() => api.listTasks(), [version]);
  const once = useOnce();

  const trees: TaskTree[] = tasks ? tree(tasks) : [];
  // Repeating tasks are templates; their day's copies are what you work on.
  const open = trees.filter((t) => !t.done_at && t.repeat === null);
  const day0 = todayIso();
  const planned = open.filter((t) => t.plan_date === day0);
  const unplanned = open.filter((t) => t.plan_date !== day0);
  const current = open.find((t) => t.id === day?.current_task_id) ?? null;
  const step = current ? nextStep(current) : null;
  const doneSteps = current ? current.steps.filter((s) => s.done_at).length : 0;
  const breakMin = settings?.break_minutes ?? 5;

  // One action at a time: a double click must not finish two steps or start twice.
  const run = (f: () => Promise<unknown>) =>
    once(async () => {
      try {
        await f();
      } catch (e) {
        toast(errText(e));
      }
    });

  const start = (minutes: number) =>
    run(async () => {
      setLastSession(null);
      setFocus(await api.focusStart(step?.id ?? current?.id ?? null, minutes));
    });

  const stopNow = async (thenBreak = false) => {
    const r = await api.focusStop();
    if (r.kind === "focus") {
      if (r.minutes > 0) toast(`Bạn vừa tập trung ${r.minutes} phút, +${r.points} điểm.`, true);
      celebrate(r.points);
      setLastSession(r.minutes);
    }
    if (thenBreak) {
      setLastSession(null);
      setFocus(await api.breakStart(breakMin, step?.title ?? current?.title ?? ""));
    }
    bump();
  };
  const stop = (thenBreak = false) => run(() => stopNow(thenBreak));

  const finishStep = (s: Task) =>
    run(async () => {
      celebrate(await api.setDone(s.id, true));
      bump();
    });

  // Finishing a task moves straight on to the next one planned for today,
  // so there is nothing to decide between tasks.
  const finishTask = (t: TaskTree) =>
    run(async () => {
      const p = await api.setDone(t.id, true);
      if (focus.kind === "focus") await stopNow();
      celebrate(p, true);
      const next = planned.find((x) => x.id !== t.id) ?? null;
      await api.setCurrentTask(next?.id ?? null);
      toast(next ? `Xong "${t.title}". Tiếp theo: ${next.title}` : `Xong việc "${t.title}". Giỏi lắm!`, true);
      bump();
    });

  const pause = () => run(async () => setFocus(await api.focusPause()));
  const resume = () => run(async () => setFocus(await api.focusResume()));
  const addTen = () => run(async () => setFocus(await api.focusAdd(10)));

  const pick = (id: number | null) =>
    run(async () => {
      await api.setCurrentTask(id);
      bump();
    });

  const create = (title: string) =>
    run(async () => {
      if (!title.trim()) return;
      const t = await api.addTask(title, null, null, true);
      await api.setCurrentTask(t.id);
      bump();
    });

  return {
    loaded: tasks !== null,
    loadError,
    open,
    planned,
    unplanned,
    current,
    step,
    doneSteps,
    breakMin,
    start,
    stop,
    finishStep,
    finishTask,
    pause,
    resume,
    addTen,
    pick,
    create,
  };
}

/** One click: Claude splits the task into small steps and they are added
 *  right away, with an undo in the toast instead of a review screen.
 *  `redo` keeps the finished steps and replaces the rest with a new split. */
export function useBreakdown() {
  const { toast, bump } = useApp();
  const [busy, setBusy] = useState<number | null>(null);
  const once = useOnce();

  const restore = (taskId: number, added: Task[], removed: Task[]) => () =>
    once(async () => {
      try {
        for (const s of added) await api.deleteTask(s.id);
        if (removed.length) await api.addSteps(taskId, removed.map(({ title, minutes }) => ({ title, minutes })));
      } catch (e) {
        toast(errText(e));
      }
      bump();
    });

  const split = async (taskId: number, redo = false) => {
    setBusy(taskId);
    try {
      // Ask first, so a failed request never loses the old steps.
      const steps = await api.breakdown(taskId, "", redo);
      const removed = redo ? await api.clearSteps(taskId, true) : [];
      const added = await api.addSteps(taskId, steps);
      bump();
      toast(`Đã ${redo ? "chia lại" : "chia"} thành ${added.length} bước.`, false, {
        label: "Hoàn tác",
        run: restore(taskId, added, removed),
      });
    } catch (e) {
      toast(errText(e));
    } finally {
      setBusy(null);
    }
  };

  const clearAll = (taskId: number) =>
    once(async () => {
      try {
        const removed = await api.clearSteps(taskId, false);
        bump();
        toast(`Đã xoá ${removed.length} bước.`, false, { label: "Hoàn tác", run: restore(taskId, [], removed) });
      } catch (e) {
        toast(errText(e));
      }
    });

  return { busy, split, clearAll };
}

/** Typing in a field or focusing an interactive control should never trigger page shortcuts. */
export function typing(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null;
  if (!t) return false;
  if (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable) return true;
  return !!t.closest("button, a, summary, [role='button'], [role='radio'], [role='switch']");
}
