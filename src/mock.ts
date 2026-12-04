// In-browser stand-in for the Rust backend, so the UI can be built and
// checked with `npm run mock`. Flags: ?page=now|tasks|thoughts|review|settings,
// &focus=1 (a session running), &over=1 (running over), &break=1, &empty=1,
// &bad=1 (bad-day mode), &mini=1 (session running, immersive screen minimised),
// &noplan=1 (nothing planned for today), &sel=<task id> (Tasks page selection),
// &update=1 (a newer release is out), &update=manual (one is out but the updater
// cannot install it, so Settings shows the install command), &full=1 (focus uses
// the full-window screen instead of the pill), &nofold=1 (the pill never folds).
import type { BlockedApp, Day, FocusStatus, NewStep, Review, Settings, Task, Thought } from "./api";

const q = new URLSearchParams(location.search);
const pad = (n: number) => String(n).padStart(2, "0");
const stamp = (d = new Date()) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
const today = () => stamp().slice(0, 10);

let nextId = 100;
let tasks: Task[] = [];
const mk = (title: string, parent: number | null, minutes: number | null, done = false, extra: Partial<Task> = {}): Task => {
  const t: Task = {
    id: nextId++,
    title,
    parent_id: parent,
    minutes,
    position: tasks.filter((x) => x.parent_id === parent).length,
    done_at: done ? stamp() : null,
    created_at: stamp(),
    repeat: null,
    plan_date: null,
    origin_id: null,
    ...extra,
  };
  tasks.push(t);
  return t;
};

// Today's copy of a repeating task, with its steps.
const spawn = (tpl: Task) => {
  const c = mk(tpl.title, null, tpl.minutes, false, { plan_date: today(), origin_id: tpl.id });
  tasks.filter((s) => s.parent_id === tpl.id).forEach((s) => mk(s.title, c.id, s.minutes));
  return c;
};
const copyOf = (tpl: number) => tasks.find((t) => t.origin_id === tpl && t.plan_date === today() && t.parent_id === null);
const syncCopy = (id: number) => {
  const t = tasks.find((x) => x.id === id);
  const root = t?.parent_id ? tasks.find((x) => x.id === t.parent_id) : t;
  if (!root?.repeat) return;
  const c = copyOf(root.id);
  if (!c || c.done_at || tasks.some((s) => s.parent_id === c.id && s.done_at)) return;
  c.title = root.title;
  tasks = tasks.filter((s) => s.parent_id !== c.id);
  tasks.filter((s) => s.parent_id === root.id).forEach((s) => mk(s.title, c.id, s.minutes));
};

let current: number | null = null;
if (!q.has("empty")) {
  const a = mk("Viết báo cáo tuần cho dự án Nexo", null, null);
  mk("Mở file báo cáo tuần trước", a.id, 3, true);
  mk("Liệt kê 5 việc đã xong trong tuần", a.id, 10, true);
  mk("Viết 3 câu tóm tắt tiến độ", a.id, 15);
  mk("Ghi rủi ro và việc cần hỗ trợ", a.id, 10);
  mk("Đọc lại một lượt rồi gửi", a.id, 5);
  const b = mk("Ôn chương 3 Xác suất thống kê", null, null);
  mk("Đặt sách và vở lên bàn", b.id, 2);
  mk("Gia hạn bảo hiểm xe máy", null, 15, false, { plan_date: "2000-01-01" });
  mk("Dọn bàn làm việc", null, 10);
  const med = mk("Uống thuốc buổi sáng", null, 2, false, { repeat: 0b1111111 });
  const gym = mk("Tập thể dục 20 phút", null, 20, false, { repeat: 0b0010101 });
  mk("Thay đồ tập", gym.id, 3);
  mk("Khởi động 5 phút", gym.id, 5);
  mk("Tập theo video", gym.id, 12);
  mk("Trả lời email tồn", null, 15, true, { plan_date: today() });
  if (!q.has("noplan")) {
    a.plan_date = today();
    spawn(med);
    if ((1 << ((new Date().getDay() + 6) % 7)) & gym.repeat!) spawn(gym);
  }
  current = a.id;
}

let thoughts: Thought[] = q.has("empty")
  ? []
  : [
      { id: 1, text: "Trả lời tin nhắn của chị Lan về lịch họp", created_at: stamp() },
      { id: 2, text: "Tìm hiểu tauri-plugin-store", created_at: stamp() },
      { id: 3, text: "Mua quà sinh nhật mẹ", created_at: stamp() },
    ];

