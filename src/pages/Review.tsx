import { useEffect, useState } from "react";
import { api, type Review } from "../api";
import { useApp } from "../App";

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
  const { version, go } = useApp();
  const [r, setR] = useState<Review | null>(null);

  useEffect(() => {
    api.review().then(setR);
  }, [version]);

  if (!r) return null;
  const max = Math.max(30, ...r.week.map((d) => d.minutes));
  const weekTotal = r.week.reduce((n, d) => n + d.minutes, 0);

  return (
    <>
      <h1 className="review-hero">{headline(r)}</h1>
      <p className="muted">Ở đây chỉ có những gì bạn đã làm được. Việc còn lại để mai tính.</p>

      <div className="stats">
        <div className="stat">
          <b>{r.sessions}</b>
          <span>phiên từ 5 phút</span>
        </div>
        <div className="stat">
          <b>+{r.points_today}</b>
          <span>điểm hôm nay</span>
        </div>
        <div className="stat">
          <b>{r.streak}</b>
          <span>ngày liên tiếp</span>
        </div>
        <div className="stat">
          <b>{r.points_total}</b>
          <span>điểm tích luỹ</span>
        </div>
      </div>

      <div className="review-grid">
        <div className="wins-wrap">
          <h3>Những gì đã xong</h3>
          {r.wins.length === 0 ? (
            <p className="muted">
              Một phiên 10 phút là đủ để bắt đầu.{" "}
              <button className="btn ghost" onClick={() => go("now")}>
                Mở Bây giờ
              </button>
            </p>
          ) : (
            <ol className="wins">
              {r.wins.map((w, i) => (
                <li key={i} className={`win w-${w.kind}`}>
                  <time>{w.at.slice(11, 16)}</time>
                  <span className="dot" />
                  <span className="what">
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
        <div className="week">
          <h3>7 ngày qua: {hours(weekTotal)}</h3>
          <div className="bars" role="img" aria-label={r.week.map((d) => `${d.date}: ${d.minutes} phút`).join(", ")}>
            {r.week.map((d, i) => {
              const day = new Date(`${d.date}T12:00:00`).getDay();
              return (
                <div key={d.date} className={`bar${i === 6 ? " today" : ""}`}>
                  <span className="v">{d.minutes || ""}</span>
                  <i style={{ height: `${(d.minutes / max) * 100}%` }} />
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
