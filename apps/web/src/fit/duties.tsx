import {
  actionsClass,
  Button,
  checkboxClass,
  checkClass,
  formClass,
  hintClass,
  typedTextClass,
} from "@zuwendung/ui";
import { For, Show, untrack } from "solid-js";
import { obligationKinds } from "../../../../packages/foerderung/src/report.ts";
import { FormState } from "../antrag/form-state.tsx";
import { busyState, Messages, Section } from "../antrag/parts.tsx";
import { createWorkAction, type Work, type WorkAction } from "../deadlines/work.ts";
import { focus } from "../forms.tsx";
import { ask } from "../frame/ask.tsx";
import { giveUp } from "../frame/give-up.ts";
import { kindLabels } from "../granted/labels.ts";
import type { ObligationKind } from "../granted/types.ts";
import { m } from "../paraglide/messages.js";
import { type Close, Editable, NewEntry, noticeOf } from "./editing.tsx";
import { Area, Input, Select } from "./fields.tsx";
import type { ProgramData } from "./load.ts";
import { createTracked } from "./tracked.ts";
import type { Duty } from "./types.ts";

type FormProps = { work: Work; path: string; duty?: Duty; close: Close };

const createDutyForm = (props: FormProps) => {
  const current = () => props.duty;
  return createTracked(props.work, untrack(() => current()?.title) ?? m.duty_new(), {
    kind: {
      label: m.obligation_kind(),
      stored: () => current()?.kind ?? "zwischenbericht",
      show: (value) => kindLabels[value as ObligationKind](),
    },
    title: { label: m.entry_title(), stored: () => current()?.title ?? "" },
    timing: { label: m.duty_timing(), stored: () => current()?.timing ?? "" },
    source: { label: m.condition_source(), stored: () => current()?.source ?? "" },
    requirements: {
      label: m.obligation_requirements(),
      stored: () => current()?.requirements ?? "",
    },
    receipts: {
      label: m.obligation_receipts(),
      stored: () => (current()?.includeReceipts ? "ja" : ""),
      show: (value) => (value ? m.answer_yes() : m.answer_no()),
    },
  });
};

const DutyForm = (props: FormProps) => {
  const action = createWorkAction(props.work);
  const form = createDutyForm(props);
  const f = form.fields;
  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    const sent = form.values();
    const { receipts, ...fields } = sent;
    const body = { ...fields, includeReceipts: receipts === "ja" };
    const options = { conflict: form.conflict, settle: () => form.settle(sent) };
    const entry = props.duty;
    const saved = entry
      ? await action.send(
          `${props.path}/${encodeURIComponent(entry.id)}`,
          "PUT",
          { ...body, version: entry.version },
          options,
        )
      : await action.send(props.path, "POST", body, { ...options, creating: true });
    if (saved && !form.dirty()) props.close(noticeOf(action));
  };
  return (
    <form
      class={formClass}
      onSubmit={submit}
      aria-label={props.duty ? m.duty_edit() : m.duty_new()}
    >
      <Select
        label={m.obligation_kind()}
        field={f.kind}
        options={obligationKinds.map((kind) => [kind, kindLabels[kind]()] as const)}
      />
      <Input label={m.entry_title()} field={f.title} required maxlength={200} />
      <Input label={m.duty_timing()} field={f.timing} required maxlength={500} />
      <Input label={m.condition_source()} field={f.source} required maxlength={500} />
      <Area label={m.obligation_requirements()} field={f.requirements} maxlength={5000} />
      <label class={checkClass}>
        <input
          class={checkboxClass}
          type="checkbox"
          checked={f.receipts.value() === "ja"}
          onChange={(event) => f.receipts.set(event.currentTarget.checked ? "ja" : "")}
        />
        {m.obligation_receipts()}
      </label>
      <FormState focusId="erwartete-pflichten" entries={form.states()} />
      <div class={actionsClass}>
        <Button type="submit" aria-disabled={busyState(action)}>
          {props.duty ? m.duty_save() : m.duty_add()}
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

const Item = (props: { work: Work; path: string; duty: Duty; action: WorkAction }) => {
  const heading = () => `programmpflicht-${props.duty.id}`;
  const one = () => `${props.path}/${encodeURIComponent(props.duty.id)}`;
  const send = async (suffix: string, method: string, target: string) => {
    const body = { version: props.duty.version };
    if (await props.action.send(`${one()}${suffix}`, method, body)) focus(target);
  };
  const remove = async () => {
    if (!(await ask(m.duty_remove_confirm({ name: props.duty.title }), m.remove_action()))) return;
    void send("", "DELETE", "erwartete-pflichten");
  };
  return (
    <li class="grid grid-cols-1 gap-3 border-border border-t py-3 wrap-anywhere">
      <h3 id={heading()} tabindex={-1} class={typedTextClass}>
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
      <Show when={props.duty.state === "vorschlag"}>
        <p>
          <strong>{m.proposal()}</strong>
          <Show when={props.duty.accessName}>
            {(access) => <> · {m.via_access({ access: access() })}</>}
          </Show>
        </p>
        <Button
          aria-disabled={busyState(props.action)}
          onClick={() => void send("/bestaetigen", "POST", heading())}
        >
          {m.duty_confirm({ name: props.duty.title })}
        </Button>
      </Show>
      <Editable
        headingId={heading()}
        action={props.action}
        forms={[
          {
            label: m.edit_action(),
            name: m.entry_edit_name({ name: props.duty.title }),
            children: (close) => (
              <DutyForm work={props.work} path={props.path} duty={props.duty} close={close} />
            ),
          },
        ]}
        after={
          <Button
            variant="ghost"
            aria-label={m.entry_remove({ name: props.duty.title })}
            aria-disabled={busyState(props.action)}
            onClick={() => void remove()}
          >
            {m.delete_action()}
          </Button>
        }
      />
    </li>
  );
};

export const DutiesSection = (props: { work: Work; data: ProgramData }) => {
  const action = createWorkAction(props.work);
  const path = () => `/treffer/${encodeURIComponent(props.data.row.id)}/programmpflichten`;
  return (
    <Section id="erwartete-pflichten" title={m.duties_title()}>
      <p class={hintClass}>{m.duties_hint()}</p>
      <Show when={props.data.fit.obligations.length} fallback={<p>{m.duties_empty()}</p>}>
        <ul class="grid grid-cols-1">
          <For each={props.data.fit.obligations} keyed={(entry) => entry.id}>
            {(entry) => <Item work={props.work} path={path()} duty={entry()} action={action} />}
          </For>
        </ul>
      </Show>
      <Messages action={action} />
      <NewEntry id="programmpflicht-neu" label={m.duty_new()}>
        {(close) => <DutyForm work={props.work} path={path()} close={close} />}
      </NewEntry>
    </Section>
  );
};
