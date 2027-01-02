import { Icon, List, NextStep, rowClass, typedTextClass } from "@zuwendung/ui";
import { ChevronRight, CircleAlert } from "lucide";
import { For, Show } from "solid-js";
import { m } from "../paraglide/messages.js";

const Hints = (props: { hints: string[] }) => (
  <Show when={props.hints.length}>
    <h3 class="mt-3 font-semibold wrap-anywhere">{m.hints_title()}</h3>
    <ul>
      <For each={props.hints}>{(hint) => <li class={typedTextClass}>{hint}</li>}</For>
    </ul>
  </Show>
);

/** What is missing before the approval. Each point leads to the place where it is settled. */
export const Points = (props: { points: { href: string; label: string }[]; hints: string[] }) => (
  <Show
    when={props.points.length}
    fallback={
      <section aria-labelledby="offen" class="mt-5 text-sm">
        <h2 id="offen" tabindex={-1} class="sr-only">
          {m.open_points_title()}
        </h2>
        <p>{m.open_points_none()}</p>
        <Hints hints={props.hints} />
      </section>
    }
  >
    {(count) => (
      <div class="mt-5">
        <NextStep
          id="offen"
          label={m.next_step()}
          title={count() === 1 ? m.points_to_settle_one() : m.points_to_settle({ count: count() })}
        >
          <div class="mt-3 rounded-lg bg-background">
            <List>
              <For each={props.points}>
                {(point) => (
                  <li>
                    <a class={rowClass} href={point.href}>
                      <Icon icon={CircleAlert} class="text-warning" />
                      <span class={`min-w-0 grow ${typedTextClass}`}>{point.label}</span>
                      <Icon icon={ChevronRight} class="text-muted-foreground" />
                    </a>
                  </li>
                )}
              </For>
            </List>
          </div>
          <Hints hints={props.hints} />
        </NextStep>
      </div>
    )}
  </Show>
);
