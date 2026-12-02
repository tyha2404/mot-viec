import { useApp } from "../App";
import { btn, cn, stack, updateBar, updateNotes } from "../ui";
import { APP_VERSION, type Update } from "../update";
import { Dialog } from "./Dialog";

/** "A new version is out": what's new, then one click to download, install
 *  and restart. */
export function UpdateDialog({ update, onClose }: { update: Update; onClose: () => void }) {
  const { focus } = useApp();
  const busy = update.installing !== null;
  const focusing = focus.kind === "focus";
  const pct = Math.round((update.installing ?? 0) * 100);

  return (
    <Dialog title={`Có bản mới ${update.latest}`} busy={busy} onClose={onClose}>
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
    </Dialog>
  );
}
