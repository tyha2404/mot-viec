import { api, type Review } from "../api";
import { useApp } from "../App";
import { LoadError } from "../components/LoadError";
import { useLoad } from "../hooks";
import { btn, cn } from "../ui";

const H3 = "mb-4 text-base font-bold";

const SHORT = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];

function hours(m: number): string {
  if (m < 60) return `${m} phút`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h} giờ ${m % 60} phút` : `${h} giờ`;
}

function headline(r: Review): string {
  const done = r.wins.filter((w) => w.kind !== "focus").length;
  if (r.focus_minutes === 0 && done === 0) return "Hôm nay chưa có gì, và không sao cả.";
  if (r.focus_minutes === 0) return `Hôm nay bạn đã xong ${done} bước.`;
  return `Hôm nay bạn đã tập trung ${hours(r.focus_minutes)}${done ? ` và xong ${done} bước` : ""}.`;
}

export function ReviewPage() {
  const { version, go, bump } = useApp();
  const { data: r, error } = useLoad(() => api.review(), [version]);

  if (!r) return error ? <LoadError text={error} retry={bump} /> : null;
  const max = Math.max(30, ...r.week.map((d) => d.minutes));
  const weekTotal = r.week.reduce((n, d) => n + d.minutes, 0);

  return (
    <>
      <h1 className="mb-2.5 max-w-[17em] text-title font-extrabold leading-[1.12] tracking-[-0.03em] text-balance">{headline(r)}</h1>
      <p className="mb-10 max-w-[40em] text-muted">
        {r.points_today > 0 && (
          <span className="font-semibold text-ink-2 tabular-nums">
            {r.sessions > 0 && `${r.sessions} phiên từ 5 phút, `}+{r.points_today} điểm hôm nay.{" "}
          </span>
        )}
        Ở đây chỉ có những gì bạn đã làm được. Việc còn lại để mai tính.
      </p>

      <div className="grid grid-cols-[minmax(0,1fr)_minmax(230px,320px)] items-start gap-11 max-[760px]:grid-cols-1">
        <div>
          <h3 className={H3}>Những gì đã xong</h3>
          {r.wins.length === 0 ? (
            <p className="text-muted">
              Một phiên 10 phút là đủ để bắt đầu.{" "}
              <button className={btn("ghost")} onClick={() => go("now")}>
                Mở Bây giờ
              </button>
            </p>
          ) : (
            <ol className="relative before:absolute before:top-3 before:bottom-3 before:left-[calc(3.4em+15px)] before:w-0.5 before:bg-line before:content-['']">
              {r.wins.map((w, i) => (
                <li key={i} className="relative grid grid-cols-[3.4em_12px_1fr] items-start gap-2.5 py-2">
                  <time className="pt-0.5 text-small text-muted tabular-nums">{w.at.slice(11, 16)}</time>
                  <span
                    className={cn(
                      "mt-[5px] size-3 rounded-full bg-calm shadow-[0_0_0_3px_var(--color-ground)]",
                      w.kind === "focus" && "bg-sun",
                      w.kind === "task" && "mt-[3px] -ml-0.5 size-4",
                    )}
                  />
                  <span>
                    {w.kind === "focus" ? (
                      <>
                        Tập trung <b>{w.minutes} phút</b>
                        {w.title ? ` vào ${w.title}` : ""}
                      </>
                    ) : w.kind === "task" ? (
                      <>
                        Xong cả việc <b>{w.title}</b>
                      </>
                    ) : (
                      w.title
                    )}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>
        <div>
          <h3 className={H3}>7 ngày qua: {hours(weekTotal)}</h3>
          <div className="grid h-[150px] grid-cols-7 items-end gap-2" role="img" aria-label={r.week.map((d) => `${d.date}: ${d.minutes} phút`).join(", ")}>
            {r.week.map((d, i) => {
              const day = new Date(`${d.date}T12:00:00`).getDay();
              return (
                <div key={d.date} className="flex h-full flex-col items-center justify-end gap-1.5 text-small text-muted">
                  <span className="tabular-nums">{d.minutes || ""}</span>
                  <i
                    className={cn("min-h-1 w-full rounded-[7px_7px_3px_3px] bg-face-drained", i === 6 && "bg-sun")}
                    style={{ height: `${(d.minutes / max) * 100}%` }}
                  />
                  <span>{i === 6 ? "Nay" : SHORT[day]}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </>
  );
}
