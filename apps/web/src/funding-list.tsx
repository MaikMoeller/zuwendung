import { Link } from "@tanstack/solid-router";
import { For, Show } from "solid-js";
import { source } from "../../../packages/foerderung/src/fields.ts";
import { ListSummary } from "./fit/summary.tsx";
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

export const RecordLink = (props: { group: "treffer" | "akten"; id: string; name: string }) => (
  <Show
    when={props.group === "treffer"}
    fallback={
      <Link to="/akten/$id" params={{ id: props.id }}>
        {props.name}
      </Link>
    }
  >
    <Link to="/treffer/$id" params={{ id: props.id }}>
      {props.name}
    </Link>
  </Show>
);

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

export const RecordList = (props: {
  group: "treffer" | "akten";
  rows: RecordSummary[];
  today: string;
  statuses: readonly (keyof typeof statusLabel)[];
  status: keyof typeof statusLabel;
  onFilter: (status: string) => void;
}) => (
  <>
    <h1>{props.group === "treffer" ? m.leads() : m.cases()}</h1>
    <div class="record-toolbar">
      <label>
        {m.status()}
        <select
          value={props.status}
          onChange={(event) => {
            const select = event.currentTarget;
            const requested = select.value;
            select.value = props.status;
            props.onFilter(requested);
          }}
        >
          <For each={props.statuses}>
            {(status) => <option value={status}>{statusLabel[status]()}</option>}
          </For>
        </select>
      </label>
      <Show
        when={props.group === "treffer"}
        fallback={
          <Link class="action-link primary" to="/akten/neu">
            {m.new_case()}
          </Link>
        }
      >
        <Link class="action-link primary" to="/treffer/neu">
          {m.new_lead()}
        </Link>
      </Show>
    </div>
    <Show
      when={props.rows.length}
      fallback={<p>{props.group === "treffer" ? m.lead_empty() : m.case_empty()}</p>}
    >
      <ul class="record-list">
        <For each={props.rows} keyed={(row) => row.id}>
          {(row) => (
            <li class="panel">
              <h2>
                <RecordLink group={props.group} id={row().id} name={row().name} />
              </h2>
              <p class="hint">
                {row().giver ?? m.unknown()} · {statusLabel[row().status]()}
              </p>
              <Facts row={row()} today={props.today} />
              <Show when={row().fit}>{(fit) => <ListSummary fit={fit()} />}</Show>
            </li>
          )}
        </For>
      </ul>
    </Show>
  </>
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
