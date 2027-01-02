import { createFileRoute, Link } from "@tanstack/solid-router";
import {
  actionsClass,
  Button,
  formClass,
  hintClass,
  List,
  PageHead,
  rowClass,
  SaveButton,
  StateMessage,
  TextField,
} from "@zuwendung/ui";
import { Lightbulb } from "lucide";
import { createSignal, For, Show } from "solid-js";
import { api } from "../api.ts";
import { get } from "../fit/load.ts";
import type { Idea } from "../fit/types.ts";
import { ErrorMessage } from "../forms.tsx";
import { giveUp } from "../frame/give-up.ts";
import { guardInputs } from "../frame/guard.ts";
import { OpenForm } from "../frame/opened.tsx";
import { writeError } from "../funding.ts";
import { m } from "../paraglide/messages.js";

type Row = Idea & { trefferIds: string[] };

const NewIdea = (props: { close: () => void }) => {
  const navigate = Route.useNavigate();
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  const [dirty, setDirty] = createSignal(false);
  guardInputs(dirty);
  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    if (busy()) return;
    const title = String(new FormData(event.currentTarget as HTMLFormElement).get("title"));
    setBusy(true);
    setError("");
    try {
      const result = await api<{ idea: Idea }>("/ideen", "POST", { title });
      if (!result.ok) return void setError(writeError(result.error));
      await navigate({
        to: "/ideen/$id",
        params: { id: result.data.idea.id },
        ignoreBlocker: true,
      });
    } catch {
      setError(m.error_generic());
    } finally {
      setBusy(false);
    }
  };
  return (
    <form class={formClass} onSubmit={submit} aria-label={m.idea_new()}>
      <TextField
        label={m.idea_title()}
        name="title"
        required
        maxlength={200}
        onInput={(event) => setDirty(event.currentTarget.value.trim() !== "")}
      />
      <ErrorMessage text={error()} />
      <div class={actionsClass}>
        <SaveButton
          variant="primary"
          label={m.idea_create()}
          busyLabel={m.saving()}
          busy={busy()}
        />
        <Button
          aria-disabled={busy() ? "true" : "false"}
          onClick={async () => {
            if (busy()) return;
            if (!(await giveUp({ dirty, discard: () => setDirty(false) }))) return;
            props.close();
          }}
        >
          {m.cancel()}
        </Button>
      </div>
    </form>
  );
};

const Ideas = () => {
  const rows = Route.useLoaderData();
  return (
    <>
      <PageHead title={m.ideas_title()} note={m.ideas_intro()}>
        <OpenForm id="new-idea" label={m.idea_new()} variant="primary" head>
          {(close) => <NewIdea close={close} />}
        </OpenForm>
      </PageHead>
      <Show
        when={rows().length}
        fallback={
          <StateMessage icon={Lightbulb} title={m.ideas_empty()} text={m.ideas_empty_hint()} />
        }
      >
        <List>
          <For each={rows()} keyed={(row) => row.id}>
            {(row) => (
              <li>
                <Link class={rowClass} to="/ideen/$id" params={{ id: row().id }}>
                  <div class="min-w-0 wrap-anywhere">
                    <p class="font-semibold">{row().title}</p>
                    <p class={hintClass}>
                      {row().archivedAt === null ? m.idea_active() : m.idea_archived()} ·{" "}
                      {m.idea_programs({ count: row().trefferIds.length })}
                    </p>
                  </div>
                </Link>
              </li>
            )}
          </For>
        </List>
      </Show>
    </>
  );
};

export const Route = createFileRoute("/ideen")({
  component: Ideas,
  loader: async () => (await get<{ rows: Row[] }>("/ideen")).rows,
});
