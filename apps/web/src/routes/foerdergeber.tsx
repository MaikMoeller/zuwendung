import { createFileRoute, Link } from "@tanstack/solid-router";
import { buttonClass, List, PageHead, rowClass, StateMessage } from "@zuwendung/ui";
import { HandHeart } from "lucide";
import { For, Show } from "solid-js";
import { listGivers } from "../givers/load.ts";
import { m } from "../paraglide/messages.js";

const Givers = () => {
  const rows = Route.useLoaderData();
  return (
    <>
      <PageHead title={m.givers_title()} note={m.givers_intro()} />
      <Show
        when={rows().length}
        fallback={
          <StateMessage icon={HandHeart} title={m.givers_empty()}>
            <Link class={buttonClass()} to="/treffer/neu">
              {m.new_lead()}
            </Link>
          </StateMessage>
        }
      >
        <List>
          <For each={rows()} keyed={(row) => row.id}>
            {(row) => (
              <li>
                <Link
                  class={rowClass}
                  aria-label={row().name}
                  to="/foerdergeber/$id"
                  params={{ id: row().id }}
                >
                  <div class="min-w-0 wrap-anywhere">
                    <p class="font-semibold">{row().name}</p>
                    <Show when={row().overdue}>
                      <p>
                        <strong>{m.giver_overdue()}</strong>
                      </p>
                    </Show>
                  </div>
                </Link>
              </li>
            )}
          </For>
        </List>
      </Show>
    </>
  );
};

export const Route = createFileRoute("/foerdergeber")({ component: Givers, loader: listGivers });
