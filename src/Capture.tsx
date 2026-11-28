// The small always-on-top window opened by the global shortcut.
import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { hideThisWindow, on } from "./bridge";
import { DiscMark } from "./components/Disc";

export function Capture() {
  const [text, setText] = useState("");
  const [saved, setSaved] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    document.body.classList.add("capture-body");
    input.current?.focus();
    return on("capture-open", () => {
      setSaved(false);
      setText("");
      setTimeout(() => input.current?.focus(), 30);
    });
  }, []);

  const save = async () => {
    if (text.trim()) {
      await api.addThought(text);
      setSaved(true);
      setText("");
      setTimeout(hideThisWindow, 350);
    } else {
      hideThisWindow();
    }
  };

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
      <span className="hint">Enter lưu, Esc đóng</span>
    </div>
  );
}
