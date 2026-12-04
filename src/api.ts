// Typed wrappers over the backend commands; shapes mirror the Rust serde
// structs (snake_case fields, camelCase command arguments).
import { call } from "./bridge";

export type Task = {
  id: number;
  title: string;
  parent_id: number | null;
  minutes: number | null;
  position: number;
  done_at: string | null;
  created_at: string;
  /** Weekdays a repeating task comes back on, Monday = bit 0. */
  repeat: number | null;
  /** The day this task is planned for, YYYY-MM-DD. */
  plan_date: string | null;
  /** For a day's copy of a repeating task: the task it came from. */
  origin_id: number | null;
};

export type NewStep = { title: string; minutes: number | null };
export type Thought = { id: number; text: string; created_at: string };
export type Kind = "focus" | "break";

export type FocusStatus = {
  kind: Kind | null;
  task_id: number | null;
  task_title: string;
  planned_secs: number;
  elapsed_secs: number;
  paused: boolean;
};

export type StopResult = { kind: Kind | null; minutes: number; points: number };

export type Day = {
  date: string;
  bad_day: boolean;
  goal: number;
  sessions_today: number;
  streak: number;
  current_task_id: number | null;
  focus_minutes: number;
  plan_total: number;
  plan_done: number;
  leftovers: number;
};

export type Win = { at: string; title: string; kind: "step" | "task" | "focus"; minutes: number | null };

export type Review = {
  date: string;
  focus_minutes: number;
  sessions: number;
  points_today: number;
  points_total: number;
  streak: number;
  wins: Win[];
  week: { date: string; minutes: number }[];
};

export type BlockedApp = { name: string; bundle_id: string };

export type Settings = {
  focus_minutes: number;
  quick_minutes: number[];
  break_minutes: number;
  daily_goal: number;
  nudge_minutes: number;
  capture_shortcut: string;
  block_sites: boolean;
  blocked_sites: string[];
  block_apps: boolean;
  blocked_apps: BlockedApp[];
  ai_claude_login: boolean;
  focus_fullscreen: boolean;
  pill_enabled: boolean;
  pill_all_screens: boolean;
  /** The pill folds to the dial and the time while the pointer is away. */
  pill_fold: boolean;
};

export type BlockerStatus = { helper_ready: boolean; sites_blocked: boolean };

export type UpdateInfo = { version: string; current_version: string; notes: string | null };
export type UpdateProgress = { downloaded: number; total: number | null };

export const api = {
  listTasks: () => call<Task[]>("list_tasks"),
  addTask: (title: string, parentId: number | null = null, minutes: number | null = null, today = false) =>
    call<Task>("add_task", { title, parentId, minutes, today }),
  addSteps: (parentId: number, steps: NewStep[]) => call<Task[]>("add_steps", { parentId, steps }),
  updateTask: (id: number, title: string, minutes: number | null) => call<void>("update_task", { id, title, minutes }),
  moveTask: (id: number, dir: -1 | 1) => call<void>("move_task", { id, dir }),
  setDone: (id: number, done: boolean) => call<number>("set_done", { id, done }),
  deleteTask: (id: number) => call<void>("delete_task", { id }),
  setPlan: (id: number, on: boolean) => call<void>("set_plan", { id, on }),
  planLeftovers: () => call<number>("plan_leftovers"),
  setRepeat: (id: number, mask: number) => call<void>("set_repeat", { id, mask }),
  breakdown: (id: number, note: string, redo = false) => call<NewStep[]>("breakdown_task", { id, note, redo }),
  clearSteps: (id: number, onlyOpen: boolean) => call<Task[]>("clear_steps", { id, onlyOpen }),

  listThoughts: () => call<Thought[]>("list_thoughts"),
  addThought: (text: string) => call<void>("add_thought", { text }),
  deleteThought: (id: number) => call<void>("delete_thought", { id }),
  thoughtToTask: (id: number) => call<Task>("thought_to_task", { id }),

  getDay: () => call<Day>("get_day"),
  setBadDay: (on: boolean) => call<void>("set_bad_day", { on }),
  setCurrentTask: (id: number | null) => call<void>("set_current_task", { id }),
  review: (date?: string) => call<Review>("review", { date: date ?? null }),

  focusStatus: () => call<FocusStatus>("focus_status"),
  focusStart: (taskId: number | null, minutes: number) => call<FocusStatus>("focus_start", { taskId, minutes }),
  breakStart: (minutes: number, taskTitle: string) => call<FocusStatus>("break_start", { minutes, taskTitle }),
  focusPause: () => call<FocusStatus>("focus_pause"),
  focusResume: () => call<FocusStatus>("focus_resume"),
  focusAdd: (minutes: number) => call<FocusStatus>("focus_add", { minutes }),
  focusStop: () => call<StopResult>("focus_stop"),

  getSettings: () => call<Settings>("get_settings"),
  saveSettings: (settings: Settings) => call<Settings>("save_settings", { settings }),
  runningApps: () => call<BlockedApp[]>("running_apps"),
  blockerStatus: () => call<BlockerStatus>("blocker_status"),
  blockerInstall: () => call<void>("blocker_install"),
  blockerUninstall: () => call<void>("blocker_uninstall"),
  claudeVersion: () => call<string | null>("claude_version"),
  openMain: () => call<void>("open_main"),
  pillMode: () => call<void>("pill_mode"),
  /** Hides the floating pill until the next session. */
  hidePills: () => call<void>("hide_pills"),
  pillPointer: (inside: boolean) => call<void>("pill_pointer", { inside }),
  checkUpdate: () => call<UpdateInfo | null>("check_update"),
  /** Downloads, installs and restarts the app; emits `update-progress`. */
  installUpdate: () => call<void>("install_update"),
  /** Deletes the app (and the data unless `keepData`), then quits. Returns
   *  only on failure. */
  uninstallApp: (keepData: boolean) => call<void>("uninstall_app", { keepData }),
};

