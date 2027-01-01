import { createFileRoute, Link } from "@tanstack/solid-router";
import { linkClass } from "@zuwendung/ui";
import { For, Show } from "solid-js";
import { listGivers } from "../givers/load.ts";
import { m } from "../paraglide/messages.js";

const Givers = () => {
  const rows = Route.useLoaderData();
  return (
    <>
      <h1 class="text-balance font-semibold font-title text-[1.75rem]/[2.125rem] wrap-anywhere md:text-2xl">
        {m.givers_title()}
      </h1>
      <p>{m.givers_intro()}</p>
      <Show when={rows().length} fallback={<p>{m.givers_empty()}</p>}>
        <ul class="record-list">
          <For each={rows()} keyed={(row) => row.id}>
            {(row) => (
              <li class="mb-8 grid grid-cols-1 min-w-0 gap-4 *:[button]:justify-self-start">
                <h2 class="font-semibold text-xl wrap-anywhere">
                  <Link class={linkClass} to="/foerdergeber/$id" params={{ id: row().id }}>
                    {row().name}
                  </Link>
                </h2>
                <Show when={row().overdue}>
                  <p>
                    <strong>{m.giver_overdue()}</strong>
                  </p>
                </Show>
              </li>
            )}
          </For>
        </ul>
      </Show>
    </>
  );
};

export const Route = createFileRoute("/foerdergeber")({ component: Givers, loader: listGivers });
