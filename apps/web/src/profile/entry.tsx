import { Badge } from "@zuwendung/ui";
import { Check } from "lucide";
import type { Element } from "solid-js";
import { Show } from "solid-js";
import { m } from "../paraglide/messages.js";

/** One detail of the club: its name on the left, what is stored and what one can do on the right */
export const Entry = (props: {
  id: string;
  title: string;
  /** Left out for details that no search reads */
  released?: boolean | undefined;
  children: Element;
}) => (
  <section
    aria-labelledby={props.id}
    class="grid grid-cols-1 gap-x-8 gap-y-2 border-border border-t py-4 first:border-t-0 first:pt-0 md:grid-cols-[13rem_minmax(0,1fr)]"
  >
    <div class="flex min-w-0 flex-wrap items-center justify-between gap-2 md:flex-col md:items-start md:justify-start">
      <h2 id={props.id} tabindex={-1} class="font-semibold text-base wrap-anywhere">
        {props.title}
      </h2>
      <Show when={props.released !== undefined}>
        <Badge
          tone={props.released ? "success" : "neutral"}
          icon={props.released ? Check : undefined}
        >
          {props.released ? m.release_state_on() : m.release_state_off()}
        </Badge>
      </Show>
    </div>
    <div class="grid grid-cols-1 min-w-0 content-start gap-3 [&>p:empty]:-mt-3">
      {props.children}
    </div>
  </section>
);

/** Buttons side by side. An opened form takes the whole width. */
export const entryActionsClass =
  "flex flex-wrap items-center gap-2 has-[form]:grid has-[form]:grid-cols-1 *:[button]:justify-self-start";
