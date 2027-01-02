import { Link } from "@tanstack/solid-router";
import {
  actionsClass,
  Button,
  buttonClass,
  controlClass,
  formClass,
  hintClass,
  labelClass,
  typedTextClass,
} from "@zuwendung/ui";
import { For, Show, untrack } from "solid-js";
import { createField, sameTrimmed } from "../antrag/field.ts";
import { FormState } from "../antrag/form-state.tsx";
import { busyState, Messages, Section } from "../antrag/parts.tsx";
import { Due } from "../deadlines/people.tsx";
import { createWorkAction, type Work, type WorkAction } from "../deadlines/work.ts";
import { type Close, Editable, NewEntry, noticeOf } from "../fit/editing.tsx";
import { focus } from "../forms.tsx";
import { ask } from "../frame/ask.tsx";
import { giveUp } from "../frame/give-up.ts";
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
    <p class={hintClass}>
      {kindLabels[props.obligation.kind]()} · {m.entry_due()}:{" "}
      <Due
        day={props.obligation.due}
        today={props.today}
        done={props.obligation.fulfilledAt !== null}
      />{" "}
      · {reportState(props.obligation)}
    </p>
    <p class={typedTextClass}>
      {m.obligation_source()}: {props.obligation.source || m.unknown()}
    </p>
    <p class={typedTextClass}>
      {m.obligation_requirements()}: {props.obligation.requirements || m.unknown()}
    </p>
    <Show when={props.obligation.includeReceipts}>
      <p>{m.obligation_with_receipts()}</p>
    </Show>
    <Show when={props.obligation.fulfilledAt}>
      {(at) => (
        <p class={typedTextClass}>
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
const Otherwise = (props: { work: Work; obligation: Obligation; close: Close }) => {
  const action = createWorkAction(props.work);
  const name = untrack(() => props.obligation.title);
  const note = props.work.inputs.track(
    `${name}: ${m.obligation_note()}`,
    createField(() => "", sameTrimmed),
  );
  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    const sent = note.value();
    const saved = await action.send(
      `/pflichten/${encodeURIComponent(props.obligation.id)}/erfuellt`,
      "POST",
      { version: props.obligation.version, note: sent },
      { settle: () => note.settle(sent) },
    );
    if (saved) props.close(noticeOf(action));
  };
  return (
    <form
      class={formClass}
      onSubmit={submit}
      aria-label={m.obligation_fulfil_name({ name: props.obligation.title })}
    >
      <label class={labelClass}>
        {m.obligation_note()}
        <textarea
          class={controlClass}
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
      <div class={actionsClass}>
        <Button type="submit" aria-disabled={busyState(action)}>
          {m.obligation_fulfil_name({ name: props.obligation.title })}
        </Button>
        <Button
          onClick={async () => {
            if (!(await giveUp(note))) return;
            props.close();
          }}
        >
          {m.cancel()}
        </Button>
      </div>
      <Messages action={action} />
    </form>
  );
};

const Item = (props: Props) => {
  const heading = () => `pflicht-${props.obligation.id}`;
  const path = () => `/pflichten/${encodeURIComponent(props.obligation.id)}`;
  const done = () => props.obligation.fulfilledAt !== null;
  const sent = () => props.obligation.report.submission?.status === "sent";
  const reopen = async () => {
    const question = m.obligation_reopen_confirm({ name: props.obligation.title });
    if (!(await ask(question, m.reopen_action()))) return;
    const target = heading();
    const body = { version: props.obligation.version };
    if (await props.action.send(`${path()}/oeffnen`, "POST", body)) focus(target);
  };
  const remove = async () => {
    if (!(await ask(m.entry_remove_confirm({ name: props.obligation.title }), m.delete_action())))
      return;
    const body = { version: props.obligation.version };
    if (await props.action.send(path(), "DELETE", body)) focus("pflichten");
  };
  return (
    <li class="grid grid-cols-1 gap-3 border-border border-t py-3 wrap-anywhere">
      <h3 id={heading()} tabindex={-1} class={typedTextClass}>
        {props.obligation.title}
      </h3>
      <Facts obligation={props.obligation} today={props.today} />
      <p>
        <Link
          class={buttonClass({ variant: "ghost" })}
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
            <div class={actionsClass}>
              <Button
                aria-label={m.entry_reopen({ name: props.obligation.title })}
                aria-disabled={busyState(props.action)}
                onClick={() => void reopen()}
              >
                {m.reopen_action()}
              </Button>
            </div>
          </Show>
        }
      >
        <Editable
          headingId={heading()}
          action={props.action}
          forms={[
            {
              label: m.edit_action(),
              name: m.entry_edit_name({ name: props.obligation.title }),
              children: (close) => (
                <ObligationForm work={props.work} obligation={props.obligation} close={close} />
              ),
            },
            {
              label: m.obligation_fulfil(),
              name: m.obligation_fulfil_name({ name: props.obligation.title }),
              children: (close) => (
                <Otherwise work={props.work} obligation={props.obligation} close={close} />
              ),
            },
          ]}
          after={
            <Button
              variant="ghost"
              aria-label={m.entry_remove({ name: props.obligation.title })}
              aria-disabled={busyState(props.action)}
              onClick={() => void remove()}
            >
              {m.delete_action()}
            </Button>
          }
        />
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
        <ul class="grid grid-cols-1">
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
      <NewEntry id="pflicht-neu" label={m.obligation_new()}>
        {(close) => <ObligationForm work={props.work} close={close} />}
      </NewEntry>
    </Section>
  );
};
