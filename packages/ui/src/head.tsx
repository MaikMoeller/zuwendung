import type { Element } from "solid-js";
import { Show } from "solid-js";

/** The title of a page with an optional line below it and the main action */
export const PageHead = (props: {
  title: string;
  id?: string;
  note?: Element;
  children?: Element;
}) => (
  <div class="mb-6 flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
    <div class={props.note ? "min-w-0 md:flex-[1_1_20rem]" : "min-w-0"}>
      <h1
        id={props.id}
        tabindex={props.id ? -1 : undefined}
        class="text-balance font-semibold font-title text-[1.75rem]/[2.125rem] wrap-anywhere md:text-2xl"
      >
        {props.title}
      </h1>
      <Show when={props.note}>
        <p class="mt-1 text-muted-foreground text-sm">{props.note}</p>
      </Show>
    </div>
    {props.children}
  </div>
);

/** The title of a section. It takes the focus after an action removed what had it. */
export const SectionHead = (props: {
  id: string;
  title: string;
  count?: number;
  children?: Element;
}) => (
  <div class="mt-5 mb-1 flex min-h-11 items-center justify-between gap-4">
    <div class="flex min-w-0 items-baseline gap-2 text-xl">
      <h2 id={props.id} tabindex={-1} class="font-semibold">
        {props.title}
      </h2>
      <Show when={props.count !== undefined}>
        <span class="text-muted-foreground tabular-nums">{props.count}</span>
      </Show>
    </div>
    {props.children}
  </div>
);
