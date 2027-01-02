import { actionsClass, Button, formClass, hintClass, typedTextClass } from "@zuwendung/ui";
import { For, Show, untrack } from "solid-js";
import { FormState } from "../antrag/form-state.tsx";
import { busyState, Messages, Section, validLabel } from "../antrag/parts.tsx";
import type { FileInfo } from "../antrag/types.ts";
import { createWorkAction, type Work, type WorkAction } from "../deadlines/work.ts";
import { focus } from "../forms.tsx";
import { ask } from "../frame/ask.tsx";
import { giveUp } from "../frame/give-up.ts";
import { m } from "../paraglide/messages.js";
import { type Close, Editable, NewEntry, noticeOf } from "./editing.tsx";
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
  close: Close;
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
    if (saved && !form.dirty()) props.close(noticeOf(action));
  };
  return (
    <form
      class={formClass}
      onSubmit={submit}
      aria-label={current() ? m.document_edit() : m.document_new()}
    >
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
      <div class={actionsClass}>
        <Button type="submit" aria-disabled={busyState(action)}>
          {current() ? m.document_save() : m.document_add()}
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

type ItemProps = Omit<FormProps, "close"> & { document: RequiredDocument; action: WorkAction };

const Item = (props: ItemProps) => {
  const heading = () => `unterlage-${props.document.id}`;
  const remove = async () => {
    if (!(await ask(m.document_remove_confirm({ name: props.document.name }), m.remove_action())))
      return;
    const path = `${props.path}/${encodeURIComponent(props.document.id)}`;
    const body = { version: props.document.version };
    if (await props.action.send(path, "DELETE", body)) focus("noetige-unterlagen");
  };
  return (
    <li class="grid grid-cols-1 gap-3 border-border border-t py-3 wrap-anywhere">
      <h3 id={heading()} tabindex={-1} class={typedTextClass}>
        {props.document.name}
      </h3>
      <p>
        <strong>{documentLabels[props.document.status]()}</strong>
      </p>
      <Show when={props.document.fileName}>
        {(name) => (
          <p class={typedTextClass}>
            {name()} · {validLabel(props.document.validUntil)}
          </p>
        )}
      </Show>
      <p class={`${hintClass} ${typedTextClass}`}>
        {m.condition_source()}: {props.document.source}
      </p>
      <Editable
        headingId={heading()}
        action={props.action}
        forms={[
          {
            label: m.edit_action(),
            name: m.entry_edit_name({ name: props.document.name }),
            children: (close) => (
              <DocumentForm
                work={props.work}
                path={props.path}
                files={props.files}
                document={props.document}
                close={close}
              />
            ),
          },
        ]}
        after={
          <Button
            variant="ghost"
            aria-label={m.entry_remove({ name: props.document.name })}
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

export const DocumentsSection = (props: { work: Work; data: ProgramData }) => {
  const action = createWorkAction(props.work);
  const path = () => `/treffer/${encodeURIComponent(props.data.row.id)}/unterlagen`;
  return (
    <Section id="noetige-unterlagen" title={m.documents_title()}>
      <Show when={props.data.fit.documents.length} fallback={<p>{m.documents_empty()}</p>}>
        <ul class="grid grid-cols-1">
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
      <NewEntry id="unterlage-neu" label={m.document_new()}>
        {(close) => (
          <DocumentForm work={props.work} path={path()} files={props.data.files} close={close} />
        )}
      </NewEntry>
    </Section>
  );
};
