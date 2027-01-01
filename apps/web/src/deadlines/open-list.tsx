import { Link } from "@tanstack/solid-router";
import { Icon, List } from "@zuwendung/ui";
import { Calendar, ChevronRight, CircleAlert } from "lucide";
import { For, Show } from "solid-js";
import { busyState } from "../antrag/parts.tsx";
import { RetryButton } from "../frame/states.tsx";
import { m } from "../paraglide/messages.js";
import { dueText } from "./due-text.ts";
import type { Problem } from "./load-open.ts";
import { type Detail, originOf, type Tick, tickOf } from "./model.ts";
import { personName } from "./people.tsx";
import type { Ticks } from "./tick.ts";
import type { Row } from "./types.ts";

const DueLine = (props: { row: Row; detail: Detail | undefined; today: string }) => {
  const text = () => dueText(props.row.due, originOf(props.row, props.detail), props.today);
  const giver = () => originOf(props.row, props.detail) === "giver";
  return (
    <span class="block text-sm tabular-nums">
      <Show
        when={text().overdue}
        fallback={
          <span class={giver() ? "font-semibold" : "text-muted-foreground"}>{text().lead}</span>
        }
      >
        <span class="inline-flex items-center gap-1 align-top font-medium text-danger">
          <Icon icon={CircleAlert} size={16} />
          {text().lead}
        </span>
      </Show>
      <span class="text-muted-foreground">{text().rest}</span>
    </span>
  );
};

const kindText = { frist: m.entry_frist, aufgabe: m.entry_task };

const TickButton = (props: {
  title: string;
  /** Ids of what tells entries with the same title apart */
  describedBy: string;
  ticks: Ticks;
  complete: () => void;
}) => (
  <button
    type="button"
    aria-label={m.entry_complete({ name: props.title })}
    aria-describedby={props.describedBy}
    aria-disabled={busyState(props.ticks)}
    class="group grid size-tap shrink-0 place-items-center rounded-md aria-disabled:cursor-wait"
    onClick={props.complete}
  >
    <span class="size-[1.375rem] rounded-sm border-[1.5px] border-control-border group-hover:bg-accent-surface" />
  </button>
);

const OpenRow = (props: {
  row: Row;
  detail: Detail | undefined;
  today: string;
  person: boolean;
  ticks: Ticks;
}) => {
  const title = () => props.row.title ?? m.todo_application();
  const tick = (): Tick | null => tickOf(props.row, props.detail);
  return (
    <li class="flex items-center hover:bg-muted">
      <div class="ml-1.5 grid size-tap shrink-0 place-items-center text-muted-foreground">
        <Show when={tick()} fallback={<Icon icon={Calendar} />}>
          {(version) => (
            <TickButton
              title={title()}
              describedBy={`due-${props.row.id} case-${props.row.id}`}
              ticks={props.ticks}
              complete={() => void props.ticks.complete(props.row, version())}
            />
          )}
        </Show>
      </div>
      <Link
        to="/akten/$id"
        params={{ id: props.row.akteId }}
        {...(props.row.kind === "antragsfrist" ? {} : { hash: `entry-${props.row.id}` })}
        class="flex min-h-row min-w-0 grow items-center gap-3 py-2.5 pr-4 pl-1.5 focus-visible:-outline-offset-2"
      >
        <span class="min-w-0 grow">
          <span class="block font-semibold">{title()}</span>
          <span id={`due-${props.row.id}`} class="block">
            <DueLine row={props.row} detail={props.detail} today={props.today} />
          </span>
          <span id={`case-${props.row.id}`} class="block text-muted-foreground text-sm">
            {props.row.kind === "antragsfrist" ? "" : `${kindText[props.row.kind]()} · `}
            {props.row.akteName}
          </span>
          <Show when={props.person}>
            <span class="block text-muted-foreground text-sm">
              {m.assignee()}: {personName(props.row.assignee)}
            </span>
          </Show>
        </span>
        <Icon icon={ChevronRight} class="text-muted-foreground" />
      </Link>
    </li>
  );
};

/** Open deadlines and tasks. Own ones have a box to complete them, the others lead to the case. */
export const OpenList = (props: {
  rows: Row[];
  details: Map<string, Detail>;
  today: string;
  /** Also shows who takes care of it */
  person?: boolean;
  ticks: Ticks;
}) => (
  <List>
    <For each={props.rows} keyed={(row) => `${row.kind} ${row.id}`}>
      {(row) => (
        <OpenRow
          row={row()}
          detail={props.details.get(row().id)}
          today={props.today}
          person={props.person ?? false}
          ticks={props.ticks}
        />
      )}
    </For>
  </List>
);

const problemText = { outdated: m.details_outdated, incomplete: m.details_incomplete };

/** Entries without a box because their case is missing or differs. That must not look intended. */
export const OpenProblem = (props: { problems: Problem[] }) => (
  <Show when={props.problems.length}>
    <div class="mb-3">
      <For each={props.problems}>
        {(problem) => <p class="mb-2 text-sm">{problemText[problem]()}</p>}
      </For>
      <RetryButton />
    </div>
  </Show>
);

/** What came of the last tick. The line is always there, so screen readers notice the change. */
export const TickMessages = (props: { ticks: Ticks }) => (
  <>
    <Show when={props.ticks.error()}>
      <p role="alert" class="mb-2 text-danger text-sm">
        {props.ticks.error()}
      </p>
    </Show>
    <p role="status" class="mb-2 text-sm empty:mb-0">
      {props.ticks.notice()}
    </p>
  </>
);
