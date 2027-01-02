import { Link } from "@tanstack/solid-router";
import {
  actionsClass,
  Button,
  checkboxClass,
  checkClass,
  formClass,
  hintClass,
  linkTargetClass,
  typedTextClass,
} from "@zuwendung/ui";
import { createSignal, For, Show, untrack } from "solid-js";
import { obligationKinds } from "../../../../packages/foerderung/src/report.ts";
import { FormState } from "../antrag/form-state.tsx";
import { busyState, Messages, Section } from "../antrag/parts.tsx";
import { createWorkAction, type Work, type WorkAction } from "../deadlines/work.ts";
import { focus } from "../forms.tsx";
import { giveUp } from "../frame/give-up.ts";
import { timestampLabel } from "../funding.ts";
import { kindLabels } from "../granted/labels.ts";
import type { ObligationKind } from "../granted/types.ts";
import { m } from "../paraglide/messages.js";
import { type Close, Editable, noticeOf } from "./editing.tsx";
import { Area, Input, Select } from "./fields.tsx";
import { createTracked } from "./tracked.ts";
import type { ExpectedDuty } from "./types.ts";

type Props = { work: Work; duty: ExpectedDuty; action: WorkAction };
type FormProps = Omit<Props, "action"> & { close: Close };

const heading = (duty: ExpectedDuty) => `abgleich-${duty.id}`;
const path = (duty: ExpectedDuty, verb: string) =>
  `/erwartete-pflichten/${encodeURIComponent(duty.id)}/${verb}`;

/** Date and source come from the notice and start empty, the rest starts as announced. */
const createAdopt = (props: FormProps) => {
  const duty = () => props.duty;
  const name = untrack(() => `${m.matching_title()}: ${duty().title}`);
  return createTracked(props.work, name, {
    due: { label: m.matching_due(), stored: () => "" },
    source: { label: m.matching_source(), stored: () => "" },
    kind: {
      label: m.obligation_kind(),
      stored: () => duty().kind,
      show: (value) => kindLabels[value as ObligationKind](),
    },
    title: { label: m.entry_title(), stored: () => duty().title },
    requirements: { label: m.obligation_requirements(), stored: () => duty().requirements },
    receipts: {
      label: m.obligation_receipts(),
      stored: () => (duty().includeReceipts ? "ja" : ""),
      show: (value) => (value ? m.answer_yes() : m.answer_no()),
    },
  });
};

const Changes = (props: { fields: ReturnType<typeof createAdopt>["fields"] }) => (
  <>
    <Select
      label={m.obligation_kind()}
      field={props.fields.kind}
      options={obligationKinds.map((kind) => [kind, kindLabels[kind]()] as const)}
    />
    <Input label={m.entry_title()} field={props.fields.title} required maxlength={200} />
    <Area label={m.obligation_requirements()} field={props.fields.requirements} maxlength={5000} />
    <label class={checkClass}>
      <input
        class={checkboxClass}
        type="checkbox"
        checked={props.fields.receipts.value() === "ja"}
        onChange={(event) => props.fields.receipts.set(event.currentTarget.checked ? "ja" : "")}
      />
      {m.obligation_receipts()}
    </label>
  </>
);

