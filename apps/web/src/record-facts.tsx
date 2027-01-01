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
  <dl class="facts">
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
          {(url) => <a href={url()}>{url()}</a>}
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
  <section class="panel" aria-label={m.funding_details()}>
    <p>
      {m.status()} · <strong>{statusLabel[props.row.status]()}</strong>
    </p>
    <dl class="facts">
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
    <p class="hint">{m.rationale()}</p>
    <p class="record-text">{props.row.rationale ?? m.unknown()}</p>
  </section>
);
