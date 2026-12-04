// Shared control looks as Tailwind class strings, in the 2026 × 2027
// Cloud Dancer + Luminous Blue + Aqua Splash design system. Every button and
// text box is 40px tall. Combine with `cn` so a caller's classes win over these.

import { extendTailwindMerge } from "tailwind-merge";

// The app's own type scale and shadows (src/styles.css @theme), so twMerge
// knows `text-small` is a size (not a colour) and `shadow-card` is a shadow.
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ["small", "base", "mid", "big", "title"],
      shadow: ["card"],
    },
  },
});

type ClassValue = string | false | null | undefined | 0;

export function cn(...classes: ClassValue[]) {
  return twMerge(classes.filter(Boolean).join(" "));
}

const BTN =
  "inline-flex items-center justify-center gap-2 h-10 px-4 rounded-[11px] border border-line bg-raised text-ink " +
  "text-base leading-none font-semibold whitespace-nowrap transition-[background-color,border-color,box-shadow,translate] duration-150 " +
  "enabled:active:translate-y-px enabled:hover:border-ink/60 enabled:hover:bg-raised disabled:opacity-45 disabled:cursor-default [&_svg]:size-4 [&_svg]:flex-none";

const BTN_KIND = {
  // Luminous Blue (2027): reserved for the one primary action next.
  primary:
    "bg-sun border-sun text-sun-ink font-semibold shadow-[0_2px_10px_color-mix(in_srgb,var(--color-sun)_28%,transparent)] " +
    "enabled:hover:bg-sun-strong enabled:hover:border-sun-strong enabled:hover:shadow-[0_4px_14px_color-mix(in_srgb,var(--color-sun)_34%,transparent)]",
  // Aqua Splash / Sea-glass Teal: calm breaks & restorative actions.
  calm: "bg-calm border-calm text-sun-ink font-semibold enabled:hover:border-calm enabled:hover:bg-calm/90",
  ghost: "bg-transparent border-transparent enabled:hover:border-transparent text-ink-2 enabled:hover:bg-aqua/15 enabled:hover:text-ink",
  danger: "text-danger enabled:hover:bg-danger/10",
  big: "h-12 px-6 text-mid rounded-[13px]",
};

export type BtnKind = keyof typeof BTN_KIND;

/** `btn()`, `btn("primary")`, `btn("ghost", "danger")`. */
export function btn(...kinds: (BtnKind | false | null | undefined)[]) {
  return cn(BTN, ...kinds.map((k) => k && BTN_KIND[k]));
}

// A line to write on: no box, just the rule under the text.
const FIELD =
  "block w-full h-10 m-0 px-0.5 rounded-none border-0 border-b-[1.5px] border-line bg-transparent text-base leading-[1.4] text-ink " +
  "outline-none appearance-none transition-[border-color,box-shadow] duration-150 tabular-nums " +
  "placeholder:text-muted hover:border-muted focus:border-ink focus:shadow-[inset_0_-1px_0_var(--color-ink)]";

/** Text box and number box. */
export const field = FIELD;

/** Multi-line text box: a small ruled pad. */
export const textarea =
  "block w-full min-h-[120px] m-0 px-3 py-2 rounded-xl border border-line bg-raised text-base leading-[24px] text-ink " +
  "outline-none appearance-none resize-y transition-[border-color] duration-150 placeholder:text-muted " +
  "bg-[linear-gradient(transparent_23px,var(--color-line-soft)_23px)] bg-size-[100%_24px] bg-local bg-origin-content " +
  "hover:border-muted focus:border-ink";

/** Dropdown, with its own chevron. */
export const select = cn(
  FIELD,
  "pr-7 cursor-pointer bg-no-repeat bg-size-[14px] bg-position-[right_4px_center] " +
    "bg-(image:--select-arrow)",
);

/** Small square button holding one 16px icon. */
export const iconBtn =
  "inline-grid place-items-center size-7 rounded-[7px] text-muted hover:bg-ink/7 hover:text-ink focus-visible:outline-offset-0 [&_svg]:size-4";

/** `<label className={switchLabel}><input type="checkbox" className={switchInput} /> text</label>` */
export const switchLabel =
  "inline-flex items-center gap-2.5 cursor-pointer has-disabled:opacity-45 has-disabled:cursor-default";