let settings: Settings = {
  focus_minutes: 25,
  quick_minutes: [10, 15, 25, 45],
  break_minutes: 5,
  daily_goal: 4,
  nudge_minutes: 15,
  capture_shortcut: "Alt+Shift+Space",
  block_sites: true,
  blocked_sites: ["facebook.com", "youtube.com", "tiktok.com", "instagram.com", "x.com", "reddit.com"],
  block_apps: true,
  blocked_apps: [{ name: "Messenger", bundle_id: "com.facebook.archon" }],
  ai_claude_login: true,
  focus_fullscreen: q.has("full"),
  pill_enabled: true,
  pill_all_screens: true,
  pill_fold: !q.has("nofold"),
};

let badDay = q.has("bad");
let sessions = q.has("empty") ? 0 : 2;
let points = 180;

type Active = { kind: "focus" | "break"; task_id: number | null; title: string; planned: number; banked: number; since: number | null };
let active: Active | null = null;
const firstOpen = () => tasks.find((t) => t.parent_id === current && !t.done_at) ?? null;
if (q.has("focus") || q.has("over")) {
  const s = firstOpen();
  active = {
    kind: "focus",
    task_id: s?.id ?? null,
    title: s?.title ?? "",
    planned: 25 * 60,
    banked: q.has("over") ? 27 * 60 + 14 : 9 * 60 + 31,
    since: Date.now(),
  };
}
if (q.has("break")) active = { kind: "break", task_id: null, title: "Viết 3 câu tóm tắt tiến độ", planned: 300, banked: 72, since: Date.now() };

const elapsed = (a: Active) => a.banked + (a.since ? Math.floor((Date.now() - a.since) / 1000) : 0);
const status = (): FocusStatus =>
  active
    ? { kind: active.kind, task_id: active.task_id, task_title: active.title, planned_secs: active.planned, elapsed_secs: elapsed(active), paused: active.since === null }
    : { kind: null, task_id: null, task_title: "", planned_secs: 0, elapsed_secs: 0, paused: false };

