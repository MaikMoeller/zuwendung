import type { Element } from "solid-js";
import { For } from "solid-js";
import { Icon, type IconNode } from "./icon.tsx";

/** Says why there is nothing to see and offers the next step: empty, not found or failed. */
export const StateMessage = (props: {
  icon: IconNode;
  title: string;
  text?: string | undefined;
  /** As the title of the page if nothing else is on it */
  heading?: boolean;
  alert?: boolean;
  children?: Element;
}) => (
  <div class="px-4 pt-8 pb-2 text-center" role={props.alert ? "alert" : undefined}>
    <div class="mx-auto mb-4 grid size-12 place-items-center rounded-lg bg-tint text-link">
      <Icon icon={props.icon} size={20} />
    </div>
    {props.heading ? (
      <h1 class="font-semibold font-title text-page">{props.title}</h1>
    ) : (
      <p class="font-semibold">{props.title}</p>
    )}
    <p class="mx-auto mt-1 max-w-80 text-balance text-muted-foreground text-sm empty:hidden">
      {props.text}
    </p>
    <div class="mt-5 flex flex-wrap justify-center gap-2 empty:hidden">{props.children}</div>
  </div>
);

const widths = ["w-3/5", "w-2/5", "w-1/2", "w-2/3"];

/** Rows as placeholders while the first content loads */
export const Skeleton = (props: { label: string }) => (
  <div>
    <p role="status" class="mb-3 text-muted-foreground text-sm">
      {props.label}
    </p>
    <div aria-hidden="true" class="divide-y divide-border rounded-lg border border-border">
      <For each={widths}>
        {(width) => (
          <div class="grid grid-cols-1 gap-2 px-4 py-4">
            <span class={`block h-3.5 rounded-sm bg-accent-surface ${width}`} />
            <span class="block h-3.5 w-1/3 rounded-sm bg-accent-surface" />
          </div>
        )}
      </For>
    </div>
  </div>
);
