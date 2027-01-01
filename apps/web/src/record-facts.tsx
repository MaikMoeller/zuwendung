import { cn, factsClass, hintClass, linkClass, typedTextClass } from "@zuwendung/ui";
import { Show } from "solid-js";
import { source } from "../../../packages/foerderung/src/fields.ts";
import {
  amountLabel,
  dateLabel,
  deadlineLabel,
  type Fields,
  kindLabel,
  type RecordSummary,
  statusLabel,
} from "./funding.ts";
import { m } from "./paraglide/messages.js";

export const Facts = (props: { row: Fields; today: string }) => (
  <dl class={factsClass}>
    <div>
      <dt>{m.deadline()}</dt>
      <dd>{deadlineLabel(props.row, props.today)}</dd>
    </div>
    <div>
      <dt>{m.amount()}</dt>
      <dd>{amountLabel(props.row)}</dd>
    </div>
    <div>
      <dt>{m.source()}</dt>
      <dd>
        <Show
          when={props.row.sourceUrl && source(props.row.sourceUrl)?.href}
          fallback={m.no_source()}
        >
          {(url) => (
            <a class={cn(linkClass, "inline-flex min-h-tap items-center")} href={url()}>
              {url()}
            </a>
          )}
        </Show>
      </dd>
    </div>
    <div>
      <dt>{m.checked_at()}</dt>
      <dd>{props.row.checkedAt ? dateLabel(props.row.checkedAt) : m.unknown()}</dd>
    </div>
  </dl>
);

export const RecordFacts = (props: { row: RecordSummary; today: string }) => (
  <section
    class="mb-6 grid grid-cols-1 min-w-0 gap-4 *:[button]:justify-self-start"
    aria-label={m.funding_details()}
  >
    <p>
      {m.status()} · <strong>{statusLabel[props.row.status]()}</strong>
    </p>
    <dl class={factsClass}>
      <div>
        <dt>{m.giver()}</dt>
        <dd>{props.row.giver ?? m.unknown()}</dd>
      </div>
      <div>
        <dt>{m.kind()}</dt>
        <dd>{props.row.kind ? kindLabel[props.row.kind]() : m.unknown()}</dd>
      </div>
    </dl>
    <Facts row={props.row} today={props.today} />
    <p class={hintClass}>{m.rationale()}</p>
    <p class={typedTextClass}>{props.row.rationale ?? m.unknown()}</p>
  </section>
);
