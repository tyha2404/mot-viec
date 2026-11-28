// The small always-on-top window opened by the global shortcut.
import { useEffect, useRef, useState } from "react";
import { api, errText } from "./api";
import { hideThisWindow, on } from "./bridge";
import { DiscMark } from "./components/Disc";
import { useOnce } from "./hooks";

export function Capture() {
  const [text, setText] = useState("");
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    document.body.classList.add("capture-body");
    input.current?.focus();
    return on("capture-open", () => {
      setSaved(false);
      setError(null);
      setText("");
      setTimeout(() => input.current?.focus(), 30);
    });
  }, []);

  const once = useOnce();
  // A second Enter while saving is ignored, so the thought is never stored twice.
  const save = () =>
    once(async () => {
      const t = text;
      if (!t.trim()) return hideThisWindow();
      setError(null);
      try {
        await api.addThought(t);
        setText("");
        setSaved(true);
        setTimeout(hideThisWindow, 350);
      } catch (e) {
        setError(errText(e));
      }
    });

  return (
    <div className="capture">
      <DiscMark />
      <input
        ref={input}
        value={text}
        placeholder={saved ? "Đã cất. Quay lại việc thôi." : "Ý gì vừa nảy ra? Ghi lại rồi quay về việc"}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") save();
          if (e.key === "Escape") hideThisWindow();
        }}
        aria-label="Ghi nhanh ý nghĩ"
      />
      <span className={`hint${error ? " err" : ""}`} role={error ? "alert" : undefined}>
        {error ?? "Enter lưu, Esc đóng"}
      </span>
    </div>
  );
}
