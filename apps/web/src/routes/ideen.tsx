import { createFileRoute, Link } from "@tanstack/solid-router";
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
    <form class="panel" onSubmit={submit} aria-label={m.idea_new()}>
      <h2>{m.idea_new()}</h2>
      <label>
        {m.idea_title()}
        <input name="title" required maxlength={200} />
      </label>
      <ErrorMessage text={error()} />
      <button type="submit" class="primary" disabled={busy()}>
        {m.idea_create()}
      </button>
    </form>
  );
};

const Ideas = () => {
  const rows = Route.useLoaderData();
  return (
    <>
      <h1>{m.ideas_title()}</h1>
      <p>{m.ideas_intro()}</p>
      <Show when={rows().length} fallback={<p>{m.ideas_empty()}</p>}>
        <ul class="record-list">
          <For each={rows()} keyed={(row) => row.id}>
            {(row) => (
              <li class="panel">
                <h2>
                  <Link to="/ideen/$id" params={{ id: row().id }}>
                    {row().title}
                  </Link>
                </h2>
                <p class="hint">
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
