import { useRef, useState } from "react";
import { api, errText, isMac } from "../api";
import { useApp } from "../App";
import { btn, cn } from "../ui";
import { Dialog } from "./Dialog";

const DATA_DIR = isMac ? "~/Library/Application Support/app.mot-viec.desktop" : "~/.local/share/app.mot-viec.desktop";

const OPTION =
  "flex min-w-0 cursor-pointer items-start gap-3 rounded-[3px] border-[1.5px] border-line p-3 " +
  "has-checked:border-ink has-disabled:cursor-default";
const RADIO = "mt-[3px] size-4 flex-none accent-ink";

/** Asks whether to keep the data, then deletes the app and quits.
 *  `askPassword`: the site blocker is installed, so macOS asks for the admin
 *  password (Linux always asks, to remove the package). */
export function UninstallDialog({ askPassword, onClose }: { askPassword: boolean; onClose: () => void }) {
  const { focus } = useApp();
  const [keep, setKeep] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const focusing = focus.kind === "focus";

  const run = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      // On success the app quits, so this never returns.
      await api.uninstallApp(keep);
    } catch (e) {
      setError(errText(e));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  return (
    <Dialog title="Gỡ Một Việc khỏi máy?" busy={busy} onClose={onClose}>
      <p className="text-muted">
        App sẽ được xoá rồi tự thoát.
        {(askPassword || !isMac) && " Máy sẽ hỏi mật khẩu quản trị."}
        {askPassword && " Bộ chặn trang web cũng được gỡ."}
      </p>

      <fieldset className="mt-[18px] grid gap-2" disabled={busy}>
        <legend className="mb-1.5 text-base font-semibold">Dữ liệu</legend>
        <label className={OPTION}>
          <input className={RADIO} type="radio" name="data" checked={keep} onChange={() => setKeep(true)} />
          <span className="grid min-w-0 gap-0.5">
            <span className="font-semibold">Giữ lại</span>
            <span className="text-small text-muted">
              Việc, điểm, ý nghĩ và cài đặt còn trong{" "}
              <code className="[overflow-wrap:anywhere]">{DATA_DIR}</code>. Cài lại là dùng tiếp.
            </span>
          </span>
        </label>
        <label className={OPTION}>
          <input className={RADIO} type="radio" name="data" checked={!keep} onChange={() => setKeep(false)} />
          <span className="grid min-w-0 gap-0.5">
            <span className="font-semibold">Xoá luôn</span>
            <span className="text-small text-muted">Xoá cả dữ liệu và bộ nhớ đệm. Không lấy lại được.</span>
          </span>
        </label>
      </fieldset>

      {error && <p className="mt-4 text-danger">{error}</p>}
      {focusing && <p className="mt-4 text-small text-muted">Đang tập trung. Xong phiên rồi hãy gỡ.</p>}

      <div className="mt-[22px] flex flex-wrap justify-end gap-2">
        <button className={btn("ghost")} onClick={onClose} disabled={busy}>
          Huỷ
        </button>
        <button className={cn(btn("danger"), !keep && "border-danger")} onClick={run} disabled={busy || focusing}>
          {busy ? "Đang gỡ" : keep ? "Gỡ app" : "Gỡ app và xoá dữ liệu"}
        </button>
      </div>
    </Dialog>
  );
}
