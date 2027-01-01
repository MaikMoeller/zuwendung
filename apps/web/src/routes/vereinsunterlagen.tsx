import { createFileRoute, useRouter } from "@tanstack/solid-router";
import {
  actionsClass,
  Button,
  controlClass,
  formClass,
  hintClass,
  labelClass,
  linkClass,
} from "@zuwendung/ui";
import { For, Show } from "solid-js";
import { applicationError, createAction, uploadError } from "../antrag/action.ts";
import { createField } from "../antrag/field.ts";
import { accept, clearPicked, pickedFile } from "../antrag/files.tsx";
import { busyState, Messages, Section, sizeLabel, validLabel } from "../antrag/parts.tsx";
import type { FileInfo } from "../antrag/types.ts";
import { api } from "../api.ts";
import { focus } from "../forms.tsx";
import { ask } from "../frame/ask.tsx";
import { m } from "../paraglide/messages.js";

const createLibraryAction = () => {
  const router = useRouter();
  const action = createAction();
  const request = (path: string, method: string, body: object | undefined, done: string) =>
    action.run(async () => {
      const result = await api(`/vereinsunterlagen${path}`, method, body);
      if (!result.ok) {
        const message = body instanceof FormData ? uploadError : applicationError;
        action.setError(message(result.error));
        return false;
      }
      await router.invalidate();
      action.setNotice(done);
      return true;
    });
  return { ...action, request };
};

const Upload = () => {
  const action = createLibraryAction();
  const validUntil = createField(() => "");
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
    const sent = validUntil.value();
    if (sent) data.set("validUntil", sent);
    if (!(await action.request("", "POST", data, m.library_uploaded()))) return;
    clearPicked(form, file);
    validUntil.settle(sent);
  };
  return (
    <Section id="upload" title={m.library_upload_title()}>
      <form class={formClass} onSubmit={upload}>
        <label class={labelClass}>
          {m.file_upload_label()}
          <input
            class={controlClass}
            type="file"
            name="file"
            accept={accept}
            required
            aria-describedby="library-hint"
          />
        </label>
        <p class={hintClass} id="library-hint">
          {m.file_hint()}
        </p>
        <label class={labelClass}>
          {m.valid_until_optional()}
          <input
            class={controlClass}
            type="date"
            value={validUntil.value()}
            onInput={(event) => validUntil.set(event.currentTarget.value)}
          />
        </label>
        <Button type="submit" variant="primary" aria-disabled={busyState(action)}>
          {m.file_upload()}
        </Button>
        <Messages action={action} />
      </form>
    </Section>
  );
};

const LibraryEntry = (props: { file: FileInfo }) => {
  const action = createLibraryAction();
  const day = createField(() => props.file.validUntil ?? "");
  const path = () => `/${encodeURIComponent(props.file.id)}`;
  const save = async (event: SubmitEvent) => {
    event.preventDefault();
    const sent = day.value();
    const body = { validUntil: sent || null };
    if (await action.request(path(), "PUT", body, m.saved())) day.settle(sent);
  };
  const remove = async () => {
    if (!(await ask(m.library_remove_confirm({ name: props.file.name }), m.delete_action())))
      return;
    if (await action.request(path(), "DELETE", undefined, "")) focus("unterlagen");
  };
  return (
    <li>
      <div>
        <a class={linkClass} href={`/api/vereinsunterlagen${path()}`} download>
          {props.file.name}
        </a>
        <p class={hintClass}>
          {sizeLabel(props.file.size)} · {validLabel(props.file.validUntil)}
        </p>
      </div>
      <form class={formClass} onSubmit={save}>
        <label class={labelClass}>
          {m.valid_until_for({ name: props.file.name })}
          <input
            class={controlClass}
            type="date"
            value={day.value()}
            onInput={(event) => day.set(event.currentTarget.value)}
          />
        </label>
        <div class={actionsClass}>
          <Button type="submit" aria-disabled={busyState(action)}>
            {m.valid_until_save()}
          </Button>
          <Button aria-disabled={busyState(action)} onClick={() => void remove()}>
            {m.library_remove({ name: props.file.name })}
          </Button>
        </div>
        <Messages action={action} />
      </form>
    </li>
  );
};

const Library = () => {
  const files = Route.useLoaderData();
  return (
    <>
      <h1 class="text-balance font-semibold font-title text-[1.75rem]/[2.125rem] wrap-anywhere md:text-2xl">
        {m.library_title()}
      </h1>
      <p>{m.library_intro()}</p>
      <Upload />
      <Section id="unterlagen" title={m.library_existing()}>
        <Show when={files().length} fallback={<p>{m.library_empty()}</p>}>
          <ul class="divide-y divide-border rounded-lg border border-border *:flex *:flex-wrap *:items-center *:justify-between *:gap-3 *:px-4 *:py-3 *:wrap-anywhere">
            <For each={files()} keyed={(file) => file.id}>
              {(file) => <LibraryEntry file={file()} />}
            </For>
          </ul>
        </Show>
      </Section>
    </>
  );
};

export const Route = createFileRoute("/vereinsunterlagen")({
  component: Library,
  loader: async () => {
    const result = await api<{ files: FileInfo[] }>("/vereinsunterlagen");
    if (!result.ok) throw new Error("Documents unavailable");
    return result.data.files;
  },
});
