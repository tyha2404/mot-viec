import { useEffect, useState } from "react";
import { api, prettyShortcut, type Thought } from "../api";
import { useApp } from "../App";

function when(iso: string): string {
  const d = new Date(iso);
  const today = new Date().toDateString() === d.toDateString();
  const hm = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  return today ? hm : `${d.getDate()}/${d.getMonth() + 1}, ${hm}`;
}

export function ThoughtsPage() {
  const { version, bump, toast, go, settings } = useApp();
  const [items, setItems] = useState<Thought[]>([]);
  const [text, setText] = useState("");

  useEffect(() => {
    api.listThoughts().then(setItems);
  }, [version]);

  const add = async () => {
    if (!text.trim()) return;
    await api.addThought(text);
    setText("");
    bump();
  };
  const toTask = async (t: Thought) => {
    const task = await api.thoughtToTask(t.id);
    bump();
    toast(`Đã chuyển thành việc: ${task.title}`);
  };
  const drop = async (t: Thought) => {
    await api.deleteThought(t.id);
    bump();
  };

  return (
    <div className="thoughts">
      <div className="page-head">
        <h1>Ý nghĩ</h1>
        <p>{items.length ? `${items.length} ý đang chờ` : ""}</p>
      </div>
      <p className="thoughts-intro">
        Chỗ cất những ý nảy ra giữa lúc làm việc, để đầu óc không phải giữ chúng. Xem lại khi nghỉ hoặc cuối ngày.
        {settings && (
          <>
            {" "}
            Ở bất kỳ app nào, bấm <kbd>{prettyShortcut(settings.capture_shortcut)}</kbd> để ghi nhanh.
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
      {items.length === 0 ? (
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