export const switchInput =
  "relative flex-none w-9 h-[21px] m-0 rounded-full border-[1.5px] border-line bg-ground appearance-none cursor-pointer " +
  "transition-colors duration-150 checked:bg-sun checked:border-sun disabled:cursor-default " +
  "after:content-[''] after:absolute after:top-[2.5px] after:left-[2.5px] after:size-[13px] after:rounded-full after:bg-muted " +
  "after:transition-[transform,background-color] after:duration-150 checked:after:translate-x-[15px] checked:after:bg-sun-ink";

/** Square tick box, ticked in Aqua-Teal, the tick running a little past the box. */
export const check =
  "relative grid place-items-center flex-none size-[18px] m-0 rounded-[5px] border-[1.5px] border-ink/55 bg-raised appearance-none cursor-pointer " +
  "transition-[border-color,background-color] duration-150 hover:border-tick checked:border-tick checked:bg-calm-wash " +
  "checked:after:content-[''] checked:after:absolute checked:after:left-[4px] checked:after:-top-[5px] " +
  "checked:after:w-[7px] checked:after:h-[15px] checked:after:border-solid checked:after:border-tick " +
  "checked:after:border-0 checked:after:border-r-[2.5px] checked:after:border-b-[2.5px] checked:after:rounded-[1px] checked:after:rotate-[40deg] " +
  "checked:after:animate-tick-in motion-reduce:checked:after:animate-none";

/** Underlined text button. Add `linkSmall` for the quiet variant. */
export const link =
  "text-ink font-semibold underline decoration-line decoration-[1.5px] underline-offset-[3px] hover:decoration-current focus-visible:outline-offset-0";
export const linkSmall = cn(link, "text-small font-semibold text-muted");

/** `<details className={fold}>`: its summary gets a turning chevron. */
export const fold =
  "[&>summary]:flex [&>summary]:items-center [&>summary]:gap-2 [&>summary]:cursor-pointer [&>summary]:list-none " +
  "[&>summary]:text-muted [&>summary]:rounded-md [&>summary:hover]:text-ink " +
  "[&>summary::-webkit-details-marker]:hidden " +
  "[&>summary]:before:content-[''] [&>summary]:before:size-1.5 [&>summary]:before:border-solid [&>summary]:before:border-current " +
  "[&>summary]:before:border-0 [&>summary]:before:border-r-[1.6px] [&>summary]:before:border-b-[1.6px] " +
  "[&>summary]:before:box-content [&>summary]:before:-rotate-45 [&>summary]:before:transition-transform [&>summary]:before:duration-150 " +
  "open:[&>summary]:before:rotate-45";

/** A row of choices; the chosen one is highlighted in Aqua Splash. Buttons use `segBtn`. */
export const seg = "inline-flex items-center h-10 gap-1.5";
export const segBtn =
  "inline-grid place-items-center min-w-10 h-9 px-3 rounded-full text-mid font-semibold tabular-nums text-muted transition-colors duration-150 " +
  "hover:text-ink hover:bg-aqua/15 aria-checked:text-ink aria-checked:bg-calm-wash aria-checked:shadow-[inset_0_0_0_1.5px_var(--color-calm)]";

/** Page title row (Việc, Ý nghĩ, Cài đặt). */
export const pageHead = "flex items-baseline justify-between gap-4 mb-7 pb-3 border-b border-line";
export const pageTitle = "m-0 text-title font-semibold tracking-[-0.01em] leading-[1.1]";

/** Text printed in the second colour, vermilion: the one thing now.
 *  Use on a `<span>` inside the text. */
export const mark = "text-sun";

/** The rag-paper page (grain and laid lines, from `--paper`), behind everything. */
export const paper = "bg-ground [background-image:var(--paper)] [background-size:var(--paper-size)]";

/** A text box with its button beside it. */
export const addRow = "flex gap-2 mt-3";

export const stack = "grid gap-2 justify-items-start";

/** Release notes as a bulleted list (update dialog and Settings). */
export const updateNotes = "m-0 max-w-[36em] list-disc pl-[1.2em] text-ink-2";

/** Download progress (update dialog and Settings). */
export const updateBar =
  "h-2 w-full max-w-[320px] appearance-none overflow-hidden rounded-full border-[1.5px] border-ink bg-ground " +
  "[&::-webkit-progress-bar]:bg-ground [&::-webkit-progress-value]:bg-sun";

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
