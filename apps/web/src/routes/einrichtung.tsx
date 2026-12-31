import { createFileRoute, Link } from "@tanstack/solid-router";
import { Show } from "solid-js";
import { api } from "../api.ts";
import { Enroll } from "../forms.tsx";
import { m } from "../paraglide/messages.js";

const Setup = () => {
  const setup = Route.useLoaderData();
  return (
    <section class="panel narrow">
      <h1>{m.setup()}</h1>
      <Show when={!setup().configured} fallback={<p>{m.setup_closed()}</p>}>
        <Enroll endpoint="/setup" action={m.setup()}>
          <label>
            {m.club_name()}
            <input name="club" required maxlength={120} />
          </label>
          <label>
            {m.setup_code()}
            <input name="code" required maxlength={64} spellcheck={false} autocomplete="off" />
          </label>
        </Enroll>
      </Show>
      <p>
        <Link to="/anmelden">{m.sign_in()}</Link>
      </p>
    </section>
  );
};
export const Route = createFileRoute("/einrichtung")({
  component: Setup,
  loader: async () => {
    const result = await api<{ configured: boolean }>("/setup");
    if (!result.ok) throw new Error("Setup unavailable");
    return result.data;
  },
});
