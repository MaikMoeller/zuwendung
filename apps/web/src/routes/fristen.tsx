import { createFileRoute, Link } from "@tanstack/solid-router";
import { For, Show } from "solid-js";
import { Section } from "../antrag/parts.tsx";
import { Channels } from "../deadlines/channels.tsx";
import { loadSchedule } from "../deadlines/load-schedule.ts";
import { filterRows, nobody } from "../deadlines/model.ts";
import { Due, personName } from "../deadlines/people.tsx";
import type { Row } from "../deadlines/types.ts";
import { m } from "../paraglide/messages.js";

const kindName: Record<Row["kind"], () => string> = {
  antragsfrist: m.entry_application,
  frist: m.entry_frist,
  aufgabe: m.entry_task,
};

const ScheduleRow = (props: { row: Row; today: string }) => (
  <li>
    <div>
      <Link to="/akten/$id" params={{ id: props.row.akteId }}>
        {props.row.akteName}
      </Link>
      <p class="record-text">{props.row.title ?? kindName[props.row.kind]()}</p>
      <p class="hint">
        {kindName[props.row.kind]()} · {m.assignee()}: {personName(props.row.assignee)}
      </p>
    </div>
    <Due day={props.row.due} today={props.today} />
  </li>
);

const Deadlines = () => {
  const data = Route.useLoaderData();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const rows = () => filterRows(data().rows, search().person);
  return (
    <>
      <h1>{m.schedule_title()}</h1>
      <Section id="offen" title={m.schedule_open()}>
        <label>
          {m.assignee()}
          <select
            value={search().person ?? ""}
            onChange={(event) => {
              const person = event.currentTarget.value;
              void navigate({ search: person ? { person } : {} });
            }}
          >
            <option value="">{m.all_people()}</option>
            <option value={nobody}>{m.nobody_assigned()}</option>
            <For each={data().people} keyed={(person) => person.id}>
              {(person) => <option value={person().id}>{person().name}</option>}
            </For>
          </select>
        </label>
        <p role="status">{m.schedule_count({ count: rows().length })}</p>
        <Show when={rows().length} fallback={<p>{m.schedule_empty()}</p>}>
          <ul class="entries">
            <For each={rows()} keyed={(row) => `${row.kind} ${row.id}`}>
              {(row) => <ScheduleRow row={row()} today={data().today} />}
            </For>
          </ul>
        </Show>
      </Section>
      <Channels status={data().status} />
    </>
  );
};

export const Route = createFileRoute("/fristen")({
  component: Deadlines,
  validateSearch: (search: Record<string, unknown>): { person?: string } =>
    typeof search.person === "string" && search.person ? { person: search.person } : {},
  loader: loadSchedule,
});
