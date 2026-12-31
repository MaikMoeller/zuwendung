import { Link } from "@tanstack/solid-router";
import { createSignal, For, Show, untrack } from "solid-js";
import { createField, sameTrimmed } from "../antrag/field.ts";
import { FormState } from "../antrag/form-state.tsx";
import { busyState, Messages, Section } from "../antrag/parts.tsx";
import { Due } from "../deadlines/people.tsx";
import { createWorkAction, type Work, type WorkAction } from "../deadlines/work.ts";
import { focus } from "../forms.tsx";
import { timestampLabel } from "../funding.ts";
import { m } from "../paraglide/messages.js";
import { kindLabels } from "./labels.ts";
import { ObligationForm } from "./obligation-form.tsx";
import type { Obligation } from "./types.ts";

type Props = { work: Work; obligation: Obligation; today: string; action: WorkAction };

const reportState = ({ report: { approved, submission } }: Obligation) => {
  if (submission?.status === "sent") return m.report_state_sent();
  if (submission?.status === "sending") return m.report_state_sending();
  if (submission?.status === "uncertain") return m.report_state_uncertain();
  return approved ? m.report_state_approved() : m.report_state_open();
};

const Facts = (props: { obligation: Obligation; today: string }) => (
  <>
    <p class="hint">
      {kindLabels[props.obligation.kind]()} · {m.entry_due()}:{" "}
      <Due
        day={props.obligation.due}
        today={props.today}
        done={props.obligation.fulfilledAt !== null}
      />{" "}
      · {reportState(props.obligation)}
    </p>
    <p class="record-text">
      {m.obligation_source()}: {props.obligation.source || m.unknown()}
    </p>
    <p class="record-text">
      {m.obligation_requirements()}: {props.obligation.requirements || m.unknown()}
    </p>
    <Show when={props.obligation.includeReceipts}>
      <p>{m.obligation_with_receipts()}</p>
    </Show>
    <Show when={props.obligation.fulfilledAt}>
      {(at) => (
        <p class="record-text">
          {m.entry_done_by({
            date: timestampLabel(at()),
            name: props.obligation.fulfilledBy ?? m.unknown(),
          })}
          <Show when={props.obligation.fulfilledNote}> · {props.obligation.fulfilledNote}</Show>
        </p>
      )}
    </Show>
  </>
);

/** Fulfilled in another way than by sending the report. */
const Otherwise = (props: Props) => {
  const name = untrack(() => props.obligation.title);
  const note = props.work.inputs.track(
    `${name}: ${m.obligation_note()}`,
    createField(() => "", sameTrimmed),
  );
  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    const sent = note.value();
    const target = `pflicht-${props.obligation.id}`;
    const saved = await props.action.send(
      `/pflichten/${encodeURIComponent(props.obligation.id)}/erfuellt`,
      "POST",
      { version: props.obligation.version, note: sent },
      { settle: () => note.settle(sent) },
    );
    if (saved) focus(target);
  };
  return (
    <form onSubmit={submit} aria-label={m.obligation_fulfil_name({ name: props.obligation.title })}>
      <label>
        {m.obligation_note()}
        <textarea
          rows={2}
          required
          maxlength={1000}
          value={note.value()}
          onInput={(event) => note.set(event.currentTarget.value)}
        />
      </label>
      <FormState
        focusId={`pflicht-${props.obligation.id}`}
        entries={[{ label: m.obligation_note(), field: note, stored: () => "" }]}
      />
      <button type="submit" aria-disabled={busyState(props.action)}>
        {m.obligation_fulfil_name({ name: props.obligation.title })}
      </button>
    </form>
  );
};

const Item = (props: Props) => {
  const [editing, setEditing] = createSignal(false);
  const heading = () => `pflicht-${props.obligation.id}`;
  const path = () => `/pflichten/${encodeURIComponent(props.obligation.id)}`;
  const done = () => props.obligation.fulfilledAt !== null;
  const sent = () => props.obligation.report.submission?.status === "sent";
  const reopen = async () => {
    const target = heading();
    const body = { version: props.obligation.version };
    if (await props.action.send(`${path()}/oeffnen`, "POST", body)) focus(target);
  };
  const remove = async () => {
    if (!window.confirm(m.entry_remove_confirm({ name: props.obligation.title }))) return;
    const body = { version: props.obligation.version };
    if (await props.action.send(path(), "DELETE", body)) focus("pflichten");
  };
  return (
    <li class="entry">
      <h3 id={heading()} tabindex={-1} class="record-text">
        {props.obligation.title}
      </h3>
      <Facts obligation={props.obligation} today={props.today} />
      <p>
        <Link
          class="action-link"
          to="/akten/$id/bericht/$obligationId"
          params={{ id: props.work.akteId, obligationId: props.obligation.id }}
        >
          {m.report_open_name({ name: props.obligation.title })}
        </Link>
      </p>
      <Show
        when={!done()}
        fallback={
          <Show when={!sent()}>
            <button
              type="button"
              aria-disabled={busyState(props.action)}
              onClick={() => void reopen()}
            >
              {m.entry_reopen({ name: props.obligation.title })}
            </button>
          </Show>
        }
      >
        <Show
          when={editing()}
          fallback={
            <div class="record-actions">
              <button
                type="button"
                id={`pflicht-edit-${props.obligation.id}`}
                onClick={() => setEditing(true)}
              >
                {m.entry_edit_name({ name: props.obligation.title })}
              </button>
              <button
                type="button"
                aria-disabled={busyState(props.action)}
                onClick={() => void remove()}
              >
                {m.entry_remove({ name: props.obligation.title })}
              </button>
            </div>
          }
        >
          <ObligationForm
            work={props.work}
            obligation={props.obligation}
            close={() => setEditing(false)}
          />
        </Show>
        <Otherwise {...props} />
      </Show>
    </li>
  );
};

export const ObligationsSection = (props: {
  work: Work;
  obligations: Obligation[];
  today: string;
}) => {
  const action = createWorkAction(props.work);
  return (
    <Section id="pflichten" title={m.obligations_title()}>
      <Show when={props.obligations.length} fallback={<p>{m.obligations_empty()}</p>}>
        <ul class="entry-list">
          <For each={props.obligations} keyed={(obligation) => obligation.id}>
            {(obligation) => (
              <Item
                work={props.work}
                obligation={obligation()}
                today={props.today}
                action={action}
              />
            )}
          </For>
        </ul>
      </Show>
      <Messages action={action} />
      <h3>{m.obligation_new()}</h3>
      <ObligationForm work={props.work} />
    </Section>
  );
};