const Adopt = (props: FormProps) => {
  const action = createWorkAction(props.work);
  const form = createAdopt(props);
  const f = form.fields;
  const [changing, setChanging] = createSignal(false);
  const toggle = () => {
    if (changing())
      for (const field of [f.kind, f.title, f.requirements, f.receipts]) field.discard();
    setChanging(!changing());
  };
  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    const sent = form.values();
    const { receipts, due, ...fields } = sent;
    const { version } = props.duty;
    const body = { ...fields, due: due || null, includeReceipts: receipts === "ja", version };
    const options = {
      conflict: form.conflict,
      settle: () => form.settle(sent),
      errors: { duplicate: m.matching_duplicate },
    };
    if (await action.send(path(props.duty, "uebernehmen"), "POST", body, options))
      props.close(noticeOf(action));
  };
  const label = () =>
    changing()
      ? m.matching_adopt_changed({ name: props.duty.title })
      : m.matching_adopt({ name: props.duty.title });
  return (
    <form
      class={formClass}
      onSubmit={submit}
      aria-label={m.matching_adopt({ name: props.duty.title })}
    >
      <Input label={m.matching_due()} field={f.due} type="date" />
      <Input label={m.matching_source()} field={f.source} required maxlength={1000} />
      <Show when={changing()}>
        <Changes fields={f} />
      </Show>
      <FormState focusId={heading(props.duty)} entries={form.states()} />
      <div class={actionsClass}>
        <Button type="submit" aria-disabled={busyState(action)}>
          {label()}
        </Button>
        <Button aria-expanded={changing() ? "true" : "false"} onClick={toggle}>
          {m.matching_change({ name: props.duty.title })}
        </Button>
        <Button
          onClick={async () => {
            if (!(await giveUp(form))) return;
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

const Discard = (props: FormProps) => {
  const action = createWorkAction(props.work);
  const form = createTracked(
    props.work,
    untrack(() => `${m.matching_title()}: ${props.duty.title}`),
    { reason: { label: m.matching_reason(), stored: () => "" } },
  );
  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    const sent = form.values();
    const options = { settle: () => form.settle(sent) };
    const body = { ...sent, version: props.duty.version };
    if (await action.send(path(props.duty, "verwerfen"), "POST", body, options))
      props.close(noticeOf(action));
  };
  return (
    <form
      class={formClass}
      onSubmit={submit}
      aria-label={m.matching_discard({ name: props.duty.title })}
    >
      <Area
        label={m.matching_reason()}
        hint={m.matching_discard_hint()}
        field={form.fields.reason}
        required
        maxlength={1000}
        rows={2}
      />
      <FormState focusId={heading(props.duty)} entries={form.states()} />
      <div class={actionsClass}>
        <Button type="submit" aria-disabled={busyState(action)}>
          {m.matching_discard({ name: props.duty.title })}
        </Button>
        <Button
          onClick={async () => {
            if (!(await giveUp(form))) return;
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

const decisionLabels = {
  uebernommen: m.matching_adopted,
  geaendert: m.matching_adopted_changed,
  verworfen: m.matching_discarded,
};

const Decided = (props: Props & { match: NonNullable<ExpectedDuty["match"]> }) => {
  const reopen = async () => {
    const target = heading(props.duty);
    if (await props.action.send(path(props.duty, "oeffnen"), "POST", {})) focus(target);
  };
  return (
    <>
      <p>
        <strong>{decisionLabels[props.match.decision]()}</strong>
      </p>
      <Show when={props.match.changedSince}>
        <p>
          <strong>{m.matching_changed_since()}</strong>
        </p>
      </Show>
      <p class={hintClass}>
        {m.by_at({ name: props.match.decidedBy, date: timestampLabel(props.match.decidedAt) })}
      </p>
      <Show
        when={props.match.decision === "verworfen"}
        fallback={
          <a class={linkTargetClass} href="#pflichten">
            {m.matching_show()}
          </a>
        }
      >
        <p class={typedTextClass}>{props.match.reason}</p>
        <div class={actionsClass}>
          <Button
            aria-label={m.matching_reopen({ name: props.duty.title })}
            aria-disabled={busyState(props.action)}
            onClick={() => void reopen()}
          >
            {m.reopen_action()}
          </Button>
        </div>
      </Show>
    </>
  );
};

const Item = (props: Props & { trefferId: string | null }) => (
  <li class="grid grid-cols-1 gap-3 border-border border-t py-3 wrap-anywhere">
    <h3 id={heading(props.duty)} tabindex={-1} class={typedTextClass}>
      {props.duty.title}
    </h3>
    <p class={`${hintClass} ${typedTextClass}`}>
      {kindLabels[props.duty.kind]()} · {m.duty_timing()}: {props.duty.timing}
    </p>
    <p class={typedTextClass}>
      {m.condition_source()}: {props.duty.source}
    </p>
    <p class={typedTextClass}>
      {m.obligation_requirements()}: {props.duty.requirements || m.unknown()}
    </p>
    <Show when={props.duty.includeReceipts}>
      <p>{m.obligation_with_receipts()}</p>
    </Show>
    <Show
      when={props.duty.match}
      fallback={
        <Show
          when={props.duty.state === "bestaetigt"}
          fallback={
            <p>
              <strong>{m.matching_unconfirmed()}</strong>{" "}
              <Show when={props.trefferId}>
                {(id) => (
                  <Link class={linkTargetClass} to="/treffer/$id" params={{ id: id() }}>
                    {m.open_lead()}
                  </Link>
                )}
              </Show>
            </p>
          }
        >
          <Editable
            headingId={heading(props.duty)}
            action={props.action}
            forms={[
              {
                label: m.adopt_action(),
                name: m.matching_adopt({ name: props.duty.title }),
                children: (close) => <Adopt work={props.work} duty={props.duty} close={close} />,
              },
              {
                label: m.discard_action(),
                name: m.matching_discard({ name: props.duty.title }),
                children: (close) => <Discard work={props.work} duty={props.duty} close={close} />,
              },
            ]}
          />
        </Show>
      }
    >
      {(match) => (
        <Decided work={props.work} duty={props.duty} action={props.action} match={match()} />
      )}
    </Show>
  </li>
);

/** Every expected duty of the programme against the notice, one by one. */
export const MatchingSection = (props: {
  work: Work;
  trefferId: string | null;
  duties: ExpectedDuty[];
}) => {
  const action = createWorkAction(props.work);
  return (
    <Section id="abgleich" title={m.matching_title()}>
      <p class={hintClass}>{m.matching_hint()}</p>
      <ul class="grid grid-cols-1">
        <For each={props.duties} keyed={(entry) => entry.id}>
          {(entry) => (
            <Item work={props.work} trefferId={props.trefferId} duty={entry()} action={action} />
          )}
        </For>
      </ul>
      <Messages action={action} />
    </Section>
  );
};
