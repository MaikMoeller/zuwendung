import { errorClass, formClass, SaveButton, TextField } from "@zuwendung/ui";
import type { Element } from "solid-js";
import { createSignal, flush, Show } from "solid-js";
import { api, auth } from "./api.ts";
import { m } from "./paraglide/messages.js";

export const focus = (id: string) => {
  flush();
  document.getElementById(id)?.focus();
};

const focusFirst = (ids: string[]) =>
  ids
    .map((id) => document.getElementById(id))
    .find((element) => element !== null)
    ?.focus();

/** Gives the focus to the first id that exists, if the element that had it is gone. */
export const rescueFocus = (...ids: string[]) => {
  flush();
  if (document.activeElement === document.body) focusFirst(ids);
};

/**
 * Call before waiting for an answer. The returned function moves the focus to the first id that
 * exists, unless the person went on to something else in the meantime.
 */
export const holdFocus = () => {
  const before = document.activeElement;
  return (...ids: string[]) => {
    flush();
    const now = document.activeElement;
    if (now === before || now === document.body) focusFirst(ids);
  };
};

/** With an id the message can take the focus. */
export const ErrorMessage = (props: { text: string; id?: string | undefined }) => (
  <Show when={props.text}>
    <p class={errorClass} role="alert" id={props.id} tabindex={props.id ? -1 : undefined}>
      {props.text}
    </p>
  </Show>
);

export const Credentials = (props: { enrolling?: boolean }) => (
  <>
    <Show when={props.enrolling}>
      <TextField label={m.person_name()} name="name" autocomplete="name" required maxlength={120} />
    </Show>
    <TextField
      label={m.email()}
      name="email"
      type="email"
      autocomplete="email"
      required
      maxlength={254}
      spellcheck={false}
      autocapitalize="off"
    />
    <TextField
      label={m.password()}
      name="password"
      type="password"
      required
      autocomplete={props.enrolling ? "new-password" : "current-password"}
      minlength={props.enrolling ? 12 : undefined}
      maxlength={128}
      hint={props.enrolling ? m.password_hint() : undefined}
    />
  </>
);

const errors: Record<string, () => string> = {
  setup_code: m.setup_code_error,
  setup_closed: m.setup_closed,
  invalid_invitation: m.invite_invalid,
  email_in_use: m.email_in_use,
};

export const Enroll = (props: {
  endpoint: string;
  action: string;
  children?: Element;
  token?: string;
}) => {
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    if (busy()) return;
    setBusy(true);
    setError("");
    try {
      const fields = Object.fromEntries(new FormData(event.currentTarget as HTMLFormElement));
      const result = await api(props.endpoint, "POST", { ...fields, token: props.token });
      if (!result.ok) return setError((errors[result.error] ?? m.error_generic)());
      const signedIn = await auth.signIn.email({
        email: String(fields.email).trim().toLowerCase(),
        password: String(fields.password),
      });
      location.assign(signedIn.error ? "/anmelden" : "/");
    } catch {
      setError(m.error_generic());
    } finally {
      setBusy(false);
    }
  };
  return (
    <form class={formClass} onSubmit={submit}>
      {props.children}
      <Credentials enrolling />
      <ErrorMessage text={error()} />
      <SaveButton variant="primary" label={props.action} busyLabel={m.saving()} busy={busy()} />
    </form>
  );
};
