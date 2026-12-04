// The small always-on-top window opened by the global shortcut.
import { useEffect, useRef, useState } from "react";
import { api, errText } from "./api";
import { hideThisWindow, on } from "./bridge";
import { DiscMark } from "./components/Disc";
import { useOnce } from "./hooks";
import { cn, paper } from "./ui";

export function Capture() {
  const [text, setText] = useState("");
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    document.documentElement.classList.add("bg-transparent", "overflow-hidden");
    document.body.classList.add("bg-transparent", "overflow-hidden");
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
    <div className={cn("h-screen flex items-center gap-3 px-4 rounded-2xl border-[1.5px] border-sun/45 shadow-card [&>svg]:size-[22px] [&>svg]:flex-none", paper)}>
      <DiscMark />
      <input
        ref={input}
        className="flex-1 min-w-0 h-10 bg-transparent appearance-none outline-none border-b-[1.5px] border-line focus:border-ink text-mid placeholder:text-muted"
        value={text}
        placeholder={saved ? "Đã cất. Quay lại việc thôi." : "Ý gì vừa nảy ra? Ghi lại rồi quay về việc"}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") save();
          if (e.key === "Escape") hideThisWindow();
        }}
        aria-label="Ghi nhanh ý nghĩ"
      />
      <span
        className={cn(
          "text-small text-muted whitespace-nowrap",
          error && "text-danger whitespace-normal max-w-[16em] leading-[1.3]",
        )}
        role={error ? "alert" : undefined}
      >
        {error ?? "Enter lưu, Esc đóng"}
      </span>
    </div>
  );
}
