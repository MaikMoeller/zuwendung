import { Link } from "@tanstack/solid-router";
import { Button, controlClass, formClass, hintClass, labelClass, linkClass } from "@zuwendung/ui";
import { createSignal, For, Show, untrack } from "solid-js";
import { maxFileBytes } from "../../../../packages/foerderung/src/application.ts";
import { ask } from "../frame/ask.tsx";
import { m } from "../paraglide/messages.js";
import { type App, createChange } from "./action.ts";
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
/** Empties the file input unless another file was picked during the upload. */
export const clearPicked = (form: HTMLFormElement, sent: File) => {
  const input = fileInput(form);
  if (input?.files?.[0] !== sent) return false;
  input.value = "";
  return true;
};

/** A picked file counts as unsaved until it is uploaded. */
export const createPick = (app: Pick<App, "inputs">) => {
  const [picked, setPicked] = createSignal<HTMLInputElement>();
  app.inputs.track(m.file_upload_label(), {
    dirty: () => picked() !== undefined,
    // A picked file cannot be shown again without its form. It is still on the computer.
    typed: () => null,
    discard: () => {
      const input = untrack(picked);
      if (input) input.value = "";
      setPicked(undefined);
    },
  });
  return {
    pick: (input: HTMLInputElement) => setPicked(input.files?.length ? input : undefined),
    uploaded: (form: HTMLFormElement, file: File) => {
      if (clearPicked(form, file)) setPicked(undefined);
    },
  };
};

const FileEntry = (props: { app: App; file: FileInfo; remove: (file: FileInfo) => void }) => (
  <li>
    <div>
      <a
        class={linkClass}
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

export const FilesSection = (props: { app: App; draft: Draft; library: FileInfo[] }) => {
  const action = createChange(props.app);
  const chosen = createField(() => "");
  props.app.inputs.track(m.library_choose(), { ...chosen, typed: () => null });
  const { pick, uploaded } = createPick(props.app);
  const upload = async (event: SubmitEvent) => {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const file = pickedFile(form);
    if (!file) {
      action.setNotice("");
      return void action.setError(m.file_rejected());
    }
    const data = new FormData();
    data.set("file", file);
    await action.change("/dateien", "POST", data, { settle: () => uploaded(form, file) });
  };
  const select = async (event: SubmitEvent) => {
    event.preventDefault();
    const documentId = chosen.value();
    if (!documentId) return void action.setError(m.file_choose_document());
    const settle = () => chosen.settle(documentId);
    await action.change("/unterlagen", "POST", { documentId }, { settle });
  };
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
            onChange={(event) => pick(event.currentTarget)}
          />
        </label>
        <p class={hintClass} id="file-hint">
          {m.file_hint()}
        </p>
        <Button type="submit" aria-disabled={busyState(action)}>
          {m.file_upload()}
        </Button>
      </form>
      <Show
        when={props.library.length}
        fallback={
          <p>
            <Link class={linkClass} to="/vereinsunterlagen">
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
          <Button type="submit" aria-disabled={busyState(action)}>
            {m.library_attach()}
          </Button>
        </form>
      </Show>
      <Messages action={action} />
    </Section>
  );
};
