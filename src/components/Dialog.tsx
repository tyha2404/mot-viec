import { useEffect, useId, useRef, type MouseEvent, type PointerEvent, type ReactNode } from "react";

/** A modal box on the printed page. Esc or a click outside closes it, except
 *  while `busy`. */
export function Dialog({
  title,
  busy = false,
  onClose,
  children,
}: {
  title: ReactNode;
  busy?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const pressedOutside = useRef(false);
  const titleId = useId();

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
      className="m-auto w-[min(440px,calc(100vw-32px))] rounded-[20px] border border-line bg-raised p-6 text-ink shadow-card backdrop:bg-[rgb(14_21_35/0.4)] backdrop:backdrop-blur-[2px]"
      aria-labelledby={titleId}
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
      <h2 id={titleId} className="mb-1.5 text-big font-semibold tracking-[-0.01em]">
        {title}
      </h2>
      {children}
    </dialog>
  );
}