/** Top-level tasks with their steps, in order. */
export type TaskTree = Task & { steps: Task[] };

export function tree(tasks: Task[]): TaskTree[] {
  const top = tasks.filter((t) => t.parent_id === null);
  return top.map((t) => ({ ...t, steps: tasks.filter((s) => s.parent_id === t.id) }));
}

/** Today as YYYY-MM-DD in local time. */
export function todayIso(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const EVERY_DAY = 0b1111111;
export const WEEKDAYS_SHORT = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

/** "Hằng ngày", "Thứ Hai đến thứ Sáu", "T2, T4, T6" ... */
export function repeatLabel(mask: number): string {
  if ((mask & EVERY_DAY) === EVERY_DAY) return "Hằng ngày";
  if (mask === 0b0011111) return "Thứ Hai đến thứ Sáu";
  if (mask === 0b1100000) return "Cuối tuần";
  return WEEKDAYS_SHORT.filter((_, i) => mask & (1 << i)).join(", ");
}

export function nextStep(t: TaskTree): Task | null {
  return t.steps.find((s) => !s.done_at) ?? null;
}

/** Hiding other apps and the ⌥⇧ keycaps are macOS only. `?linux=1` previews Linux in the mock. */
export const isMac = /Mac/.test(navigator.userAgent) && !new URLSearchParams(location.search).has("linux");

/** "Alt+Shift+Space" → "⌥ ⇧ Space" on macOS, "Alt + Shift + Space" on Linux. */
export function prettyShortcut(s: string): string {
  const mac: Record<string, string> = {
    alt: "⌥", option: "⌥", shift: "⇧", cmd: "⌘", command: "⌘", super: "⌘",
    cmdorctrl: "⌘", commandorcontrol: "⌘", ctrl: "⌃", control: "⌃",
  };
  const linux: Record<string, string> = {
    cmd: "Super", command: "Super", super: "Super", cmdorctrl: "Ctrl", commandorcontrol: "Ctrl", control: "Ctrl",
  };
  const map = isMac ? mac : linux;
  return s
    .split("+")
    .map((k) => map[k.trim().toLowerCase()] ?? k.trim())
    .join(isMac ? " " : " + ");
}

/** Backend errors arrive as ready-to-show Vietnamese strings. Anything else is
 *  a bug or an IPC failure: log it and show a plain sentence instead. */
export function errText(e: unknown): string {
  if (typeof e === "string" && e.trim()) return e;
  console.error(e);
  return "Có trục trặc ngoài ý muốn. Thử lại nhé; nếu vẫn lỗi, hãy mở lại app.";
}
