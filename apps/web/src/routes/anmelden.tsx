import { createFileRoute, Link } from "@tanstack/solid-router";
import { Button, formClass, linkClass } from "@zuwendung/ui";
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
    <section class="mx-auto grid grid-cols-1 w-full max-w-[33rem] gap-4">
      <h1 class="text-balance font-semibold font-title text-[1.75rem]/[2.125rem] wrap-anywhere md:text-2xl">
        {m.sign_in()}
      </h1>
      <form class={formClass} onSubmit={submit}>
        <Credentials />
        <ErrorMessage text={error()} />
        <Button variant="primary" type="submit" disabled={busy()}>
          {m.sign_in()}
        </Button>
        <Button disabled={busy()} onClick={() => void run(() => auth.signIn.passkey())}>
          {m.sign_in_passkey()}
        </Button>
      </form>
      <Show when={!setup().configured}>
        <p>
          <Link class={linkClass} to="/einrichtung">
            {m.setup()}
          </Link>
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
