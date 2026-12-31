import { createFileRoute, Link } from "@tanstack/solid-router";
import { For, Show } from "solid-js";
import { loadSchedule } from "../deadlines/load-schedule.ts";
import { upcoming } from "../deadlines/model.ts";
import { dateLabel, listRecords } from "../funding.ts";
import { RecordLink } from "../funding-list.tsx";
import { m } from "../paraglide/messages.js";

const Home = () => {
  const context = Route.useRouteContext();
  const data = Route.useLoaderData();
  const next = () =>
    upcoming(
      { leads: data().leads.rows, cases: data().cases.rows },
      data().schedule.rows,
      data().leads.today,
    );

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
        <Show when={next().length} fallback={<p>{m.no_deadlines()}</p>}>
          <ul class="entries">
            <For each={next()}>
              {(row) => (
                <li>
                  <div>
                    <RecordLink group={row.group} id={row.id} name={row.name} />
                    <Show when={row.title}>
                      <p class="record-text">{row.title}</p>
                    </Show>
                  </div>
                  <time datetime={row.day}>{dateLabel(row.day)}</time>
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
    const [leads, cases, schedule] = await Promise.all([
      listRecords("treffer"),
      listRecords("akten"),
      loadSchedule(),
    ]);
    return { leads, cases, schedule };
  },
});
