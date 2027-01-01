import type { Element } from "solid-js";

/** Rows in one frame, divided by lines. Each child is an `<li>`. */
export const List = (props: { children: Element }) => (
  <ul class="divide-y divide-border overflow-hidden rounded-lg border border-border">
    {props.children}
  </ul>
);

/** The classes of a row that is one link as a whole */
export const rowClass =
  "flex min-h-row items-center gap-3 px-4 py-2.5 hover:bg-muted focus-visible:-outline-offset-2";
