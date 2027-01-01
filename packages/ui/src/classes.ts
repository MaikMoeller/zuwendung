/** The classes of plain elements that need no component of their own */

/** A form or the fields in one part of it */
export const formClass = "grid grid-cols-1 min-w-0 gap-4 *:[button]:justify-self-start";

/**
 * A titled part of a page: 12px below its title, 32px to the next one. An empty status line stays
 * in the page for screen readers and takes no room.
 */
export const sectionClass =
  "mb-8 grid grid-cols-1 min-w-0 gap-4 *:[button]:justify-self-start [&>h2]:-mb-1 [&>p:empty]:-mt-4";

/** Fields side by side where there is room */
export const fieldGridClass =
  "grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,14rem),1fr))] items-end gap-4";

/** A label around its field */
export const labelClass = "grid grid-cols-1 min-w-0 gap-1 font-semibold text-sm";

/** A text field, a text area or a select */
export const controlClass =
  "min-h-11 w-full min-w-0 rounded-md border border-control-border bg-background px-3 py-2 font-normal text-base text-foreground aria-invalid:border-danger";

/** A label with its checkbox or radio button in front */
export const checkClass = "flex min-h-11 min-w-0 items-center gap-3 text-sm";
export const checkboxClass = "size-5 shrink-0 accent-primary";

export const hintClass = "font-normal text-muted-foreground text-sm";
export const errorClass = "font-normal text-danger text-sm";

/** A link within or next to text */
export const linkClass =
  "text-link underline underline-offset-[0.18em] wrap-anywhere hover:decoration-2";

/** A standalone link with room for a touch target */
export const linkTargetClass = `${linkClass} inline-flex min-h-11 min-w-11 items-center`;

/** Pairs of name and value, side by side where there is room */
export const factsClass =
  "grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-x-4 gap-y-3 text-sm wrap-anywhere [&_dd]:font-medium [&_dt]:text-muted-foreground";

/** Actions that belong together */
export const actionsClass = "flex flex-wrap items-center gap-2 empty:hidden";

/** Text as someone typed it, with its line breaks */
export const typedTextClass = "whitespace-pre-wrap wrap-anywhere";
