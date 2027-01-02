import { factsClass, linkClass } from "@zuwendung/ui";
import type { Element } from "solid-js";
import { Show } from "solid-js";
import { source } from "../../../../packages/foerderung/src/fields.ts";
import { amountLabel, dateLabel, deadlineLabel, type RecordSummary } from "../funding.ts";
import { m } from "../paraglide/messages.js";

/** The numbers someone looks for first. What nobody stored is called unclear. */
export const Glance = (props: {
  row: RecordSummary;
  today: string;
  /** Further pairs of name and value */
  facts?: Element;
  links?: Element;
}) => (
  <>
    <h2 id="at-a-glance" class="mb-3 font-semibold">
      {m.at_a_glance()}
    </h2>
    <dl class={factsClass}>
      <div>
        <dt>{m.deadline()}</dt>
        <dd>{deadlineLabel(props.row, props.today)}</dd>
      </div>
      <div>
        <dt>{m.amount()}</dt>
        <dd>{amountLabel(props.row)}</dd>
      </div>
      {props.facts}
      <div>
        <dt>{m.source_checked()}</dt>
        <dd>{props.row.checkedAt ? dateLabel(props.row.checkedAt) : m.unknown()}</dd>
      </div>
    </dl>
    <div class="mt-2 flex flex-wrap gap-x-4 text-sm *:inline-flex *:min-h-tap *:items-center lg:flex-col">
      <Show
        when={props.row.sourceUrl && source(props.row.sourceUrl)?.href}
        fallback={<p class="text-muted-foreground">{m.no_source()}</p>}
      >
        {(url) => (
          <a class={linkClass} href={url()}>
            {m.open_source()}
          </a>
        )}
      </Show>
      {props.links}
    </div>
  </>
);
