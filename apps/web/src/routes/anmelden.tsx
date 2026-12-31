import { createFileRoute, Link } from "@tanstack/solid-router";
import { createSignal, Show } from "solid-js";
import { api, auth } from "../api.ts";
import { Credentials, ErrorMessage } from "../forms.tsx";
import { m } from "../paraglide/messages.js";

const SignIn = () => {
  const setup = Route.useLoaderData();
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
      <Show when={!setup().configured}>
        <p>
          <Link to="/einrichtung">{m.setup()}</Link>
        </p>
      </Show>
    </section>
  );
};
export const Route = createFileRoute("/anmelden")({
  component: SignIn,
  loader: async () => {
    const result = await api<{ configured: boolean }>("/setup");
    if (!result.ok) throw new Error("Setup unavailable");
    return result.data;
  },
});