const listeners = new Map<string, Set<(p: unknown) => void>>();
const emit = (e: string, p: unknown) => listeners.get(e)?.forEach((h) => h(p));
export function mockListen(e: string, h: (p: unknown) => void) {
  if (!listeners.has(e)) listeners.set(e, new Set());
  listeners.get(e)!.add(h);
  return () => listeners.get(e)?.delete(h);
}
setInterval(() => {
  if (active?.kind === "break" && elapsed(active) >= active.planned) active = null;
  emit("focus-status", status());
}, 1000);

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function mockInvoke(cmd: string, a: Record<string, any>): Promise<unknown> {
  await wait(cmd === "breakdown_task" ? 1800 : 40);
  switch (cmd) {
    case "list_tasks":
      return [...tasks].sort((x, y) => x.position - y.position);
    case "add_task": {
      const t = mk(a.title.trim(), a.parentId, a.minutes, false, a.today && !a.parentId ? { plan_date: today() } : {});
      if (a.parentId) syncCopy(a.parentId);
      return t;
    }
    case "add_steps": {
      const r = (a.steps as NewStep[]).map((s) => mk(s.title, a.parentId, s.minutes));
      syncCopy(a.parentId);
      return r;
    }
    case "update_task":
      tasks = tasks.map((t) => (t.id === a.id ? { ...t, title: a.title, minutes: a.minutes } : t));
      syncCopy(a.id);
      return;
    case "set_plan":
      tasks = tasks.map((t) => (t.id === a.id && !t.repeat ? { ...t, plan_date: a.on ? today() : null } : t));
      emit("data-changed", null);
      return;
    case "plan_leftovers": {
      const old = tasks.filter((t) => !t.parent_id && !t.repeat && !t.done_at && t.plan_date && t.plan_date < today());
      old.forEach((t) => (t.plan_date = today()));
      emit("data-changed", null);
      return old.length;
    }
    case "set_repeat": {
      const t = tasks.find((x) => x.id === a.id)!;
      if (!(a.mask & 127)) throw "Chọn ít nhất một ngày trong tuần.";
      if (!t.repeat) {
        tasks.forEach((x) => (x.id === t.id || x.parent_id === t.id) && (x.done_at = null));
        t.plan_date = null;
      }
      t.repeat = a.mask & 127;
      if (!copyOf(t.id) && (1 << ((new Date().getDay() + 6) % 7)) & t.repeat) {
        const c = spawn(t);
        if (current === t.id) current = c.id;
      }
      emit("data-changed", null);
      return;
    }
    case "move_task": {
      const t = tasks.find((x) => x.id === a.id)!;
      const sib = tasks.filter((x) => x.parent_id === t.parent_id).sort((x, y) => x.position - y.position);
      const i = sib.indexOf(t), j = i + a.dir;
      if (j < 0 || j >= sib.length) return;
      [sib[i], sib[j]] = [sib[j], sib[i]];
      sib.forEach((s, k) => (s.position = k));
      return;
    }
    case "set_done": {
      const t = tasks.find((x) => x.id === a.id)!;
      if (!!t.done_at === a.done) return 0;
      const root = t.parent_id ? tasks.find((x) => x.id === t.parent_id) : t;
      if (root?.repeat) throw "Việc lặp lại được đánh dấu xong ở bản của từng ngày.";
      t.done_at = a.done ? stamp() : null;
      const p = (t.parent_id ? 10 : 25) * (a.done ? 1 : -1);
      points += p;
      return p;
    }
    case "delete_task": {
      const parent = tasks.find((t) => t.id === a.id)?.parent_id;
      tasks = tasks.filter((t) => t.id !== a.id && t.parent_id !== a.id);
      tasks.forEach((t) => t.origin_id === a.id && (t.origin_id = null));
      if (current === a.id) current = null;
      if (parent) syncCopy(parent);
      return;
    }
    case "clear_steps": {
      const gone = tasks.filter((t) => t.parent_id === a.id && (!a.onlyOpen || !t.done_at));
      tasks = tasks.filter((t) => !gone.includes(t));
      syncCopy(a.id);
      emit("data-changed", null);
      return gone;
    }
    case "breakdown_task":
      if (a.redo)
        return [
          { title: "Mở số liệu tuần và chép 3 con số chính", minutes: 5 },
          { title: "Viết một câu cho mỗi con số", minutes: 10 },
          { title: "Gửi bản nháp cho trưởng nhóm", minutes: 5 },
        ];
      return [
        { title: "Mở tài liệu và đọc lướt các tiêu đề", minutes: 3 },
        { title: "Gạch ra 3 ý chính cần làm", minutes: 10 },
        { title: "Làm xong ý thứ nhất", minutes: 20 },
        { title: "Làm xong hai ý còn lại", minutes: 25 },
        { title: "Kiểm tra lại và đánh dấu xong", minutes: 5 },
      ];
    case "list_thoughts":
      return thoughts;
    case "add_thought":
      if (a.text.trim()) thoughts = [{ id: nextId++, text: a.text.trim(), created_at: stamp() }, ...thoughts];
      emit("data-changed", null);
      return;
    case "delete_thought":
      thoughts = thoughts.filter((t) => t.id !== a.id);
      return;
    case "thought_to_task": {
      const th = thoughts.find((t) => t.id === a.id)!;
      thoughts = thoughts.filter((t) => t.id !== a.id);
      return mk(th.text, null, null);
    }
    case "get_day":
      return {
        date: today(),
        bad_day: badDay,
        goal: badDay ? 1 : settings.daily_goal,
        sessions_today: sessions,
        streak: q.has("empty") ? 0 : 6,
        current_task_id: current,
        focus_minutes: badDay ? 10 : settings.focus_minutes,
        plan_total: tasks.filter((t) => !t.parent_id && !t.repeat && t.plan_date === today()).length,
        plan_done: tasks.filter((t) => !t.parent_id && !t.repeat && t.plan_date === today() && t.done_at).length,
        leftovers: tasks.filter((t) => !t.parent_id && !t.repeat && !t.done_at && t.plan_date && t.plan_date < today()).length,
      } satisfies Day;
    case "set_bad_day":
      badDay = a.on;
      return;
    case "set_current_task":
      current = a.id;
      tasks.forEach((t) => t.id === a.id && !t.repeat && (t.plan_date = today()));
      return;
    case "review": {
      const done = tasks.filter((t) => t.done_at);
      const r: Review = {
        date: today(),
        focus_minutes: q.has("empty") ? 0 : 52,
        sessions,
        points_today: q.has("empty") ? 0 : 72,
        points_total: points,
        streak: q.has("empty") ? 0 : 6,
        wins: q.has("empty")
          ? []
          : [
              { at: `${today()}T09:12:00`, title: "Viết báo cáo tuần cho dự án Nexo", kind: "focus" as const, minutes: 25 },
              ...done.map((t) => ({ at: t.done_at!, title: t.title, kind: (t.parent_id ? "step" : "task") as "step" | "task", minutes: null })),
              { at: `${today()}T10:05:00`, title: "Liệt kê 5 việc đã xong trong tuần", kind: "focus" as const, minutes: 27 },
            ].sort((x, y) => x.at.localeCompare(y.at)),
        week: [38, 0, 64, 25, 90, 41, q.has("empty") ? 0 : 52].map((m, i) => {
          const d = new Date();
          d.setDate(d.getDate() - (6 - i));
          return { date: stamp(d).slice(0, 10), minutes: m };
        }),
      };
      return r;
    }
    case "focus_status":
      return status();
    case "focus_start": {
      const t = tasks.find((x) => x.id === a.taskId);
      active = { kind: "focus", task_id: a.taskId, title: t?.title ?? "", planned: a.minutes * 60, banked: 0, since: Date.now() };
      return status();
    }
    case "break_start":
      active = { kind: "break", task_id: null, title: a.taskTitle, planned: a.minutes * 60, banked: 0, since: Date.now() };
      return status();
    case "focus_pause":
      if (active?.since) active = { ...active, banked: elapsed(active), since: null };
      return status();
    case "focus_resume":
      if (active && !active.since) active = { ...active, since: Date.now() };
      return status();
    case "focus_add":
      if (active) active.planned += a.minutes * 60;
      return status();
    case "focus_stop": {
      if (!active) return { kind: null, minutes: 0, points: 0 };
      const m = Math.floor(elapsed(active) / 60);
      const kind = active.kind;
      if (kind === "focus" && m >= 5) sessions++;
      active = null;
      return { kind, minutes: m, points: kind === "focus" ? m : 0 };
    }
    case "get_settings":
      return settings;
    case "save_settings":
      settings = a.settings;
      emit("settings-changed", settings);
      return settings;
    case "running_apps":
      return [
        { name: "Discord", bundle_id: "com.hnc.Discord" },
        { name: "Messenger", bundle_id: "com.facebook.archon" },
        { name: "Slack", bundle_id: "com.tinyspeck.slackmacgap" },
        { name: "Zalo", bundle_id: "com.vng.zalo" },
      ] satisfies BlockedApp[];
    case "blocker_status":
      return { helper_ready: !q.has("empty"), sites_blocked: !!active };
    case "blocker_install":
    case "blocker_uninstall":
      await wait(600);
      return;
    case "open_main":
    case "pill_mode":
    case "hide_pills":
    case "pill_pointer":
      return;
    case "claude_version":
      return "2.1.332 (Claude Code)";
    case "check_update":
      await wait(500);
      if (q.get("update") === "manual") throw "Không kiểm tra được bản mới (no platform found).";
      return q.has("update")
        ? { version: "0.2.0", current_version: __APP_VERSION__, notes: "Khung nổi có nút ẩn.\nSửa lỗi đồng hồ menu bar." }
        : null;
    case "github_latest":
      return q.get("update") === "manual" ? "0.2.0" : null;
    case "install_update":
      if (active?.kind === "focus") throw "Đang tập trung. Xong phiên rồi hãy cập nhật.";
      for (let d = 0; d <= 10; d++) {
        emit("update-progress", { downloaded: d * 1e6, total: 1e7 });
        await wait(150);
      }
      location.reload();
      return;
    case "uninstall_app":
      if (active?.kind === "focus") throw "Đang tập trung. Xong phiên rồi hãy gỡ.";
      await wait(900);
      throw a.keepData
        ? "Bản thử trong trình duyệt không gỡ được. (Bản thật sẽ xoá app rồi thoát, giữ dữ liệu.)"
        : "Bản thử trong trình duyệt không gỡ được. (Bản thật sẽ xoá app và dữ liệu rồi thoát.)";
  }
  throw new Error(`mock: unknown command ${cmd}`);
}
