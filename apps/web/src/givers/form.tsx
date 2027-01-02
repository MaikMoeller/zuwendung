import {
  actionsClass,
  Button,
  factsClass,
  formClass,
  List,
  SaveButton,
  typedTextClass,
} from "@zuwendung/ui";
import { Pencil } from "lucide";
import { For, Show } from "solid-js";
import { FormState } from "../antrag/form-state.tsx";
import { Messages, Section } from "../antrag/parts.tsx";
import { createWorkAction, type Work } from "../deadlines/work.ts";
import { Area, Input } from "../fit/fields.tsx";
import { createTracked } from "../fit/tracked.ts";
import { giveUp } from "../frame/give-up.ts";
import { OpenForm } from "../frame/opened.tsx";
import { m } from "../paraglide/messages.js";
import { contactColumns, personColumns } from "./columns.ts";
import type { Giver, GiverData } from "./load.ts";
import { type Column, createRows, type Row, RowList, rowsText, rowValues } from "./rows.tsx";

const lines = (value: string) =>
  value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

const asText = (rows: Row[]) => rowsText(rows.map((values, key) => ({ key, values })));

const createGiverForm = (work: Work, giver: () => Giver) => {
  const text = createTracked(work, m.giver_details(), {
    name: { label: m.giver_name(), stored: () => giver().name },
    focus: { label: m.giver_focus(), stored: () => giver().focus },
    region: { label: m.giver_region(), stored: () => giver().region },
    aliases: { label: m.giver_new_aliases(), stored: () => "" },
  });
  const list = (label: string, stored: () => Row[]) => ({
    label,
    field: work.inputs.track(label, createRows(stored)),
    stored: () => asText(stored()),
  });
  const persons = list(m.giver_persons(), () => giver().persons);
  const contacts = list(m.giver_contacts(), () => giver().contacts);
  const lists = [persons, contacts];
  return {
    text,
    persons: persons.field,
    contacts: contacts.field,
    dirty: () => text.dirty() || lists.some(({ field }) => field.dirty()),
    discard: () => {
      text.discard();
      for (const { field } of lists) field.discard();
    },
    conflict: () => text.conflict() || lists.some(({ field }) => field.conflict()),
    states: () => [...text.states(), ...lists],
    body: () => ({
      ...text.values(),
      newAliases: lines(text.values().aliases),
      aliases: undefined,
      persons: rowValues(persons.field.value()),
      contacts: rowValues(contacts.field.value()),
    }),
    snapshot: () => {
      const sent = {
        text: text.values(),
        lists: lists.map(({ field }) => ({ field, value: field.value() })),
      };
      return () => {
        text.settle(sent.text);
        for (const { field, value } of sent.lists) field.settle(value);
      };
    },
  };
};

type Form = ReturnType<typeof createGiverForm>;

const Lists = (props: { work: Work; form: Form }) => (
  <>
    <RowList
      work={props.work}
      id="personen"
      title={m.giver_persons()}
      columns={personColumns}
      field={props.form.persons}
      max={30}
      add={m.giver_add_person()}
      name={(index) => m.giver_person_row({ number: index + 1 })}
    />
    <RowList
      work={props.work}
      id="kontakte"
      title={m.giver_contacts()}
      columns={contactColumns}
      field={props.form.contacts}
      max={200}
      add={m.giver_add_contact()}
      name={(index) => m.giver_contact_row({ number: index + 1 })}
    />
  </>
);

export const GiverForm = (props: {
  work: Work;
  data: GiverData;
  /** Lets the page know whether merging has to wait. */
  onForm: (form: { dirty: () => boolean }) => void;
}) => {
  const action = createWorkAction(props.work);
  const form = createGiverForm(props.work, () => props.data.giver);
  props.onForm(form);
  const save = async (event: SubmitEvent, close: () => void) => {
    event.preventDefault();
    const settle = form.snapshot();
    const done = await action.send(
      `/foerdergeber/${encodeURIComponent(props.data.giver.id)}`,
      "PUT",
      { ...form.body(), version: props.data.giver.version },
      { conflict: form.conflict, settle, errors: { duplicate: m.giver_duplicate } },
    );
    if (done && !form.dirty()) close();
  };
  return (
    <Section id="geber-angaben" title={m.giver_details()}>
      <Show when={props.data.aliases.length}>
        <p>{m.giver_aliases({ names: props.data.aliases.join(", ") })}</p>
      </Show>
      <OpenForm id="edit-giver" label={m.giver_edit()} icon={Pencil} variant="primary">
        {(close) => (
          <form
            class={formClass}
            onSubmit={(event) => void save(event, close)}
            aria-label={m.giver_details()}
          >
            <Input label={m.giver_name()} field={form.text.fields.name} required maxlength={200} />
            <Area
              label={m.giver_new_aliases()}
              field={form.text.fields.aliases}
              maxlength={5000}
              rows={2}
            />
            <Area label={m.giver_focus()} field={form.text.fields.focus} maxlength={5000} />
            <Area
              label={m.giver_region()}
              field={form.text.fields.region}
              maxlength={1000}
              rows={2}
            />
            <Lists work={props.work} form={form} />
            <FormState focusId="geber-angaben" entries={form.states()} />
            <div class={actionsClass}>
              <SaveButton
                variant="primary"
                label={m.giver_save()}
                busyLabel={m.saving()}
                busy={action.busy()}
              />
              <Button
                aria-disabled={action.busy() ? "true" : "false"}
                onClick={async () => {
                  if (action.busy()) return;
                  if (!(await giveUp(form))) return;
                  close();
                }}
              >
                {m.cancel()}
              </Button>
            </div>
          </form>
        )}
      </OpenForm>
      <Messages action={action} />
      <dl class={factsClass}>
        <div>
          <dt>{m.giver_focus()}</dt>
          <dd class={typedTextClass}>{props.data.giver.focus || m.unknown()}</dd>
        </div>
        <div>
          <dt>{m.giver_region()}</dt>
          <dd class={typedTextClass}>{props.data.giver.region || m.unknown()}</dd>
        </div>
      </dl>
      <GiverRows
        title={m.giver_persons()}
        rows={props.data.giver.persons}
        columns={personColumns}
      />
      <GiverRows
        title={m.giver_contacts()}
        rows={props.data.giver.contacts}
        columns={contactColumns}
      />
    </Section>
  );
};

const GiverRows = (props: { title: string; rows: Row[]; columns: Column[] }) => (
  <Show when={props.rows.length}>
    <h3 class="font-semibold">{props.title}</h3>
    <List>
      <For each={props.rows}>
        {(row) => (
          <li class="px-4 py-3">
            <dl class={factsClass}>
              <For each={props.columns}>
                {(column) => (
                  <div>
                    <dt>{column.label()}</dt>
                    <dd class={typedTextClass}>{row[column.key] || m.unknown()}</dd>
                  </div>
                )}
              </For>
            </dl>
          </li>
        )}
      </For>
    </List>
  </Show>
);
