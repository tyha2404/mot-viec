import { useState } from "react";
import { api, errText, prettyShortcut, type Thought } from "../api";
import { useApp } from "../App";
import { LoadError } from "../components/LoadError";
import { useLoad, useOnce } from "../hooks";
import { btn, field, link, pageHead, pageTitle } from "../ui";

function when(iso: string): string {
  const d = new Date(iso);
  const today = new Date().toDateString() === d.toDateString();
  const hm = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  return today ? hm : `${d.getDate()}/${d.getMonth() + 1}, ${hm}`;
}

export function ThoughtsPage() {
  const { version, bump, toast, go, settings } = useApp();
  const { data, error: loadError } = useLoad(() => api.listThoughts(), [version]);
  const items = data ?? [];
  const [text, setText] = useState("");
  const once = useOnce();

  const add = async () => {
    const t = text;
    if (!t.trim()) return;
    setText(""); // clear first so a second Enter has nothing to save
    try {
      await api.addThought(t);
      bump();
    } catch (e) {
      setText(t);
      toast(errText(e));
    }
  };
  // One at a time: a double click must not turn one thought into two tasks.
  const act = (f: () => Promise<unknown>) =>
    once(async () => {
      try {
        await f();
        bump();
      } catch (e) {
        toast(errText(e));
      }
    });
  const toTask = (t: Thought) =>
    act(async () => {
      const task = await api.thoughtToTask(t.id);
      toast(`Đã chuyển thành việc: ${task.title}`);
    });
  const drop = (t: Thought) =>
    act(async () => {
      const savedText = t.text;
      await api.deleteThought(t.id);
      toast("Đã bỏ ý nghĩ.", false, {
        label: "Hoàn tác",
        run: async () => {
          try {
            await api.addThought(savedText);
            bump();
          } catch (e) {
            toast(errText(e));
          }
        },
      });
    });

  return (
    <div className="max-w-[42em]">
      <div className={pageHead}>
        <h1 className={pageTitle}>Ý nghĩ</h1>
        <p className="text-muted">{items.length ? `${items.length} ý đang chờ` : ""}</p>
      </div>
      <p className="-mt-3 mb-5 max-w-[36em] text-muted">
        Ý nảy ra giữa lúc làm thì cất ở đây, lúc nghỉ hãy xem lại.
        {settings && (
          <>
            {" "}
            Đang ở app khác thì bấm <kbd>{prettyShortcut(settings.capture_shortcut)}</kbd>.
          </>
        )}
      </p>
      <input
        className={field}
        value={text}
        placeholder="Ghi một ý rồi bấm Enter"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && add()}
      />
      {!data ? (
        loadError && <LoadError text={loadError} retry={bump} />
      ) : items.length === 0 ? (
        <p className="mt-[30px] text-muted">
          Trống trơn. Đầu óc nhẹ nhõm. Ý nào chợt nảy ra thì ghi ở dòng trên.
        </p>
      ) : (
        <ul className="mt-7 border-t border-line">
          {items.map((t) => (
            <li className="grid grid-cols-[5.2em_minmax(0,1fr)_auto_auto] items-center gap-x-2 border-b border-line" key={t.id}>
              {/* The time sits in the margin, left of the red rule. */}
              <time className="self-stretch flex items-center pr-3 border-r-[1.5px] border-margin text-small text-muted tabular-nums">
                {when(t.created_at)}
              </time>
              <div className="py-3.5 pl-3 pr-2 min-w-0 wrap-anywhere">{t.text}</div>
              <button className={btn()} onClick={() => toTask(t)}>
                Thành việc
              </button>
              <button className={btn("ghost")} onClick={() => drop(t)}>
                Bỏ
              </button>
            </li>
          ))}
        </ul>
      )}
      {items.length > 0 && (
        <p className="mt-[18px] text-small text-muted">
          Ý nào đã thành việc sẽ nằm trong trang{" "}
          <button className={link} onClick={() => go("tasks")}>
            Việc
          </button>
        </p>
      )}
    </div>
  );
}
