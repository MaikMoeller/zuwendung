import { For, Show } from "solid-js";
import { FormState } from "../antrag/form-state.tsx";
import { busyState, Messages, Section } from "../antrag/parts.tsx";
import { createWorkAction, type Work } from "../deadlines/work.ts";
import { Area, ExternalLink, Input } from "../fit/fields.tsx";
import { createTracked } from "../fit/tracked.ts";
import { m } from "../paraglide/messages.js";
import { contactColumns, personColumns, sourceColumns } from "./columns.ts";
import type { Giver, GiverData } from "./load.ts";
import { createRows, type Row, RowList, rowsText, rowValues } from "./rows.tsx";

const lines = (value: string) =>
  value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

const sourceRows = (giver: Giver): Row[] =>
  giver.sources.map((source) => ({
    url: source.url,
    checkedOn: source.checkedOn ?? "",
    nextCheckOn: source.nextCheckOn ?? "",
  }));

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
  const sources = list(m.giver_sources(), () => sourceRows(giver()));
  const persons = list(m.giver_persons(), () => giver().persons);
  const contacts = list(m.giver_contacts(), () => giver().contacts);
  const lists = [sources, persons, contacts];
  return {
    text,
    sources: sources.field,
    persons: persons.field,
    contacts: contacts.field,
    dirty: () => text.dirty() || lists.some(({ field }) => field.dirty()),
    conflict: () => text.conflict() || lists.some(({ field }) => field.conflict()),
    states: () => [...text.states(), ...lists],
    body: () => ({
      ...text.values(),
      newAliases: lines(text.values().aliases),
      aliases: undefined,
      sources: rowValues(sources.field.value()).map((row) => ({
        url: row.url,
        checkedOn: row.checkedOn || null,
        nextCheckOn: row.nextCheckOn || null,
      })),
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
      id="quellen"
      title={m.giver_sources()}
      columns={sourceColumns}
      field={props.form.sources}
      max={20}
      add={m.giver_add_source()}
      name={(index) => m.giver_source_name({ number: index + 1 })}
    />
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
  const save = async (event: SubmitEvent) => {
    event.preventDefault();
    const settle = form.snapshot();
    await action.send(
      `/foerdergeber/${encodeURIComponent(props.data.giver.id)}`,
      "PUT",
      { ...form.body(), version: props.data.giver.version },
      { conflict: form.conflict, settle, errors: { duplicate: m.giver_duplicate } },
    );
  };
  return (
    <Section id="geber-angaben" title={m.giver_details()}>
      <Show when={props.data.aliases.length}>
        <p>{m.giver_aliases({ names: props.data.aliases.join(", ") })}</p>
      </Show>
      <Show when={props.data.giver.sources.length}>
        <ul class="entries">
          <For each={props.data.giver.sources} keyed={false}>
            {(source) => (
              <li>
                <ExternalLink url={source().url} />
              </li>
            )}
          </For>
        </ul>
      </Show>
      <form onSubmit={save} aria-label={m.giver_details()}>
        <Input label={m.giver_name()} field={form.text.fields.name} required maxlength={200} />
        <Area
          label={m.giver_new_aliases()}
          field={form.text.fields.aliases}
          maxlength={5000}
          rows={2}
        />
        <Area label={m.giver_focus()} field={form.text.fields.focus} maxlength={5000} />
        <Area label={m.giver_region()} field={form.text.fields.region} maxlength={1000} rows={2} />
        <Lists work={props.work} form={form} />
        <FormState focusId="geber-angaben" entries={form.states()} />
        <button type="submit" class="primary" aria-disabled={busyState(action)}>
          {m.giver_save()}
        </button>
        <Messages action={action} />
      </form>
    </Section>
  );
};
