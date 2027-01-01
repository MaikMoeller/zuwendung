import type { Element } from "solid-js";
import { children, Show } from "solid-js";
import { actionsClass } from "./classes.ts";

/** What to do next, the one thing a page shows first */
export const NextStep = (props: {
  id: string;
  label: string;
  title: string;
  children?: Element;
  actions?: Element;
}) => {
  // Reading the props twice would build everything in them twice.
  const text = children(() => props.children);
  const actions = children(() => props.actions);
  return (
    <section
      aria-labelledby={props.id}
      class="grid grid-cols-1 gap-3 rounded-lg border border-border bg-tint px-4 py-3.5"
    >
      <div>
        <p class="text-muted-foreground text-sm">{props.label}</p>
        <h2 id={props.id} tabindex={-1} class="font-semibold text-base wrap-anywhere">
          {props.title}
        </h2>
        <Show when={text()}>
          <div class="text-sm">{text()}</div>
        </Show>
      </div>
      <Show when={actions()}>
        <div class={actionsClass}>{actions()}</div>
      </Show>
    </section>
  );
};
