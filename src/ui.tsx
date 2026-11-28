// Shared control looks as Tailwind class strings. Every button, text box,
// number box and dropdown has the same height (40px), radius (10px) and inner
// padding (14px). Combine with `cn` so a caller's classes win over these.

import { extendTailwindMerge } from "tailwind-merge";

// The app's own type scale and shadows (src/styles.css @theme), so twMerge
// knows `text-small` is a size (not a colour) and `shadow-soft` is a shadow.
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ["small", "base", "mid", "big", "title"],
      shadow: ["soft", "card"],
    },
  },
});

type ClassValue = string | false | null | undefined | 0;

export function cn(...classes: ClassValue[]) {
  return twMerge(classes.filter(Boolean).join(" "));
}

const BTN =
  "inline-flex items-center justify-center gap-2 h-10 px-3.5 rounded-[10px] border border-line bg-raised " +
  "text-base leading-none font-semibold whitespace-nowrap shadow-soft transition-[background-color,border-color] duration-150 " +
  "hover:border-muted/70 disabled:opacity-45 disabled:cursor-default [&_svg]:size-4 [&_svg]:flex-none";

const BTN_KIND = {
  primary: "bg-sun border-transparent hover:border-transparent text-sun-ink font-bold enabled:hover:bg-sun-strong",
  calm: "bg-calm border-transparent hover:border-transparent text-white",
  ghost: "bg-transparent border-transparent hover:border-transparent shadow-none text-ink-2 hover:bg-ink/6",
  danger: "text-danger",
  // The screen's main action: same size as every other control, set apart by
  // colour only. The disc is the one thing that glows.
  big: "px-5",
};

export type BtnKind = keyof typeof BTN_KIND;

/** `btn()`, `btn("primary")`, `btn("ghost", "danger")`. */
export function btn(...kinds: (BtnKind | false | null | undefined)[]) {
  return cn(BTN, ...kinds.map((k) => k && BTN_KIND[k]));
}

const FIELD =
  "block w-full h-10 m-0 px-3.5 rounded-[10px] border border-line bg-raised text-base leading-[1.4] text-ink " +
  "outline-none shadow-soft appearance-none transition-[border-color,box-shadow] duration-150 tabular-nums " +
  "placeholder:text-muted hover:border-muted/55 " +
  "focus:border-focus-ring focus:shadow-[0_0_0_3px_color-mix(in_srgb,var(--color-focus-ring)_18%,transparent)]";

/** Text box and number box. */
export const field = FIELD;

/** Multi-line text box. */
export const textarea = cn(FIELD, "h-auto min-h-[120px] py-2.5 leading-[1.6] resize-y");

/** Dropdown, with its own chevron. */
export const select = cn(
  FIELD,
  "pr-9 cursor-pointer bg-no-repeat bg-size-[14px] bg-position-[right_14px_center] " +
    "bg-(image:--select-arrow)",
);

/** Small square button holding one 16px icon. */
export const iconBtn =
  "inline-grid place-items-center size-7 rounded-[7px] text-muted hover:bg-ink/7 hover:text-ink focus-visible:outline-offset-0 [&_svg]:size-4";

/** `<label className={switchLabel}><input type="checkbox" className={switchInput} /> text</label>` */
export const switchLabel =
  "inline-flex items-center gap-2.5 cursor-pointer has-disabled:opacity-45 has-disabled:cursor-default";

export const switchInput =
  "relative flex-none w-9 h-[21px] m-0 rounded-full bg-line appearance-none cursor-pointer transition-colors duration-150 " +
  "checked:bg-calm disabled:cursor-default " +
  "after:content-[''] after:absolute after:top-[3px] after:left-[3px] after:size-[15px] after:rounded-full after:bg-white " +
  "after:shadow-[0_1px_2px_rgb(0_0_0/0.2)] after:transition-transform after:duration-150 checked:after:translate-x-[15px]";

/** Round tick box used for tasks and steps. */
export const check =
  "grid place-items-center flex-none size-[21px] m-0 rounded-full border-2 border-muted/70 appearance-none cursor-pointer " +
  "transition-[background-color,border-color] duration-150 hover:border-calm checked:bg-calm checked:border-calm " +
  "checked:after:box-content checked:after:content-[''] checked:after:w-[5px] checked:after:h-[9px] checked:after:border-solid checked:after:border-white " +
  "checked:after:border-0 checked:after:border-r-2 checked:after:border-b-2 checked:after:[transform:translate(0,-1px)_rotate(45deg)]";

/** Underlined text button. Add `linkSmall` for the quiet variant. */
export const link =
  "text-ink font-semibold underline decoration-line underline-offset-[3px] hover:decoration-current focus-visible:outline-offset-0";
export const linkSmall = cn(link, "text-small font-medium text-muted");

/** `<details className={fold}>`: its summary gets a turning chevron. */
export const fold =
  "[&>summary]:flex [&>summary]:items-center [&>summary]:gap-2 [&>summary]:cursor-pointer [&>summary]:list-none " +
  "[&>summary]:text-muted [&>summary]:rounded-md [&>summary:hover]:text-ink " +
  "[&>summary::-webkit-details-marker]:hidden " +
  "[&>summary]:before:content-[''] [&>summary]:before:size-1.5 [&>summary]:before:border-solid [&>summary]:before:border-current " +
  "[&>summary]:before:border-0 [&>summary]:before:border-r-[1.6px] [&>summary]:before:border-b-[1.6px] " +
  "[&>summary]:before:box-content [&>summary]:before:-rotate-45 [&>summary]:before:transition-transform [&>summary]:before:duration-150 " +
  "open:[&>summary]:before:rotate-45";

/** Segmented control (radio group of small buttons). Buttons use `segBtn`. */
export const seg = "inline-flex h-10 p-[3px] rounded-[10px] bg-rail border border-line-soft";
export const segBtn =
  "box-content inline-flex items-center justify-center min-w-[26px] px-3 whitespace-nowrap text-base rounded-[7px] font-bold tabular-nums text-ink-2 " +
  "aria-checked:bg-raised aria-checked:text-ink aria-checked:shadow-soft";

/** Page title row (Việc, Ý nghĩ, Cài đặt). */
export const pageHead = "flex items-baseline justify-between gap-4 mb-[26px]";
export const pageTitle = "m-0 text-[30px] font-extrabold tracking-[-0.025em]";

/** A text box with its button beside it. */
export const addRow = "flex gap-2 mt-3";

export const stack = "grid gap-2 justify-items-start";

/** Release notes as a bulleted list (update dialog and Settings). */
export const updateNotes = "m-0 max-w-[36em] list-disc pl-[1.2em] text-ink-2";

/** Download progress (update dialog and Settings). */
export const updateBar =
  "h-1.5 w-full max-w-[320px] appearance-none overflow-hidden rounded-[3px] border-0 bg-line " +
  "[&::-webkit-progress-bar]:bg-line [&::-webkit-progress-value]:bg-sun";

/** Three blinking dots while the AI works. */
export function Thinking() {
  return (
    <span className="inline-flex gap-1" aria-hidden="true">
      <i className="size-1.5 rounded-full bg-current animate-blink motion-reduce:animate-none" />
      <i className="size-1.5 rounded-full bg-current animate-blink [animation-delay:0.15s] motion-reduce:animate-none" />
      <i className="size-1.5 rounded-full bg-current animate-blink [animation-delay:0.3s] motion-reduce:animate-none" />
    </span>
  );
}
