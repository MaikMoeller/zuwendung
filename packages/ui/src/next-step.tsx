import type { Element } from "solid-js";
import { Show } from "solid-js";
import { actionsClass } from "./classes.ts";

/** What to do next, the one thing a page shows first */
export const NextStep = (props: {
  id: string;
  label: string;
  title: string;
  children?: Element;
  actions?: Element;
}) => (
  <section
    aria-labelledby={props.id}
    class="grid grid-cols-1 gap-3 rounded-lg border border-border bg-tint p-4"
  >
    <div>
      <p class="text-muted-foreground text-sm">{props.label}</p>
      <h2 id={props.id} tabindex={-1} class="font-semibold text-lg wrap-anywhere">
        {props.title}
      </h2>
      <Show when={props.children}>
        <div class="text-sm">{props.children}</div>
      </Show>
    </div>
    <Show when={props.actions}>
      <div class={actionsClass}>{props.actions}</div>
    </Show>
  </section>
);
