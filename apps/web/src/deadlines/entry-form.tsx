import { actionsClass, Button, controlClass, formClass, labelClass } from "@zuwendung/ui";
import { Show, untrack } from "solid-js";
import { createField, createForm, sameTrimmed } from "../antrag/field.ts";
import { FormState } from "../antrag/form-state.tsx";
import { busyState, Messages } from "../antrag/parts.tsx";
import { focus } from "../forms.tsx";
import { dateLabel } from "../funding.ts";
import { m } from "../paraglide/messages.js";
import { PersonSelect, personLabel } from "./people.tsx";
import type { Entry, EntryKind, Person } from "./types.ts";
import { createWorkAction, type Work } from "./work.ts";

export const kindName: Record<EntryKind, () => string> = {
  frist: m.entry_frist,
  aufgabe: m.entry_task,
};

type Props = {
  work: Work;
  people: Person[];
  /** Missing for a new entry. */
  entry?: Entry | undefined;
  /** Preselected for a new entry. */
  assignee?: Person | null;
  close?: () => void;
};

const createEntryForm = (props: Props) => {
  const name = untrack(() => props.entry?.title ?? m.entry_new());
  const stored = {
    title: () => props.entry?.title ?? "",
    due: () => props.entry?.due ?? "",
    note: () => props.entry?.note ?? "",
    assigneeId: () => (props.entry ? props.entry.assignee?.id : props.assignee?.id) ?? "",
  };
  const track = (label: string, field: ReturnType<typeof createField<string>>) =>
    props.work.inputs.track(`${name}: ${label}`, field);
  const form = createForm({
    title: track(m.entry_title(), createField(stored.title, sameTrimmed)),
    due: track(m.entry_due(), createField(stored.due)),
    note: track(m.entry_note(), createField(stored.note, sameTrimmed)),
    assigneeId: track(
      m.assignee(),
      createField(stored.assigneeId, undefined, (id) =>
        personLabel(
          untrack(() => props.people),
          id,
        ),
      ),
    ),
  });
  const kind = props.work.inputs.track(
    `${name}: ${m.entry_kind()}`,
    createField<string>(
      () => props.entry?.kind ?? "frist",
      undefined,
      (value) => kindName[value as EntryKind](),
    ),
  );
  const states = () => [
    { label: m.entry_title(), field: form.fields.title, stored: stored.title },
    {
      label: m.entry_due(),
      field: form.fields.due,
      stored: () => (stored.due() ? dateLabel(stored.due()) : ""),
    },
    { label: m.entry_note(), field: form.fields.note, stored: stored.note },
    {
      label: m.assignee(),
      field: form.fields.assigneeId,
      stored: () => personLabel(props.people, stored.assigneeId()),
    },
  ];
  return { form, kind, states };
};

export const EntryForm = (props: Props) => {
  const action = createWorkAction(props.work);
  const { form, kind, states } = createEntryForm(props);
  const { title, due, note, assigneeId } = form.fields;
  const heading = () => (props.entry ? `entry-${props.entry.id}` : "fristen");
  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    const sent = form.values();
    const sentKind = kind.value();
    const body = {
      title: sent.title,
      due: sent.due || null,
      note: sent.note,
      assigneeId: sent.assigneeId || null,
    };
    const settle = () => {
      form.settle(sent);
      kind.settle(sentKind);
    };
    const current = props.entry;
    const saved = current
      ? await action.send(
          `/fristen/${encodeURIComponent(current.id)}`,
          "PUT",
          { ...body, version: current.version },
          { conflict: form.conflict, settle },
        )
      : await action.send(
          "/fristen",
          "POST",
          { ...body, kind: sentKind },
          { conflict: form.conflict, settle, creating: true },
        );
    // Keep the form open if something was typed while saving.
    if (!saved || !props.close || states().some(({ field }) => field.dirty())) return;
    const target = heading();
    props.close();
    focus(target);
  };
  const cancel = () => {
    const target = `edit-${props.entry?.id}`;
    form.discard();
    props.close?.();
    focus(target);
  };
  return (
    <form
      class={formClass}
      onSubmit={submit}
      aria-label={props.entry ? m.entry_edit_name({ name: props.entry.title }) : m.entry_new()}
    >
      <Show when={!props.entry}>
        <label class={labelClass}>
          {m.entry_kind()}
          <select
            class={controlClass}
            value={kind.value()}
            onChange={(event) => kind.set(event.currentTarget.value)}
          >
            <option value="frist">{m.entry_frist()}</option>
            <option value="aufgabe">{m.entry_task()}</option>
          </select>
        </label>
      </Show>
      <label class={labelClass}>
        {m.entry_title()}
        <input
          class={controlClass}
          required
          readonly={Boolean(props.entry?.obligationId)}
          maxlength={200}
          value={title.value()}
          onInput={(event) => title.set(event.currentTarget.value)}
        />
      </label>
      <label class={labelClass}>
        {kind.value() === "frist" ? m.entry_due() : m.entry_due_optional()}
        <input
          class={controlClass}
          type="date"
          readonly={Boolean(props.entry?.obligationId)}
          required={kind.value() === "frist"}
          value={due.value()}
          onInput={(event) => due.set(event.currentTarget.value)}
        />
      </label>
      <label class={labelClass}>
        {m.entry_note()}
        <textarea
          class={controlClass}
          rows={2}
          maxlength={1000}
          value={note.value()}
          onInput={(event) => note.set(event.currentTarget.value)}
        />
      </label>
      <PersonSelect
        label={m.assignee()}
        people={props.people}
        value={assigneeId.value()}
        choose={assigneeId.set}
      />
      <FormState focusId={heading()} entries={states()} />
      <div class={actionsClass}>
        <Button type="submit" aria-disabled={busyState(action)}>
          {props.entry ? m.entry_save() : m.entry_add()}
        </Button>
        <Show when={props.close}>
          <Button onClick={cancel}>{m.cancel()}</Button>
        </Show>
      </div>
      <Messages action={action} />
    </form>
  );
};
