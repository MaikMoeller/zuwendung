import { createSignal, For, Show, untrack } from "solid-js";
import { FormState } from "../antrag/form-state.tsx";
import { busyState, Messages, Section, validLabel } from "../antrag/parts.tsx";
import type { FileInfo } from "../antrag/types.ts";
import { createWorkAction, type Work, type WorkAction } from "../deadlines/work.ts";
import { focus } from "../forms.tsx";
import { m } from "../paraglide/messages.js";
import { Input, Select } from "./fields.tsx";
import type { ProgramData } from "./load.ts";
import { createTracked } from "./tracked.ts";
import type { RequiredDocument } from "./types.ts";
import { documentLabels } from "./words.ts";

type FormProps = {
  work: Work;
  path: string;
  files: FileInfo[];
  document?: RequiredDocument;
  close?: () => void;
};

const DocumentForm = (props: FormProps) => {
  const action = createWorkAction(props.work);
  const current = () => props.document;
  const fileName = (id: string) =>
    props.files.find((file) => file.id === id)?.name ?? m.document_no_file();
  const form = createTracked(props.work, untrack(() => current()?.name) ?? m.document_new(), {
    name: { label: m.document_name(), stored: () => current()?.name ?? "" },
    source: { label: m.condition_source(), stored: () => current()?.source ?? "" },
    fileId: { label: m.document_file(), stored: () => current()?.fileId ?? "", show: fileName },
  });
  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    const sent = form.values();
    const body = { ...sent, fileId: sent.fileId || null };
    const options = { conflict: form.conflict, settle: () => form.settle(sent) };
    const entry = current();
    const saved = entry
      ? await action.send(
          `${props.path}/${encodeURIComponent(entry.id)}`,
          "PUT",
          { ...body, version: entry.version },
          options,
        )
      : await action.send(props.path, "POST", body, { ...options, creating: true });
    if (saved && props.close && !form.dirty()) props.close();
  };
  return (
    <form onSubmit={submit} aria-label={current() ? m.document_edit() : m.document_new()}>
      <Input label={m.document_name()} field={form.fields.name} required maxlength={200} />
      <Input label={m.condition_source()} field={form.fields.source} required maxlength={500} />
      <Select
        label={m.document_file()}
        field={form.fields.fileId}
        options={[
          ["", m.document_no_file()],
          ...props.files.map((file) => [file.id, file.name] as const),
        ]}
      />
      <FormState focusId="noetige-unterlagen" entries={form.states()} />
      <div class="record-actions">
        <button type="submit" aria-disabled={busyState(action)}>
          {current() ? m.document_save() : m.document_add()}
        </button>
        <Show when={props.close}>
          <button
            type="button"
            onClick={() => {
              form.discard();
              props.close?.();
            }}
          >
            {m.cancel()}
          </button>
        </Show>
      </div>
      <Messages action={action} />
    </form>
  );
};

const Item = (props: FormProps & { document: RequiredDocument; action: WorkAction }) => {
  const [editing, setEditing] = createSignal(false);
  const remove = async () => {
    if (!window.confirm(m.document_remove_confirm({ name: props.document.name }))) return;
    const path = `${props.path}/${encodeURIComponent(props.document.id)}`;
    const body = { version: props.document.version };
    if (await props.action.send(path, "DELETE", body)) focus("noetige-unterlagen");
  };
  return (
    <li class="entry">
      <h3 class="record-text">{props.document.name}</h3>
      <p>
        <strong>{documentLabels[props.document.status]()}</strong>
      </p>
      <Show when={props.document.fileName}>
        {(name) => (
          <p class="record-text">
            {name()} · {validLabel(props.document.validUntil)}
          </p>
        )}
      </Show>
      <p class="hint record-text">
        {m.condition_source()}: {props.document.source}
      </p>
      <Show
        when={editing()}
        fallback={
          <div class="record-actions">
            <button type="button" onClick={() => setEditing(true)}>
              {m.entry_edit_name({ name: props.document.name })}
            </button>
            <button
              type="button"
              aria-disabled={busyState(props.action)}
              onClick={() => void remove()}
            >
              {m.entry_remove({ name: props.document.name })}
            </button>
          </div>
        }
      >
        <DocumentForm
          work={props.work}
          path={props.path}
          files={props.files}
          document={props.document}
          close={() => setEditing(false)}
        />
      </Show>
    </li>
  );
};

export const DocumentsSection = (props: { work: Work; data: ProgramData }) => {
  const action = createWorkAction(props.work);
  const path = () => `/treffer/${encodeURIComponent(props.data.row.id)}/unterlagen`;
  return (
    <Section id="noetige-unterlagen" title={m.documents_title()}>
      <Show when={props.data.fit.documents.length} fallback={<p>{m.documents_empty()}</p>}>
        <ul class="entry-list">
          <For each={props.data.fit.documents} keyed={(entry) => entry.id}>
            {(entry) => (
              <Item
                work={props.work}
                path={path()}
                files={props.data.files}
                document={entry()}
                action={action}
              />
            )}
          </For>
        </ul>
      </Show>
      <Messages action={action} />
      <h3>{m.document_new()}</h3>
      <DocumentForm work={props.work} path={path()} files={props.data.files} />
    </Section>
  );
};
