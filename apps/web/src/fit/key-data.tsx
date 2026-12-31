import { createSignal, Show } from "solid-js";
import { FormState } from "../antrag/form-state.tsx";
import { busyState, Messages, Section } from "../antrag/parts.tsx";
import { createWorkAction, type Work } from "../deadlines/work.ts";
import { focus } from "../forms.tsx";
import { dateLabel } from "../funding.ts";
import { m } from "../paraglide/messages.js";
import { Area, Input, Select } from "./fields.tsx";
import type { ProgramData } from "./load.ts";
import { createTracked } from "./tracked.ts";

type Row = ProgramData["row"];
type Props = { work: Work; data: ProgramData };

/** One choice stands for the deadline state and the rule of the server. */
const deadlineKind = (row: Row) => {
  if (row.deadlineRule) return row.deadlineRule;
  if (row.deadlineState === "bekannt") return "fest";
  return row.deadlineState;
};
const kinds = (): [string, string][] => [
  ["unklar", m.unknown()],
  ["fest", m.deadline_fixed()],
  ["jaehrlich", m.deadline_yearly()],
  ["fenster", m.deadline_window()],
  ["laufend", m.ongoing()],
  ["pausiert", m.deadline_paused()],
];
const kindText = (value: string) => new Map(kinds()).get(value) ?? value;
const dated = (kind: string) => ["fest", "jaehrlich", "fenster"].includes(kind);
const yesNo = (value: string | null) =>
  value === "ja" ? m.answer_yes() : value === "nein" ? m.answer_no() : m.unknown();

const fact = (value: string | null) => value ?? m.unknown();

const Facts = (props: { data: ProgramData }) => {
  const row = () => props.data.row;
  const rate = () => row().fundingRate;
  const effort = () => row().effort;
  return (
    <>
      <dl class="facts">
        <div>
          <dt>{m.key_funding_type()}</dt>
          <dd class="record-text">{fact(row().fundingType)}</dd>
        </div>
        <div>
          <dt>{m.key_rate()}</dt>
          <dd>{rate() === null ? m.unknown() : `${rate()} %`}</dd>
        </div>
        <div>
          <dt>{m.key_own_share()}</dt>
          <dd class="record-text">{fact(row().ownShare)}</dd>
        </div>
        <div>
          <dt>{m.key_eligible()}</dt>
          <dd class="record-text">{fact(row().eligibleCosts)}</dd>
        </div>
        <div>
          <dt>{m.key_early_start()}</dt>
          <dd>{yesNo(row().earlyStart)}</dd>
        </div>
        <div>
          <dt>{m.key_reporting()}</dt>
          <dd class="record-text">{fact(row().reportingDuties)}</dd>
        </div>
        <div>
          <dt>{m.key_effort()}</dt>
          <dd>{effort() === null ? m.unknown() : m.key_effort_of({ effort: effort() ?? 0 })}</dd>
        </div>
        <div>
          <dt>{m.deadline_kind()}</dt>
          <dd>
            {kindText(deadlineKind(row()))}
            <Show when={row().deadlineRule === "fenster"}>
              <br />
              {m.deadline_window_range({
                from: row().deadlineFrom ? dateLabel(row().deadlineFrom ?? "") : m.unknown(),
                to: row().deadline ? dateLabel(row().deadline ?? "") : m.unknown(),
              })}
            </Show>
          </dd>
        </div>
      </dl>
      <Show when={props.data.fit.nextDeadlineUnconfirmed}>
        <p>
          <strong>{m.deadline_unconfirmed()}</strong>
        </p>
      </Show>
    </>
  );
};

const createKeyForm = (props: Props) => {
  const row = () => props.data.row;
  const text = (value: () => string | number | null) => () => String(value() ?? "");
  return createTracked(props.work, m.key_title(), {
    fundingType: { label: m.key_funding_type(), stored: text(() => row().fundingType) },
    fundingRate: { label: m.key_rate(), stored: text(() => row().fundingRate) },
    ownShare: { label: m.key_own_share(), stored: text(() => row().ownShare) },
    eligibleCosts: { label: m.key_eligible(), stored: text(() => row().eligibleCosts) },
    earlyStart: {
      label: m.key_early_start(),
      stored: text(() => row().earlyStart),
      show: yesNo,
    },
    reportingDuties: { label: m.key_reporting(), stored: text(() => row().reportingDuties) },
    effort: { label: m.key_effort(), stored: text(() => row().effort) },
    kind: { label: m.deadline_kind(), stored: () => deadlineKind(row()), show: kindText },
    deadline: { label: m.key_deadline(), stored: text(() => row().deadline) },
    deadlineFrom: { label: m.key_window_from(), stored: text(() => row().deadlineFrom) },
  });
};

