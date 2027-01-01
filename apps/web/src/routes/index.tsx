import { createFileRoute, Link } from "@tanstack/solid-router";
import { buttonClass, PageHead, SectionHead, StateMessage } from "@zuwendung/ui";
import { CircleCheck } from "lucide";
import type { Element } from "solid-js";
import { Show } from "solid-js";
import { CaptureButton } from "../capture/button.tsx";
import { loadDetails } from "../deadlines/load-details.ts";
import { loadSchedule } from "../deadlines/load-schedule.ts";
import { byUrgency, type Detail } from "../deadlines/model.ts";
import { Incomplete, OpenList, TickMessages } from "../deadlines/open-list.tsx";
import { createTicks } from "../deadlines/tick.ts";
import type { Row } from "../deadlines/types.ts";
import { loadError } from "../frame/states.tsx";
import { listRecords, type RecordSummary } from "../funding.ts";
import { byNextDeadline } from "../lists/labels.ts";
import type { Group } from "../lists/parts.tsx";
import { RecordRows } from "../lists/rows.tsx";
import { m } from "../paraglide/messages.js";
import { getLocale } from "../paraglide/runtime.js";

/** How many entries each part shows. The rest is one link away. */
const shown = 5;

const longDate = (day: string) =>
  new Intl.DateTimeFormat(getLocale(), { dateStyle: "full", timeZone: "UTC" }).format(
    new Date(`${day}T00:00:00Z`),
  );

const Part = (props: {
  id: string;
  title: string;
  count: number;
  to: string;
  link: string;
  class?: string;
  children: Element;
}) => (
  <section aria-labelledby={props.id} class={props.class}>
    <SectionHead id={props.id} title={props.title} count={props.count}>
      <Link
        to={props.to}
        class="inline-flex min-h-11 items-center font-semibold text-link text-sm hover:underline"
      >
        {props.link}
      </Link>
    </SectionHead>
    {props.children}
  </section>
);

const Todo = (props: {
  rows: Row[];
  details: Map<string, Detail>;
  incomplete: boolean;
  today: string;
}) => {
  const ticks = createTicks("todo");
  return (
    <Part id="todo" title={m.todo()} count={props.rows.length} to="/fristen" link={m.todo_all()}>
      <TickMessages ticks={ticks} />
      <Incomplete when={props.incomplete} />
      <Show
        when={props.rows.length}
        fallback={
          <StateMessage icon={CircleCheck} title={m.todo_empty()} text={m.todo_empty_text()} />
        }
      >
        <OpenList
          rows={props.rows.slice(0, shown)}
          details={props.details}
          today={props.today}
          ticks={ticks}
        />
      </Show>
    </Part>
  );
};

const Records = (props: { group: Group; rows: RecordSummary[]; today: string; class?: string }) => {
  const leads = () => props.group === "treffer";
  return (
    <Part
      id={props.group}
      title={leads() ? m.new_leads() : m.active_cases()}
      count={props.rows.length}
      to={leads() ? "/treffer" : "/akten"}
      link={m.show_all()}
      class={props.class ?? ""}
    >
      <Show
        when={props.rows.length}
        fallback={
          <div class="rounded-lg border border-border px-4 py-4">
            <p class="mb-3 text-muted-foreground text-sm">
              {leads() ? m.leads_empty_text() : m.cases_empty_text()}
            </p>
            <Link to={leads() ? "/treffer/neu" : "/akten/neu"} class={buttonClass()}>
              {leads() ? m.new_lead() : m.new_case()}
            </Link>
          </div>
        }
      >
        <RecordRows
          group={props.group}
          rows={props.rows.slice(0, shown)}
          today={props.today}
          status={!leads()}
        />
      </Show>
    </Part>
  );
};

const Home = () => {
  const context = Route.useRouteContext();
  const data = Route.useLoaderData();
  return (
    <div data-page>
      <PageHead
        title={m.home()}
        note={
          <>
            {context().session?.club} · {longDate(data().today)}
          </>
        }
      >
        <div class="hidden md:block">
          <CaptureButton variant="outline" />
        </div>
      </PageHead>
      <div class="grid gap-x-10 lg:grid-rows-[auto_1fr] lg:grid-cols-[minmax(0,1fr)_minmax(0,27.5rem)]">
        <Todo
          rows={data().open}
          details={data().details}
          incomplete={data().incomplete}
          today={data().today}
        />
        {/* Second on phones, where a new lead is decided; beside both on wide screens */}
        <Records
          group="treffer"
          rows={data().leads}
          today={data().today}
          class="lg:col-start-2 lg:row-span-2 lg:row-start-1"
        />
        <Records group="akten" rows={data().cases} today={data().today} />
      </div>
    </div>
  );
};

export const Route = createFileRoute("/")({
  component: Home,
  errorComponent: loadError(m.load_failed_overview),
  loader: async () => {
    const [leads, cases, schedule] = await Promise.all([
      listRecords("treffer"),
      listRecords("akten"),
      loadSchedule(),
    ]);
    const open = byUrgency(schedule.rows);
    return {
      today: schedule.today,
      leads: byNextDeadline(leads.rows, leads.today),
      cases: cases.rows,
      open,
      ...(await loadDetails(open.slice(0, shown))),
    };
  },
});
