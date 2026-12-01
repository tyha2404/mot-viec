import { useEffect, useRef, type MouseEvent, type PointerEvent } from "react";
import { useApp } from "../App";
import { btn, cn, stack, updateBar, updateNotes } from "../ui";
import { APP_VERSION, type Update } from "../update";

/** "A new version is out": what's new, then one click to download, install
 *  and restart. Esc or a click outside closes it, except while installing. */
export function UpdateDialog({ update, onClose }: { update: Update; onClose: () => void }) {
  const { focus } = useApp();
  const ref = useRef<HTMLDialogElement>(null);
  const pressedOutside = useRef(false);
  const busy = update.installing !== null;
  const focusing = focus.kind === "focus";
  const pct = Math.round((update.installing ?? 0) * 100);

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  // A press that starts inside the box and ends outside is not a backdrop click.
  const outside = (e: { clientX: number; clientY: number; target: EventTarget }) => {
    const d = ref.current;
    if (!d || e.target !== d) return false;
    const r = d.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };

  return (
    <dialog
      ref={ref}
      className="m-auto w-[min(440px,calc(100vw-32px))] rounded-[3px] border-[4px] border-double border-ink bg-raised p-6 text-ink shadow-card backdrop:bg-[rgb(31_43_91/0.3)]"
      aria-labelledby="update-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      onPointerDown={(e: PointerEvent) => {
        pressedOutside.current = outside(e);
      }}
      onClick={(e: MouseEvent) => {
        if (pressedOutside.current && outside(e) && !busy) onClose();
      }}
    >
      <h2 id="update-title" className="mb-1.5 text-big font-semibold tracking-[-0.01em]">Có bản mới {update.latest}</h2>
      <p className="text-muted">
        Bạn đang dùng bản {APP_VERSION}. App sẽ tải bản mới, cài rồi tự mở lại. Việc, điểm và cài đặt vẫn giữ nguyên.
      </p>

      {update.notes && (
        <section aria-label="Có gì mới">
          <h3 className="mt-[18px] mb-1.5 text-base font-semibold">Có gì mới</h3>
          <ul className={updateNotes}>
            {update.notes
              .split("\n")
              .filter((l) => l.trim())
              .map((l, i) => (
                <li key={i}>{l.replace(/^[-*]\s*/, "")}</li>
              ))}
          </ul>
        </section>
      )}

      {busy && (
        <div className={cn(stack, "mt-4")}>
          <progress className={updateBar} value={update.installing ?? 0} max={1} />
          <p className="text-small text-muted">{pct < 100 ? `Đang tải ${pct}%` : "Đang cài, app sẽ tự mở lại"}</p>
        </div>
      )}
      {update.installError && <p className="mt-4 text-danger">{update.installError}</p>}
      {focusing && !busy && <p className="mt-4 text-small text-muted">Đang tập trung. Xong phiên rồi hãy cập nhật.</p>}

      <div className="mt-[22px] flex justify-end gap-2">
        <button className={btn("ghost")} onClick={onClose} disabled={busy}>
          Để sau
        </button>
        <button className={btn("primary")} onClick={update.install} disabled={busy || focusing}>
          {busy ? "Đang cập nhật" : update.installError ? "Thử lại" : "Cập nhật và mở lại"}
        </button>
      </div>
    </dialog>
  );
}
