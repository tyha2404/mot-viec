import { useState } from "react";
import { api, errText, prettyShortcut, type Thought } from "../api";
import { useApp } from "../App";
import { LoadError } from "../components/LoadError";
import { useLoad, useOnce } from "../hooks";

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
  const drop = (t: Thought) => act(() => api.deleteThought(t.id));

  return (
    <div className="thoughts">
      <div className="page-head">
        <h1>Ý nghĩ</h1>
        <p>{items.length ? `${items.length} ý đang chờ` : ""}</p>
      </div>
      <p className="thoughts-intro">
        Ý nảy ra giữa lúc làm thì cất ở đây, lúc nghỉ hãy xem lại.
        {settings && (
          <>
            {" "}
            Đang ở app khác thì bấm <kbd>{prettyShortcut(settings.capture_shortcut)}</kbd>.
          </>
        )}
      </p>
      <input
        className="field"
        value={text}
        placeholder="Ghi một ý rồi bấm Enter"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && add()}
      />
      {!data ? (
        loadError && <LoadError text={loadError} retry={bump} />
      ) : items.length === 0 ? (
        <p className="muted" style={{ marginTop: 30 }}>
          Trống trơn. Đầu óc nhẹ nhõm.
        </p>
      ) : (
        <ul className="thought-list">
          {items.map((t) => (
            <li className="thought" key={t.id}>
              <div className="text">
                {t.text}
                <div className="when">{when(t.created_at)}</div>
              </div>
              <button className="btn" onClick={() => toTask(t)}>
                Thành việc
              </button>
              <button className="btn ghost" onClick={() => drop(t)}>
                Bỏ
              </button>
            </li>
          ))}
        </ul>
      )}
      {items.length > 0 && (
        <p className="small muted" style={{ marginTop: 18 }}>
          Ý nào đã thành việc sẽ nằm trong trang{" "}
          <button className="link" onClick={() => go("tasks")}>
            Việc
          </button>
        </p>
      )}
    </div>
  );
}
