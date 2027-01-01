import { Link } from "@tanstack/solid-router";
import { linkClass, Menu } from "@zuwendung/ui";
import type { Element } from "solid-js";
import { Show } from "solid-js";
import type { RecordSummary } from "../funding.ts";
import { StatusBadge } from "../lists/parts.tsx";
import { m } from "../paraglide/messages.js";

/** Way back, name, giver and state of a programme or a case, with its rare actions */
export const RecordHead = (props: {
  group: "treffer" | "akten";
  row: RecordSummary;
  badges?: Element;
  /** Entries of the menu. Without any there is no menu. */
  menu?: Element;
  hasMenu: boolean;
}) => (
  <header>
    {/* On a phone the bar at the top already leads back. */}
    <p class="hidden min-w-0 items-center gap-2 text-sm md:flex">
      <Link
        to={props.group === "treffer" ? "/treffer" : "/akten"}
        class={`${linkClass} inline-flex min-h-11 min-w-11 shrink-0 items-center`}
      >
        {props.group === "treffer" ? m.leads() : m.cases()}
      </Link>
      <span class="min-w-0 truncate text-muted-foreground">/ {props.row.name}</span>
    </p>
    <div class="flex items-start justify-between gap-2">
      <h1
        class="min-w-0 text-balance pt-1 font-semibold font-title text-[1.75rem]/[2.125rem] wrap-anywhere md:text-2xl"
        id="funding-heading"
        tabindex={-1}
      >
        {props.row.name}
      </h1>
      <Show when={props.hasMenu}>
        <Menu label={m.more_actions()}>{props.menu}</Menu>
      </Show>
    </div>
    <div class="mt-2 flex flex-wrap items-center gap-2">
      <span class="text-muted-foreground text-sm wrap-anywhere">
        {props.row.giver ?? m.unknown()}
      </span>
      <StatusBadge status={props.row.status} />
      {props.badges}
    </div>
  </header>
);

/**
 * The next step comes first, the most important numbers follow it on a phone and stand beside it
 * where there is room.
 */
export const RecordLayout = (props: {
  head: Element;
  /** What someone must know before anything else, mostly empty */
  notices?: Element;
  step: Element;
  glance: Element;
  children: Element;
}) => (
  <>
    {props.head}
    {props.notices}
    <div class="mt-4 grid grid-cols-1 gap-x-10 lg:grid-cols-[minmax(0,1fr)_16rem] lg:grid-rows-[auto_1fr]">
      <div class="min-w-0">{props.step}</div>
      <aside
        aria-labelledby="at-a-glance"
        class="mt-6 min-w-0 lg:mt-0 lg:row-span-2 lg:border-border lg:border-l lg:pl-6"
      >
        {props.glance}
      </aside>
      <div class="min-w-0">{props.children}</div>
    </div>
  </>
);
