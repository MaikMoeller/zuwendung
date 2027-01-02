import { actionsClass, Button, formClass, hintClass, SaveButton, TextField } from "@zuwendung/ui";
import { Upload } from "lucide";
import { Show } from "solid-js";
import { createPick } from "../antrag/files.tsx";
import { busyState, Messages } from "../antrag/parts.tsx";
import { createWorkAction, type Work } from "../deadlines/work.ts";
import { focus } from "../forms.tsx";
import { ask } from "../frame/ask.tsx";
import { giveUp } from "../frame/give-up.tsx";
import { logoAddress, logoVersion } from "../frame/logo.ts";
import { OpenForm } from "../frame/opened.tsx";
import { m } from "../paraglide/messages.js";
import { Entry, entryActionsClass } from "./entry.tsx";
import { logoErrors } from "./logo-errors.ts";

const path = "/profil/logo";

export const LogoEntry = (props: { work: Work }) => {
  const upload = createWorkAction(props.work);
  const removal = createWorkAction(props.work);
  const { pick, uploaded, dirty, discard } = createPick(props.work);
  // let: the element exists only while the form is open.
  let input: HTMLInputElement | undefined;
  const save = async (event: SubmitEvent, close: () => void) => {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const file = input?.files?.[0];
    removal.setNotice("");
    if (!file) {
      upload.setError(m.logo_missing());
      return input?.focus();
    }
    const data = new FormData();
    data.set("file", file);
    const settle = () => uploaded(form, file);
    if (!(await upload.send(path, "PUT", data, { settle, errors: logoErrors })))
      return input?.focus();
    // A file picked meanwhile is not uploaded yet and stays in view.
    const next = input?.files?.[0];
    if (!next || next === file) close();
  };
  const cancel = async (close: () => void) => {
    if (upload.busy() || !(await giveUp({ dirty, discard }))) return;
    upload.setError("");
    close();
  };
  const remove = async () => {
    // Somebody else may upload another one while the question is open.
    const version = logoVersion();
    if (!(await ask(m.logo_remove_confirm(), m.logo_remove()))) return;
    upload.setNotice("");
    if (await removal.send(path, "DELETE", { version }, {}, m.logo_removed())) focus("logo");
  };
  return (
    <Entry id="logo" title={m.logo_title()}>
      <p class={hintClass}>{m.logo_intro()}</p>
      <Show when={logoAddress()} fallback={<p>{m.logo_none()}</p>}>
        {(address) => (
          <img
            src={address()}
            alt={m.logo_alt()}
            class="h-24 max-w-full justify-self-start rounded-md border border-border bg-logo-surface object-contain [filter:var(--logo-filter)] p-2"
          />
        )}
      </Show>
      <div class={entryActionsClass}>
        <OpenForm
          id="logo-hochladen"
          label={logoAddress() ? m.logo_replace() : m.logo_add()}
          icon={Upload}
        >
          {(close) => (
            <form
              class={formClass}
              onSubmit={(event) => void save(event, close)}
              aria-label={m.logo_title()}
              novalidate
            >
              <TextField
                ref={(element) => {
                  input = element;
                }}
                label={m.logo_file()}
                hint={m.logo_hint()}
                error={upload.error()}
                type="file"
                accept=".svg,image/svg+xml"
                required
                onChange={(event) => {
                  upload.setError("");
                  pick(event.currentTarget);
                }}
              />
              <div class={actionsClass}>
                <SaveButton label={m.logo_add()} busyLabel={m.saving()} busy={upload.busy()} />
                <Button aria-disabled={busyState(upload)} onClick={() => void cancel(close)}>
                  {m.cancel()}
                </Button>
              </div>
            </form>
          )}
        </OpenForm>
        <Show when={logoAddress()}>
          <Button aria-disabled={busyState(removal)} onClick={() => void remove()}>
            {m.logo_remove()}
          </Button>
        </Show>
      </div>
      <p role="status">{upload.notice()}</p>
      <Messages action={removal} />
    </Entry>
  );
};
