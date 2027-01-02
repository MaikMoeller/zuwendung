import { createFileRoute } from "@tanstack/solid-router";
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
import { createSignal, For, Show, untrack } from "solid-js";
import { applicationError, createAction, uploadError } from "../antrag/action.ts";
import { createField } from "../antrag/field.ts";
import { accept, createPick, pickedFile } from "../antrag/files.tsx";
import { LeftInputs, OutdatedNotice } from "../antrag/form-state.tsx";
import { busyState, Messages, Section, sizeLabel, validLabel } from "../antrag/parts.tsx";
import type { FileInfo } from "../antrag/types.ts";
import { api } from "../api.ts";
import type { Work } from "../deadlines/work.ts";
import { createPage } from "../fit/page.ts";
import { holdFocus } from "../forms.tsx";
import { ask } from "../frame/ask.tsx";
import { giveUp } from "../frame/give-up.ts";
import { OpenForm } from "../frame/opened.tsx";
import { m } from "../paraglide/messages.js";

const listId = "unterlagen";

const loadLibrary = async () => {
  const result = await api<{ files: FileInfo[] }>("/vereinsunterlagen");
  if (!result.ok) throw new Error("Documents unavailable");
  return result.data;
};

const createLibraryAction = (work: Work) => {
  const action = createAction();
  const request = (
    path: string,
    method: string,
    body: object | undefined,
    settle: () => void,
    done: string,
  ) =>
    action.run(async () => {
      const result = await api(`/vereinsunterlagen${path}`, method, body);
      if (!result.ok) {
        const message = body instanceof FormData ? uploadError : applicationError;
        action.setError(message(result.error));
        return false;
      }
      if (!(await work.reload(settle))) {
        action.setError(m.saved_not_loaded());
        return false;
      }
      action.setNotice(done);
      return true;
    });
  const clear = () => {
    action.setError("");
    action.setNotice("");
  };
  return { ...action, clear, request };
};
type LibraryAction = ReturnType<typeof createLibraryAction>;

const UploadForm = (props: { work: Work; action: LibraryAction; close: () => void }) => {
  const picked = createPick(props.work);
  const validUntil = props.work.inputs.track(
    m.valid_until_optional(),
    createField(() => ""),
  );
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
    const sent = validUntil.value();
    if (sent) data.set("validUntil", sent);
    const settle = () => {
      picked.uploaded(form, file);
      validUntil.settle(sent);
    };
    const done = await props.action.request("", "POST", data, settle, m.library_uploaded());
    // What was picked or typed during the upload stays in the form.
    if (done && !picked.dirty() && !validUntil.dirty()) props.close();
  };
  return (
    <form class={formClass} onSubmit={(event) => void upload(event)}>
      <TextField
        label={m.file_upload_label()}
        type="file"
        name="file"
        accept={accept}
        required
        aria-describedby="library-hint"
        onChange={(event) => picked.pick(event.currentTarget)}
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
          busy={props.action.busy()}
        />
        <Button
          aria-disabled={busyState(props.action)}
          onClick={async () => {
            if (props.action.busy()) return;
            if (!(await giveUp(picked, validUntil))) return;
            props.action.clear();
            props.close();
          }}
        >
          {m.cancel()}
        </Button>
      </div>
    </form>
  );
};

const Upload = (props: { work: Work }) => {
  const action = createLibraryAction(props.work);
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
        onOpen={action.clear}
      >
        {(close) => <UploadForm work={props.work} action={action} close={close} />}
      </OpenForm>
      <Messages action={action} />
    </section>
  );
};

const LibraryEntry = (props: { work: Work; file: FileInfo; onRemoved: (name: string) => void }) => {
  const action = createLibraryAction(props.work);
  const day = props.work.inputs.track(
    untrack(() => m.valid_until_for({ name: props.file.name })),
    createField(() => props.file.validUntil ?? ""),
  );
  const path = () => `/${encodeURIComponent(props.file.id)}`;
  const save = async (event: SubmitEvent, close: () => void) => {
    event.preventDefault();
    const sent = day.value();
    const body = { validUntil: sent || null };
    const settle = () => day.settle(sent);
    if ((await action.request(path(), "PUT", body, settle, m.saved())) && !day.dirty()) close();
  };
  const remove = async () => {
    if (!(await ask(m.library_remove_confirm({ name: props.file.name }), m.delete_action())))
      return;
    const name = props.file.name;
    const move = holdFocus();
    // A date typed for a file that is gone on purpose is of no use.
    if (!(await action.request(path(), "DELETE", undefined, day.discard, ""))) return;
    props.onRemoved(name);
    move(listId);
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
        onOpen={action.clear}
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
                onClick={async () => {
                  if (action.busy()) return;
                  if (!(await giveUp(day))) return;
                  action.clear();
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
  const loaded = Route.useLoaderData();
  const { work, data } = createPage(loaded, loadLibrary);
  const [notice, setNotice] = createSignal("");
  return (
    <>
      <PageHead title={m.library_title()} note={m.library_intro()} id="library-heading">
        <Upload work={work} />
      </PageHead>
      <div class="grid grid-cols-1 gap-3 *:last:mb-6">
        <OutdatedNotice app={work} focusId="library-heading" />
        <LeftInputs app={work} focusId="library-heading" />
      </div>
      <Section id={listId} title={m.library_existing()}>
        <p role="status">{notice()}</p>
        <Show
          when={data().files.length}
          fallback={<StateMessage icon={FileText} title={m.library_empty()} />}
        >
          <List>
            <For each={data().files} keyed={(file) => file.id}>
              {(file) => (
                <LibraryEntry
                  work={work}
                  file={file()}
                  onRemoved={(name) => setNotice(m.library_deleted({ name }))}
                />
              )}
            </For>
          </List>
        </Show>
      </Section>
    </>
  );
};

export const Route = createFileRoute("/vereinsunterlagen")({
  component: Library,
  loader: loadLibrary,
  // The page reloads itself. The router only loads when someone opens it.
  staleTime: Number.POSITIVE_INFINITY,
  gcTime: 0,
});
