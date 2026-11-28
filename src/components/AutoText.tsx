// A one-line-feeling text editor that wraps and grows instead of cutting
// long names off. Enter commits (blurs), it never inserts a newline.
import { useLayoutEffect, useRef } from "react";
import { cn } from "../ui";

type Props = {
  value: string;
  onChange: (v: string) => void;
  onCommit?: () => void;
  className?: string;
  label: string;
};

export function AutoText({ value, onChange, onCommit, className, label }: Props) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);

  // Re-measure when the column width changes (window resize).
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    let w = el.clientWidth;
    const ro = new ResizeObserver(() => {
      if (el.clientWidth === w) return;
      w = el.clientWidth;
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight}px`;
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <textarea
      ref={ref}
      rows={1}
      className={cn(
        "block w-full m-0 p-0 border-0 bg-transparent appearance-none outline-none resize-none overflow-hidden",
        "whitespace-pre-wrap wrap-anywhere",
        className,
      )}
      value={value}
      aria-label={label}
      onChange={(e) => onChange(e.target.value.replace(/\n/g, " "))}
      onBlur={onCommit}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          (e.target as HTMLTextAreaElement).blur();
        }
      }}
    />
  );
}
