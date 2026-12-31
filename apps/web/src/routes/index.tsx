import { createFileRoute, Link } from "@tanstack/solid-router";
import { For, Show } from "solid-js";
import { dateLabel, listRecords } from "../funding.ts";
import { RecordLink } from "../funding-list.tsx";
import { m } from "../paraglide/messages.js";

const Home = () => {
  const context = Route.useRouteContext();
  const data = Route.useLoaderData();
  const upcoming = () =>
    [
      ...data().leads.rows.map((row) => ({ ...row, group: "treffer" as const })),
      ...data().cases.rows.map((row) => ({ ...row, group: "akten" as const })),
    ]
      .filter((row) => row.deadline && row.deadline >= data().leads.today)
      .sort((a, b) => (a.deadline ?? "").localeCompare(b.deadline ?? ""))
      .slice(0, 5);

  return (
    <>
      <h1>{context().session?.club}</h1>
      <div class="field-grid">
        <section class="panel">
          <h2>
            <Link to="/treffer">{m.new_leads()}</Link>
          </h2>
          <p class="record-count">{data().leads.rows.length}</p>
          <Show when={!data().leads.rows.length}>
            <Link to="/treffer/neu">{m.new_lead()}</Link>
          </Show>
        </section>
        <section class="panel">
          <h2>
            <Link to="/akten">{m.active_cases()}</Link>
          </h2>
          <p class="record-count">{data().cases.rows.length}</p>
          <Show when={!data().cases.rows.length}>
            <Link to="/akten/neu">{m.new_case()}</Link>
          </Show>
        </section>
      </div>
      <section class="panel" aria-labelledby="next-deadlines">
        <h2 id="next-deadlines">{m.deadlines()}</h2>
        <Show when={upcoming().length} fallback={<p>{m.no_deadlines()}</p>}>
          <ul class="entries">
            <For each={upcoming()}>
              {(row) => (
                <li>
                  <RecordLink group={row.group} id={row.id} name={row.name} />
                  <Show when={row.deadline}>
                    {(day) => <time datetime={day()}>{dateLabel(day())}</time>}
                  </Show>
                </li>
              )}
            </For>
          </ul>
        </Show>
      </section>
    </>
  );
};

export const Route = createFileRoute("/")({
  component: Home,
  loader: async () => {
    const [leads, cases] = await Promise.all([listRecords("treffer"), listRecords("akten")]);
    return { leads, cases };
  },
});
