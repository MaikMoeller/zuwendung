import { createFileRoute, Link } from "@tanstack/solid-router";
import { linkTargetClass, PageHead, TextField } from "@zuwendung/ui";
import { Show } from "solid-js";
import { api } from "../api.ts";
import { Enroll } from "../forms.tsx";
import { m } from "../paraglide/messages.js";

const Setup = () => {
  const setup = Route.useLoaderData();
  return (
    <section class="mx-auto grid grid-cols-1 w-full max-w-[33rem]">
      <PageHead title={m.setup()} />
      <div class="grid grid-cols-1 gap-4">
        <Show when={!setup().configured} fallback={<p>{m.setup_closed()}</p>}>
          <Enroll endpoint="/setup" action={m.setup()}>
            <TextField label={m.club_name()} name="club" required maxlength={120} />
            <TextField
              label={m.setup_code()}
              name="code"
              required
              maxlength={64}
              spellcheck={false}
              autocomplete="off"
            />
          </Enroll>
        </Show>
        <p>
          <Link class={linkTargetClass} to="/anmelden">
            {m.sign_in()}
          </Link>
        </p>
      </div>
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
