import { createFileRoute, useRouter } from "@tanstack/solid-router";
import {
  actionsClass,
  Button,
  formClass,
  hintClass,
  List,
  linkTargetClass,
  PageHead,
  SaveButton,
  StateMessage,
  TextField,
} from "@zuwendung/ui";
import { FileText, Pencil, Upload as UploadIcon } from "lucide";
import { createSignal, For, Show } from "solid-js";
import { applicationError, createAction, uploadError } from "../antrag/action.ts";
import { createField } from "../antrag/field.ts";
import { accept, clearPicked, pickedFile } from "../antrag/files.tsx";
import { busyState, Messages, Section, sizeLabel, validLabel } from "../antrag/parts.tsx";
import type { FileInfo } from "../antrag/types.ts";
import { api } from "../api.ts";
import { focus } from "../forms.tsx";
import { ask } from "../frame/ask.tsx";
import { OpenForm } from "../frame/opened.tsx";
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
  const upload = async (event: SubmitEvent, close: () => void) => {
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
    const sameFile = clearPicked(form, file);
    const sameDate = validUntil.value() === sent;
    validUntil.settle(sent);
    if (sameFile && sameDate) close();
  };
  return (
    <section
      class="w-full md:w-auto md:has-[form]:w-full [&>p:not(:empty)]:mt-2"
      aria-label={m.library_upload_title()}
    >
      <OpenForm
        id="upload-library"
        label={m.library_upload_title()}
        icon={UploadIcon}
        variant="primary"
        head
      >
        {(close) => (
          <form class={formClass} onSubmit={(event) => void upload(event, close)}>
            <TextField
              label={m.file_upload_label()}
              type="file"
              name="file"
              accept={accept}
              required
              aria-describedby="library-hint"
            />
            <p class={hintClass} id="library-hint">
              {m.file_hint()}
            </p>
            <TextField
              label={m.valid_until_optional()}
              type="date"
              value={validUntil.value()}
              onInput={(event) => validUntil.set(event.currentTarget.value)}
            />
            <div class={actionsClass}>
              <SaveButton
                variant="primary"
                label={m.file_upload()}
                busyLabel={m.saving()}
                busy={action.busy()}
              />
              <Button
                aria-disabled={action.busy() ? "true" : "false"}
                onClick={() => {
                  if (action.busy()) return;
                  validUntil.discard();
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
    </section>
  );
};

const LibraryEntry = (props: { file: FileInfo; onRemoved: (name: string) => void }) => {
  const action = createLibraryAction();
  const day = createField(() => props.file.validUntil ?? "");
  const path = () => `/${encodeURIComponent(props.file.id)}`;
  const save = async (event: SubmitEvent, close: () => void) => {
    event.preventDefault();
    const sent = day.value();
    const body = { validUntil: sent || null };
    if (await action.request(path(), "PUT", body, m.saved())) {
      const unchanged = day.value() === sent;
      day.settle(sent);
      if (unchanged) close();
    }
  };
  const remove = async () => {
    if (!(await ask(m.library_remove_confirm({ name: props.file.name }), m.delete_action())))
      return;
    const name = props.file.name;
    if (await action.request(path(), "DELETE", undefined, "")) props.onRemoved(name);
  };
  return (
    <li class="grid min-w-0 gap-3 px-4 py-3 wrap-anywhere *:[button]:justify-self-start">
      <div>
        <a class={linkTargetClass} href={`/api/vereinsunterlagen${path()}`} download>
          {props.file.name}
        </a>
        <p class={hintClass}>
          {sizeLabel(props.file.size)} · {validLabel(props.file.validUntil)}
        </p>
      </div>
      <OpenForm
        id={`edit-library-${props.file.id}`}
        label={m.valid_until_edit()}
        icon={Pencil}
        variant="outline"
      >
        {(close) => (
          <form class={formClass} onSubmit={(event) => void save(event, close)}>
            <TextField
              label={m.valid_until_for({ name: props.file.name })}
              type="date"
              value={day.value()}
              onInput={(event) => day.set(event.currentTarget.value)}
            />
            <div class={actionsClass}>
              <SaveButton
                variant="outline"
                label={m.valid_until_save()}
                busyLabel={m.saving()}
                busy={action.busy()}
              />
              <Button
                aria-disabled={action.busy() ? "true" : "false"}
                onClick={() => {
                  if (action.busy()) return;
                  day.discard();
                  close();
                }}
              >
                {m.cancel()}
              </Button>
            </div>
          </form>
        )}
      </OpenForm>
      <Button
        aria-disabled={busyState(action)}
        aria-label={m.library_remove({ name: props.file.name })}
        onClick={() => void remove()}
      >
        {m.delete_action()}
      </Button>
      <Messages action={action} />
    </li>
  );
};

const Library = () => {
  const files = Route.useLoaderData();
  const [notice, setNotice] = createSignal("");
  const removed = (name: string) => {
    setNotice(m.library_deleted({ name }));
    focus("unterlagen");
  };
  return (
    <>
      <PageHead title={m.library_title()} note={m.library_intro()}>
        <Upload />
      </PageHead>
      <Section id="unterlagen" title={m.library_existing()}>
        <p role="status">{notice()}</p>
        <Show
          when={files().length}
          fallback={<StateMessage icon={FileText} title={m.library_empty()} />}
        >
          <List>
            <For each={files()} keyed={(file) => file.id}>
              {(file) => <LibraryEntry file={file()} onRemoved={removed} />}
            </For>
          </List>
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
