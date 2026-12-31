import { createFileRoute, Link } from "@tanstack/solid-router";
import { For, Show } from "solid-js";
import { listGivers } from "../givers/load.ts";
import { m } from "../paraglide/messages.js";

const Givers = () => {
  const rows = Route.useLoaderData();
  return (
    <>
      <h1>{m.givers_title()}</h1>
      <p>{m.givers_intro()}</p>
      <Show when={rows().length} fallback={<p>{m.givers_empty()}</p>}>
        <ul class="record-list">
          <For each={rows()} keyed={(row) => row.id}>
            {(row) => (
              <li class="panel">
                <h2>
                  <Link to="/foerdergeber/$id" params={{ id: row().id }}>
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