const body = (sent: Record<string, string>) => {
  const optional = (value = "") => value.trim() || null;
  const number = (value = "") => (value.trim() ? Number(value) : null);
  const kind = sent.kind ?? "unklar";
  const date = dated(kind) ? sent.deadline || null : null;
  const state = dated(kind) ? (date ? "bekannt" : "unklar") : kind === "laufend" ? kind : "unklar";
  const rule =
    kind === "pausiert" || ((kind === "jaehrlich" || kind === "fenster") && date) ? kind : null;
  return {
    fundingType: optional(sent.fundingType),
    fundingRate: number(sent.fundingRate),
    ownShare: optional(sent.ownShare),
    eligibleCosts: optional(sent.eligibleCosts),
    earlyStart: sent.earlyStart || null,
    reportingDuties: optional(sent.reportingDuties),
    effort: number(sent.effort),
    deadlineState: state,
    deadline: date,
    deadlineRule: rule,
    deadlineFrom: rule === "fenster" ? sent.deadlineFrom || null : null,
  };
};

const KeyForm = (props: Props & { close: () => void }) => {
  const action = createWorkAction(props.work);
  const form = createKeyForm(props);
  const f = form.fields;
  const close = () => {
    props.close();
    focus("eckdaten");
  };
  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    const sent = form.values();
    // A jaehrlich or window rule without its date would be dropped without a word.
    if ((sent.kind === "jaehrlich" || sent.kind === "fenster") && !sent.deadline)
      return void action.setError(m.deadline_date_needed());
    const saved = await action.send(
      `/treffer/${encodeURIComponent(props.data.row.id)}/eckdaten`,
      "PUT",
      { ...body(sent), version: props.data.row.version },
      { conflict: form.conflict, settle: () => form.settle(sent) },
    );
    if (saved && !form.dirty()) close();
  };
  return (
    <form onSubmit={submit} aria-label={m.key_edit()}>
      <Input label={m.key_funding_type()} field={f.fundingType} maxlength={500} />
      <Input label={m.key_rate()} field={f.fundingRate} inputmode="numeric" maxlength={3} />
      <Area label={m.key_own_share()} field={f.ownShare} maxlength={1000} rows={2} />
      <Area label={m.key_eligible()} field={f.eligibleCosts} maxlength={2000} />
      <Select
        label={m.key_early_start()}
        field={f.earlyStart}
        options={[
          ["", m.unknown()],
          ["ja", m.answer_yes()],
          ["nein", m.answer_no()],
        ]}
      />
      <Area label={m.key_reporting()} field={f.reportingDuties} maxlength={2000} />
      <Select
        label={m.key_effort()}
        field={f.effort}
        options={[
          ["", m.unknown()],
          ...["1", "2", "3", "4", "5"].map((value) => [value, value] as const),
        ]}
      />
      <Select label={m.deadline_kind()} field={f.kind} options={kinds()} />
      <Show when={f.kind.value() === "fenster"}>
        <Input label={m.key_window_from()} field={f.deadlineFrom} type="date" />
      </Show>
      <Show when={dated(f.kind.value())}>
        <Input label={m.key_deadline()} field={f.deadline} type="date" />
      </Show>
      <FormState focusId="eckdaten" entries={form.states()} />
      <div class="record-actions">
        <button type="submit" aria-disabled={busyState(action)}>
          {m.key_save()}
        </button>
        <button
          type="button"
          onClick={() => {
            form.discard();
            close();
          }}
        >
          {m.cancel()}
        </button>
      </div>
      <Messages action={action} />
    </form>
  );
};

export const KeyDataSection = (props: Props) => {
  const [editing, setEditing] = createSignal(false);
  return (
    <Section id="eckdaten" title={m.key_title()}>
      <Facts data={props.data} />
      <Show
        when={editing()}
        fallback={
          <button type="button" onClick={() => setEditing(true)}>
            {m.key_edit()}
          </button>
        }
      >
        <KeyForm work={props.work} data={props.data} close={() => setEditing(false)} />
      </Show>
    </Section>
  );
};
