import {
  actionsClass,
  Button,
  checkboxClass,
  checkClass,
  controlClass,
  formClass,
  labelClass,
} from "@zuwendung/ui";
import { For, Show, untrack } from "solid-js";
import { obligationKinds } from "../../../../packages/foerderung/src/report.ts";
import { createField, createForm, sameTrimmed } from "../antrag/field.ts";
import { FormState } from "../antrag/form-state.tsx";
import { busyState, Messages } from "../antrag/parts.tsx";
import { createWorkAction, type Work } from "../deadlines/work.ts";
import { focus } from "../forms.tsx";
import { dateLabel } from "../funding.ts";
import { m } from "../paraglide/messages.js";
import { kindLabels } from "./labels.ts";
import type { Obligation, ObligationKind } from "./types.ts";

type Props = { work: Work; obligation?: Obligation; close?: () => void };

const createObligationForm = (props: Props) => {
  const name = untrack(() => props.obligation?.title ?? m.obligation_new());
  const current = () => props.obligation;
  const stored = {
    kind: () => current()?.kind ?? "zwischenbericht",
    title: () => current()?.title ?? "",
    due: () => current()?.due ?? "",
    source: () => current()?.source ?? "",
    requirements: () => current()?.requirements ?? "",
    receipts: () => (current()?.includeReceipts ? "ja" : ""),
  };
  const labels = {
    kind: m.obligation_kind,
    title: m.entry_title,
    due: m.entry_due,
    source: m.obligation_source,
    requirements: m.obligation_requirements,
    receipts: m.obligation_receipts,
  };
  const text = {
    kind: (value: string) => kindLabels[value as ObligationKind](),
    due: (value: string) => (value ? dateLabel(value) : ""),
    receipts: (value: string) => (value ? m.answer_yes() : m.answer_no()),
  };
  const field = (key: keyof typeof stored) =>
    props.work.inputs.track(
      `${name}: ${labels[key]()}`,
      createField<string>(stored[key], sameTrimmed, text[key as keyof typeof text]),
    );
  const form = createForm({
    kind: field("kind"),
    title: field("title"),
    due: field("due"),
    source: field("source"),
    requirements: field("requirements"),
    receipts: field("receipts"),
  });
  const states = () =>
    (Object.keys(stored) as (keyof typeof stored)[]).map((key) => ({
      label: labels[key](),
      field: form.fields[key],
      stored: () => {
        const format = text[key as keyof typeof text];
        return format ? format(stored[key]()) : stored[key]();
      },
    }));
  return { form, states };
};

const ObligationFields = (props: {
  fields: ReturnType<typeof createObligationForm>["form"]["fields"];
}) => (
  <>
    <label class={labelClass}>
      {m.obligation_kind()}
      <select
        class={controlClass}
        value={props.fields.kind.value()}
        onChange={(event) => props.fields.kind.set(event.currentTarget.value)}
      >
        <For each={obligationKinds}>
          {(kind) => <option value={kind}>{kindLabels[kind]()}</option>}
        </For>
      </select>
    </label>
    <label class={labelClass}>
      {m.entry_title()}
      <input
        class={controlClass}
        required
        maxlength={200}
        value={props.fields.title.value()}
        onInput={(event) => props.fields.title.set(event.currentTarget.value)}
      />
    </label>
    <label class={labelClass}>
      {m.entry_due_optional()}
      <input
        class={controlClass}
        type="date"
        value={props.fields.due.value()}
        onInput={(event) => props.fields.due.set(event.currentTarget.value)}
      />
    </label>
    <label class={labelClass}>
      {m.obligation_source()}
      <input
        class={controlClass}
        maxlength={1000}
        value={props.fields.source.value()}
        onInput={(event) => props.fields.source.set(event.currentTarget.value)}
      />
    </label>
    <label class={labelClass}>
      {m.obligation_requirements()}
      <textarea
        class={controlClass}
        rows={3}
        maxlength={5000}
        value={props.fields.requirements.value()}
        onInput={(event) => props.fields.requirements.set(event.currentTarget.value)}
      />
    </label>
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

export const ObligationForm = (props: Props) => {
  const action = createWorkAction(props.work);
  const { form, states } = createObligationForm(props);
  const heading = () => (props.obligation ? `pflicht-${props.obligation.id}` : "pflichten");
  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    const sent = form.values();
    const { receipts, due, ...fields } = sent;
    const body = { ...fields, due: due || null, includeReceipts: receipts === "ja" };
    const settle = () => form.settle(sent);
    const current = props.obligation;
    const saved = current
      ? await action.send(
          `/pflichten/${encodeURIComponent(current.id)}`,
          "PUT",
          { ...body, version: current.version },
          { conflict: form.conflict, settle },
        )
      : await action.send("/pflichten", "POST", body, {
          conflict: form.conflict,
          settle,
          creating: true,
        });
    if (!saved || !props.close || states().some(({ field }) => field.dirty())) return;
    const target = heading();
    props.close();
    focus(target);
  };
  const cancel = () => {
    const target = `pflicht-edit-${props.obligation?.id}`;
    form.discard();
    props.close?.();
    focus(target);
  };
  const label = () =>
    props.obligation ? m.entry_edit_name({ name: props.obligation.title }) : m.obligation_new();
  return (
    <form class={formClass} onSubmit={submit} aria-label={label()}>
      <ObligationFields fields={form.fields} />
      <FormState focusId={heading()} entries={states()} />
      <div class={actionsClass}>
        <Button type="submit" aria-disabled={busyState(action)}>
          {props.obligation ? m.obligation_save() : m.obligation_add()}
        </Button>
        <Show when={props.close}>
          <Button onClick={cancel}>{m.cancel()}</Button>
        </Show>
      </div>
      <Messages action={action} />
    </form>
  );
};
