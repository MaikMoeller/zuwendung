import { createFileRoute, Link } from "@tanstack/solid-router";
import { Button, controlClass, hintClass, labelClass, linkClass } from "@zuwendung/ui";
import { createSignal, For, Show } from "solid-js";
import { api } from "../api.ts";
import { get } from "../fit/load.ts";
import type { Idea } from "../fit/types.ts";
import { ErrorMessage } from "../forms.tsx";
import { writeError } from "../funding.ts";
import { m } from "../paraglide/messages.js";

type Row = Idea & { trefferIds: string[] };

const NewIdea = () => {
  const navigate = Route.useNavigate();
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    if (busy()) return;
    const title = String(new FormData(event.currentTarget as HTMLFormElement).get("title"));
    setBusy(true);
    setError("");
    const result = await api<{ idea: Idea }>("/ideen", "POST", { title });
    setBusy(false);
    if (!result.ok) return void setError(writeError(result.error));
    await navigate({ to: "/ideen/$id", params: { id: result.data.idea.id } });
  };
  return (
    <form
      class="mb-8 grid grid-cols-1 min-w-0 gap-4 *:[button]:justify-self-start"
      onSubmit={submit}
      aria-label={m.idea_new()}
    >
      <h2 class="font-semibold text-xl wrap-anywhere">{m.idea_new()}</h2>
      <label class={labelClass}>
        {m.idea_title()}
        <input class={controlClass} name="title" required maxlength={200} />
      </label>
      <ErrorMessage text={error()} />
      <Button type="submit" variant="primary" disabled={busy()}>
        {m.idea_create()}
      </Button>
    </form>
  );
};

const Ideas = () => {
  const rows = Route.useLoaderData();
  return (
    <>
      <h1 class="text-balance font-semibold font-title text-[1.75rem]/[2.125rem] wrap-anywhere md:text-2xl">
        {m.ideas_title()}
      </h1>
      <p>{m.ideas_intro()}</p>
      <Show when={rows().length} fallback={<p>{m.ideas_empty()}</p>}>
        <ul class="record-list">
          <For each={rows()} keyed={(row) => row.id}>
            {(row) => (
              <li class="mb-8 grid grid-cols-1 min-w-0 gap-4 *:[button]:justify-self-start">
                <h2 class="font-semibold text-xl wrap-anywhere">
                  <Link class={linkClass} to="/ideen/$id" params={{ id: row().id }}>
                    {row().title}
                  </Link>
                </h2>
                <p class={hintClass}>
                  {row().archivedAt === null ? m.idea_active() : m.idea_archived()} ·{" "}
                  {m.idea_programs({ count: row().trefferIds.length })}
                </p>
              </li>
            )}
          </For>
        </ul>
      </Show>
      <NewIdea />
    </>
  );
};

export const Route = createFileRoute("/ideen")({
  component: Ideas,
  loader: async () => (await get<{ rows: Row[] }>("/ideen")).rows,
});
