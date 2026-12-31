import { createFileRoute } from "@tanstack/solid-router";
import { createSignal } from "solid-js";
import { auth } from "../api.ts";
import { Credentials, ErrorMessage } from "../forms.tsx";
import { m } from "../paraglide/messages.js";

const SignIn = () => {
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  const run = async (signIn: () => Promise<{ error: unknown }>) => {
    if (busy()) return;
    setBusy(true);
    setError("");
    try {
      if (!(await signIn()).error) {
        location.assign("/");
        return;
      }
      setError(m.error_sign_in());
    } catch {
      setError(m.error_sign_in());
    } finally {
      setBusy(false);
    }
  };
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget as HTMLFormElement);
    void run(() =>
      auth.signIn.email({
        email: String(fields.get("email")).trim().toLowerCase(),
        password: String(fields.get("password")),
      }),
    );
  };
  return (
    <section class="panel narrow">
      <h1>{m.sign_in()}</h1>
      <form onSubmit={submit}>
        <Credentials />
        <ErrorMessage text={error()} />
        <button class="primary" type="submit" disabled={busy()}>
          {m.sign_in()}
        </button>
        <button
          type="button"
          disabled={busy()}
          onClick={() => void run(() => auth.signIn.passkey())}
        >
          {m.sign_in_passkey()}
        </button>
      </form>
    </section>
  );
};
export const Route = createFileRoute("/anmelden")({ component: SignIn });
