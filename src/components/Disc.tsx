// The time disc: a wedge of colour that shrinks as time passes. Its scale is
// at least one hour, so a 10-minute session looks small and doable.

import { useRef } from "react";
import { cn } from "../ui";

type Props = {
  plannedSecs: number;
  elapsedSecs: number;
  kind: "focus" | "break";
  paused?: boolean;
  size?: number | string;
  /** Makes the disc a dial: drag around it (or use the arrow keys) to set minutes. */
  onPick?: (minutes: number) => void;
  /** Size and placement from the parent (Now, Immersive, Pill). */
  className?: string;
};

const C = 100;
const R = 84;

function wedge(frac: number): string {
  if (frac <= 0) return "";
  if (frac >= 0.9999) return `M ${C} ${C - R} A ${R} ${R} 0 1 1 ${C - 0.01} ${C - R} Z`;
  const a = frac * 2 * Math.PI;
  const x = C + R * Math.sin(a);
  const y = C - R * Math.cos(a);
  return `M ${C} ${C} L ${C} ${C - R} A ${R} ${R} 0 ${frac > 0.5 ? 1 : 0} 1 ${x} ${y} Z`;
}

function arc(frac: number, r: number): string {
  const f = Math.min(frac, 0.9999);
  const a = f * 2 * Math.PI;
  return `M ${C} ${C - r} A ${r} ${r} 0 ${f > 0.5 ? 1 : 0} 1 ${C + r * Math.sin(a)} ${C - r * Math.cos(a)}`;
}

/** Minutes under the pointer, 0..60 clockwise from 12 o'clock. */
function minutesAt(svg: SVGSVGElement, x: number, y: number): number {
  const r = svg.getBoundingClientRect();
  const dx = x - (r.left + r.width / 2);
  const dy = y - (r.top + r.height / 2);
  const turn = ((Math.atan2(dx, -dy) / (2 * Math.PI)) + 1) % 1;
  return Math.round(turn * 60);
}

export function Disc({ plannedSecs, elapsedSecs, kind, paused = false, size = 300, onPick, className }: Props) {
  const ref = useRef<SVGSVGElement>(null);
  const last = useRef(Math.round(plannedSecs / 60));
  const dragging = useRef(false);
  const scale = Math.max(3600, plannedSecs);
  const left = Math.max(0, plannedSecs - elapsedSecs);
  const over = Math.max(0, elapsedSecs - plannedSecs);
  const fill = kind === "break" ? "var(--color-calm)" : "var(--color-sun)";
  const ticks = Array.from({ length: 60 }, (_, i) => i);
  const label =
    over > 0
      ? `Vượt dự tính ${Math.floor(over / 60)} phút`
      : `Còn ${Math.ceil(left / 60)} phút`;

  const current = Math.round(plannedSecs / 60);

  // Crossing 12 o'clock while dragging sticks at 60 or 1 instead of wrapping.
  const pick = (x: number, y: number) => {
    if (!ref.current || !onPick) return;
    let m = minutesAt(ref.current, x, y);
    const prev = Math.min(last.current, 60);
    if (prev >= 45 && m <= 15) m = 60;
    else if (prev <= 15 && m >= 45) m = 1;
    m = Math.min(60, Math.max(1, m));
    last.current = m;
    onPick(m);
  };

  const dial = onPick
    ? {
        role: "slider",
        tabIndex: 0,
        "aria-label": "Thời lượng phiên, kéo vòng quanh đĩa để đặt",
        "aria-valuemin": 1,
        "aria-valuemax": 240,
        "aria-valuenow": current,
        "aria-valuetext": `${current} phút`,
        className: cn(
          "cursor-grab active:cursor-grabbing touch-none rounded-full focus-visible:outline-3 focus-visible:outline-offset-4",
          className,
        ),
        onPointerDown: (e: React.PointerEvent<SVGSVGElement>) => {
          dragging.current = true;
          last.current = current;
          e.currentTarget.setPointerCapture(e.pointerId);
          pick(e.clientX, e.clientY);
        },
        onPointerMove: (e: React.PointerEvent<SVGSVGElement>) => {
          if (dragging.current) pick(e.clientX, e.clientY);
        },
        onPointerUp: () => {
          dragging.current = false;
        },
        onKeyDown: (e: React.KeyboardEvent<SVGSVGElement>) => {
          const step = e.shiftKey ? 5 : 1;
          const next =
            e.key === "ArrowUp" || e.key === "ArrowRight"
              ? current + step
              : e.key === "ArrowDown" || e.key === "ArrowLeft"
                ? current - step
                : null;
          if (next !== null) {
            e.preventDefault();
            onPick(Math.min(240, Math.max(1, next)));
          }
        },
      }
    : { role: "img", "aria-label": label, className };

  return (
    <svg ref={ref} width={size} height={size} viewBox="0 0 200 200" {...dial}>
      <circle cx={C} cy={C} r={97} fill="var(--color-face)" />
      {ticks.map((i) => {
        const a = (i / 60) * 2 * Math.PI;
        const long = i % 5 === 0;
        const r1 = long ? 87.5 : 90;
        return (
          <line
            key={i}
            x1={C + r1 * Math.sin(a)}
            y1={C - r1 * Math.cos(a)}
            x2={C + 93.5 * Math.sin(a)}
            y2={C - 93.5 * Math.cos(a)}
            stroke="var(--color-muted)"
            strokeOpacity={long ? 0.7 : 0.3}
            strokeWidth={long ? 1.4 : 0.8}
            strokeLinecap="round"
          />
        );
      })}
      <circle cx={C} cy={C} r={R} fill="var(--color-face-drained)" />
      <path d={wedge(left / scale)} fill={fill} opacity={paused ? 0.45 : 1} />
      {over > 0 && (
        <path
          d={arc((over % 3600) / 3600, 90.5)}
          fill="none"
          stroke="var(--color-calm)"
          strokeWidth={5}
          strokeLinecap="round"
        />
      )}
      <circle cx={C} cy={C} r={9} fill="var(--color-ink)" />
      <circle cx={C} cy={C} r={3.2} fill="var(--color-face)" />
    </svg>
  );
}

export function clock(secs: number): string {
  const s = Math.max(0, Math.round(secs));
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export function DiscMark() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <circle cx="10" cy="10" r="9" fill="var(--color-face-drained)" />
      <path d="M10 10 L10 1 A9 9 0 1 1 1.7 13.4 Z" fill="var(--color-sun)" />
      <circle cx="10" cy="10" r="2" fill="var(--color-ink)" />
    </svg>
  );
}
