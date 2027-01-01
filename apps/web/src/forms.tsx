import { Button, controlClass, errorClass, formClass, hintClass, labelClass } from "@zuwendung/ui";
import type { Element } from "solid-js";
import { createSignal, flush, Show } from "solid-js";
import { api, auth } from "./api.ts";
import { m } from "./paraglide/messages.js";

export const focus = (id: string) => {
  flush();
  document.getElementById(id)?.focus();
};

export const ErrorMessage = (props: { text: string }) => (
  <Show when={props.text}>
    <p class={errorClass} role="alert">
      {props.text}
    </p>
  </Show>
);

export const Credentials = (props: { enrolling?: boolean }) => (
  <>
    <Show when={props.enrolling}>
      <label class={labelClass}>
        {m.person_name()}
        <input class={controlClass} name="name" autocomplete="name" required maxlength={120} />
      </label>
    </Show>
    <label class={labelClass}>
      {m.email()}
      <input
        class={controlClass}
        name="email"
        type="email"
        autocomplete="email"
        required
        maxlength={254}
        spellcheck={false}
        autocapitalize="off"
      />
    </label>
    <label class={labelClass}>
      {m.password()}
      <input
        class={controlClass}
        name="password"
        type="password"
        required
        autocomplete={props.enrolling ? "new-password" : "current-password"}
        minlength={props.enrolling ? 12 : undefined}
        maxlength={128}
        aria-describedby={props.enrolling ? "password-hint" : undefined}
      />
    </label>
    <Show when={props.enrolling}>
      <p class={hintClass} id="password-hint">
        {m.password_hint()}
      </p>
    </Show>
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
      <Button variant="primary" type="submit" disabled={busy()}>
        {props.action}
      </Button>
    </form>
  );
};
