import { createFileRoute, Link } from "@tanstack/solid-router";
import { controlClass, labelClass, linkClass } from "@zuwendung/ui";
import { Show } from "solid-js";
import { api } from "../api.ts";
import { Enroll } from "../forms.tsx";
import { m } from "../paraglide/messages.js";

const Setup = () => {
  const setup = Route.useLoaderData();
  return (
    <section class="mx-auto grid grid-cols-1 w-full max-w-[33rem] gap-4">
      <h1 class="text-balance font-semibold font-title text-[1.75rem]/[2.125rem] wrap-anywhere md:text-2xl">
        {m.setup()}
      </h1>
      <Show when={!setup().configured} fallback={<p>{m.setup_closed()}</p>}>
        <Enroll endpoint="/setup" action={m.setup()}>
          <label class={labelClass}>
            {m.club_name()}
            <input class={controlClass} name="club" required maxlength={120} />
          </label>
          <label class={labelClass}>
            {m.setup_code()}
            <input
              class={controlClass}
              name="code"
              required
              maxlength={64}
              spellcheck={false}
              autocomplete="off"
            />
          </label>
        </Enroll>
      </Show>
      <p>
        <Link class={linkClass} to="/anmelden">
          {m.sign_in()}
        </Link>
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
