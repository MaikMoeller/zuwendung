import { createFileRoute, Link } from "@tanstack/solid-router";
import { buttonClass, PageHead, SectionHead, SelectField, StateMessage } from "@zuwendung/ui";
import { CircleCheck } from "lucide";
import { For, Show } from "solid-js";
import { Channels } from "../deadlines/channels.tsx";
import { loadDetails } from "../deadlines/load-details.ts";
import { loadSchedule } from "../deadlines/load-schedule.ts";
import { byUrgency, filterRows, nobody } from "../deadlines/model.ts";
import { Incomplete, OpenList, TickMessages } from "../deadlines/open-list.tsx";
import { createTicks } from "../deadlines/tick.ts";
import { loadError } from "../frame/states.tsx";
import { m } from "../paraglide/messages.js";

const Deadlines = () => {
  const data = Route.useLoaderData();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const ticks = createTicks("offen");
  const rows = () => data().rows;
  return (
    <div data-page>
      <PageHead title={m.schedule_title()} />
      <section aria-labelledby="offen">
        <SectionHead id="offen" title={m.schedule_open()} />
        <TickMessages ticks={ticks} />
        <Incomplete when={data().incomplete} />
        <div class="mb-3 max-w-72">
          <SelectField
            label={m.assignee()}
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
          </SelectField>
        </div>
        <p role="status" class="mb-2 text-muted-foreground text-sm tabular-nums">
          {m.schedule_count({ count: rows().length })}
        </p>
        <Show
          when={rows().length}
          fallback={
            <StateMessage
              icon={CircleCheck}
              title={m.todo_empty()}
              text={search().person ? m.schedule_filter_empty() : m.schedule_empty_text()}
            >
              <Show when={!search().person}>
                <Link to="/akten" class={buttonClass()}>
                  {m.schedule_open_cases()}
                </Link>
              </Show>
            </StateMessage>
          }
        >
          <OpenList
            rows={rows()}
            details={data().details}
            today={data().today}
            person
            ticks={ticks}
          />
        </Show>
      </section>
      <Channels status={data().status} />
    </div>
  );
};

export const Route = createFileRoute("/fristen")({
  component: Deadlines,
  errorComponent: loadError(m.load_failed_schedule),
  validateSearch: (search: Record<string, unknown>): { person?: string } =>
    typeof search.person === "string" && search.person ? { person: search.person } : {},
  loaderDeps: ({ search }) => ({ person: search.person }),
  loader: async ({ deps }) => {
    const schedule = await loadSchedule();
    const rows = byUrgency(filterRows(schedule.rows, deps.person));
    return { ...schedule, rows, ...(await loadDetails(rows)) };
  },
});
