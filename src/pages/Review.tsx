import { api, type Review } from "../api";
import { useApp } from "../App";
import { LoadError } from "../components/LoadError";
import { useLoad } from "../hooks";
import { btn, cn, mark } from "../ui";

const H3 = "mb-4 text-big font-semibold";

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
      {/* Opens with a vermilion initial, as a chapter of an old book. */}
      <h1 className="mb-3 max-w-[20em] font-serif text-[38px] font-semibold tracking-[-0.01em] leading-[1.15] text-balance first-letter:float-left first-letter:mr-2.5 first-letter:mt-1 first-letter:text-[96px] first-letter:leading-[0.78] first-letter:text-sun">{headline(r)}</h1>
      <p className="mb-10 max-w-[40em] text-muted">
        {r.points_today > 0 && (
          <span className="font-semibold text-ink-2 tabular-nums">
            {r.sessions > 0 && `${r.sessions} phiên từ 5 phút, `}
            <span className={mark}>+{r.points_today} điểm</span> hôm nay.{" "}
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
            // A diary page: times in the margin, the red rule, then what you did.
            <ol className="border-t border-line">
              {r.wins.map((w, i) => (
                <li key={i} className="grid grid-cols-[3.6em_minmax(0,1fr)] items-stretch border-b border-line">
                  <time className="pt-2.5 pr-2.5 border-r-[1.5px] border-margin text-small text-muted tabular-nums">
                    {w.at.slice(11, 16)}
                  </time>
                  <span className="flex items-start gap-2.5 py-2 pl-3.5 min-w-0 wrap-anywhere">
                  <span
                    className={cn(
                      "flex-none mt-[6px] size-2.5 rounded-full bg-tick",
                      w.kind === "focus" && "bg-sun ring-[1.5px] ring-sun-ink",
                      w.kind === "task" && "mt-[4px] size-3.5 rounded-[3px]",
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
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>
        <div>
          <h3 className={H3}>7 ngày qua: {hours(weekTotal)}</h3>
          <div role="img" aria-label={r.week.map((d) => `${d.date}: ${d.minutes} phút`).join(", ")}>
            <div className="grid h-[150px] grid-cols-7 items-end gap-2 border-b-[1.5px] border-ink">
              {r.week.map((d, i) => (
                <div key={d.date} className="flex h-full flex-col items-center justify-end gap-1.5 text-small text-muted">
                  <span className="tabular-nums">{d.minutes || ""}</span>
                  <i
                    className={cn(
                      "min-h-1 w-full rounded-t-[4px] border-[1.5px] border-b-0 border-ink/55 bg-face-drained",
                      i === 6 && "bg-sun border-sun-ink",
                    )}
                    style={{ height: `${(d.minutes / max) * 100}%` }}
                  />
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-2 pt-1.5 text-center text-small text-muted">
              {r.week.map((d, i) => (
                <span key={d.date} className={cn(i === 6 && "font-semibold text-ink")}>
                  {i === 6 ? "Nay" : SHORT[new Date(`${d.date}T12:00:00`).getDay()]}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
