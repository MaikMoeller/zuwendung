import { Link } from "@tanstack/solid-router";
import { Button, controlClass, formClass, hintClass, labelClass, linkClass } from "@zuwendung/ui";
import { createSignal, For, Show, untrack } from "solid-js";
import { maxFileBytes } from "../../../../packages/foerderung/src/application.ts";
import { ask } from "../frame/ask.tsx";
import { giveUp } from "../frame/give-up.tsx";
import { OpenForm } from "../frame/opened.tsx";
import { m } from "../paraglide/messages.js";
import { type App, type Change, createChange } from "./action.ts";
import { createField } from "./field.ts";
import { busyState, Messages, Section, sizeLabel, validLabel } from "./parts.tsx";
import type { Draft, FileInfo } from "./types.ts";

export const accept = ".pdf,.jpg,.jpeg,.png,.docx,.xlsx";
const fileInput = (form: HTMLFormElement) =>
  form.querySelector<HTMLInputElement>('input[type="file"]');
export const pickedFile = (form: HTMLFormElement) => {
  const file = fileInput(form)?.files?.[0];
  return file && file.size > 0 && file.size <= maxFileBytes ? file : null;
};
/** Empties the file input unless something else was picked during the upload. */
export const clearPicked = (form: HTMLFormElement, ...sent: File[]) => {
  const input = fileInput(form);
  const now = [...(input?.files ?? [])];
  if (!input || now.length !== sent.length || now.some((file, index) => file !== sent[index]))
    return false;
  input.value = "";
  return true;
};

/** A picked file counts as unsaved until it is uploaded. */
export const createPick = (
  app: Pick<App, "inputs">,
  label = m.file_upload_label(),
  part?: string,
) => {
  const [picked, setPicked] = createSignal<HTMLInputElement>();
  const input = app.inputs.track(
    label,
    {
      dirty: () => picked() !== undefined,
      // A picked file cannot be shown again without its form. It is still on the computer.
      typed: () => null,
      discard: () => {
        const current = untrack(picked);
        if (current) current.value = "";
        setPicked(undefined);
      },
    },
    part,
  );
  return {
    dirty: input.dirty,
    discard: input.discard,
    pick: (input: HTMLInputElement) => setPicked(input.files?.length ? input : undefined),
    uploaded: (form: HTMLFormElement, ...files: File[]) => {
      if (clearPicked(form, ...files)) setPicked(undefined);
    },
  };
};

const FileEntry = (props: { app: App; file: FileInfo; remove: (file: FileInfo) => void }) => (
  <li>
    <div>
      <a
        class={`inline-flex min-h-tap max-w-full items-center ${linkClass}`}
        href={`/api${props.app.base}/dateien/${encodeURIComponent(props.file.id)}`}
        download
      >
        {props.file.name}
      </a>
      <p class={hintClass}>
        {sizeLabel(props.file.size)}
        <Show when={props.file.validUntil}> · {validLabel(props.file.validUntil)}</Show>
      </p>
    </div>
    <Button onClick={() => props.remove(props.file)}>
      {m.file_remove({ name: props.file.name })}
    </Button>
  </li>
);

const AddFile = (props: { app: App; action: Change; library: FileInfo[]; close: () => void }) => {
  const chosen = createField(() => "");
  props.app.inputs.track(m.library_choose(), { ...chosen, typed: () => null });
  const picked = createPick(props.app);
  // What was picked while saving stays in the form.
  const finish = (saved: boolean) => {
    if (saved && !picked.dirty() && !chosen.dirty()) props.close();
  };
  const cancel = async () => {
    if (!(await giveUp(picked, chosen))) return;
    props.close();
  };
  const upload = async (event: SubmitEvent) => {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const file = pickedFile(form);
    if (!file) {
      props.action.setNotice("");
      return void props.action.setError(m.file_rejected());
    }
    const data = new FormData();
    data.set("file", file);
    const settle = () => picked.uploaded(form, file);
    finish(await props.action.change("/dateien", "POST", data, { settle }));
  };
  const select = async (event: SubmitEvent) => {
    event.preventDefault();
    const documentId = chosen.value();
    if (!documentId) return void props.action.setError(m.file_choose_document());
    const settle = () => chosen.settle(documentId);
    finish(await props.action.change("/unterlagen", "POST", { documentId }, { settle }));
  };
  return (
    <>
      <form class={formClass} onSubmit={upload}>
        <label class={labelClass}>
          {m.file_upload_label()}
          <input
            class={controlClass}
            type="file"
            name="file"
            accept={accept}
            required
            aria-describedby="file-hint"
            onChange={(event) => picked.pick(event.currentTarget)}
          />
        </label>
        <p class={hintClass} id="file-hint">
          {m.file_hint()}
        </p>
        <Button variant="primary" type="submit" aria-disabled={busyState(props.action)}>
          {m.file_upload()}
        </Button>
      </form>
      <Show
        when={props.library.length}
        fallback={
          <p>
            <Link
              class={`inline-flex min-h-tap max-w-full items-center ${linkClass}`}
              to="/vereinsunterlagen"
            >
              {m.library_add_first()}
            </Link>
          </p>
        }
      >
        <form class={formClass} onSubmit={select}>
          <label class={labelClass}>
            {m.library_choose()}
            <select
              class={controlClass}
              value={chosen.value()}
              onChange={(event) => chosen.set(event.currentTarget.value)}
            >
              <option value="">{m.choose()}</option>
              <For each={props.library} keyed={(file) => file.id}>
                {(file) => (
                  <option value={file().id}>
                    {file().name} ({validLabel(file().validUntil)})
                  </option>
                )}
              </For>
            </select>
          </label>
          <Button type="submit" aria-disabled={busyState(props.action)}>
            {m.library_attach()}
          </Button>
        </form>
      </Show>
      <div>
        <Button
          aria-disabled={busyState(props.action)}
          onClick={() => props.action.busy() || cancel()}
        >
          {m.cancel()}
        </Button>
      </div>
    </>
  );
};

export const FilesSection = (props: { app: App; draft: Draft; library: FileInfo[] }) => {
  const action = createChange(props.app);
  const remove = async (file: FileInfo) => {
    if (!(await ask(m.file_remove_confirm({ name: file.name }), m.remove_action()))) return;
    if (await action.change(`/dateien/${encodeURIComponent(file.id)}`, "DELETE"))
      props.app.focus("anlagen");
  };
  return (
    <Section id="anlagen" title={m.files_title()}>
      <Show when={props.draft.files.length} fallback={<p>{m.files_empty()}</p>}>
        <ul class="divide-y divide-border rounded-lg border border-border *:flex *:flex-wrap *:items-center *:justify-between *:gap-3 *:px-4 *:py-3 *:wrap-anywhere">
          <For each={props.draft.files} keyed={(file) => file.id}>
            {(file) => <FileEntry app={props.app} file={file()} remove={(f) => void remove(f)} />}
          </For>
        </ul>
      </Show>
      <OpenForm id="file-add" label={m.file_add()}>
        {(close) => (
          <AddFile app={props.app} action={action} library={props.library} close={close} />
        )}
      </OpenForm>
      <Messages action={action} />
    </Section>
  );
};
