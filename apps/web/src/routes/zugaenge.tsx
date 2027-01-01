import { createFileRoute, useRouter } from "@tanstack/solid-router";
import {
  actionsClass,
  Button,
  formClass,
  hintClass,
  List,
  PageHead,
  SaveButton,
  SelectField,
  StateMessage,
  sectionClass,
  TextField,
} from "@zuwendung/ui";
import { KeyRound } from "lucide";
import { createSignal, For, Show } from "solid-js";
import { api } from "../api.ts";
import { ErrorMessage, focus } from "../forms.tsx";
import { ask } from "../frame/ask.tsx";
import { OpenForm } from "../frame/opened.tsx";
import { timestampLabel } from "../funding.ts";
import { m } from "../paraglide/messages.js";
import { NewToken } from "../zugaenge/new-token.tsx";

const rights = {
  suche: { label: m.access_search, hint: m.access_search_hint },
  schreiben: { label: m.access_write, hint: m.access_write_hint },
};
type Access = {
  id: string;
  name: string;
  right: keyof typeof rights;
  personName: string;
  display: string;
  expiresAt: number;
  lastUsedAt: number | null;
  expired: boolean;
};
type Created = { id: string; token: string };

const AccessList = (props: { rows: Access[]; busy: boolean; revoke: (row: Access) => void }) => (
  <section class={sectionClass} aria-labelledby="access-list">
    <h2 class="font-semibold text-xl wrap-anywhere" id="access-list" tabindex={-1}>
      {m.access_existing()}
    </h2>
    <Show
      when={props.rows.length}
      fallback={
        <StateMessage icon={KeyRound} title={m.access_empty()} text={m.access_empty_hint()} />
      }
    >
      <List>
        <For each={props.rows}>
          {(row) => (
            <li class="flex min-w-0 flex-wrap items-center justify-between gap-3 px-4 py-3 wrap-anywhere">
              <div>
                <strong>{row.name}</strong> <code>{row.display}…</code>
                <br />
                {rights[row.right].label()} · {row.personName}
                <br />
                {m.access_expiry({ date: timestampLabel(row.expiresAt) })}
                <Show when={row.expired}> ({m.access_expired()})</Show>
                <br />
                {row.lastUsedAt === null
                  ? m.access_unused()
                  : m.access_last_used({ date: timestampLabel(row.lastUsedAt) })}
              </div>
              <Button
                aria-disabled={props.busy ? "true" : "false"}
                aria-label={m.access_revoke_name({ name: row.name })}
                onClick={() => props.revoke(row)}
              >
                {m.access_revoke_short()}
              </Button>
            </li>
          )}
        </For>
      </List>
    </Show>
  </section>
);

const CreateAccess = (props: {
  busy: boolean;
  create: (event: SubmitEvent) => void;
  close: () => void;
}) => (
  <form class={formClass} onSubmit={props.create}>
    <TextField
      label={m.access_name()}
      id="access-name"
      type="text"
      name="name"
      required
      maxlength={120}
    />
    <SelectField label={m.access_right()} name="right" aria-describedby="access-rights">
      <option value="suche">{m.access_search()}</option>
      <option value="schreiben">{m.access_write()}</option>
    </SelectField>
    <div id="access-rights">
      <For each={Object.values(rights)}>
        {(right) => (
          <p class={hintClass}>
            <strong>{right.label()}</strong> {right.hint()}
          </p>
        )}
      </For>
    </div>
    <div class={actionsClass}>
      <SaveButton
        variant="primary"
        label={m.access_create()}
        busyLabel={m.saving()}
        busy={props.busy}
      />
      <Button
        aria-disabled={props.busy ? "true" : "false"}
        onClick={() => {
          if (props.busy) return;
          props.close();
        }}
      >
        {m.cancel()}
      </Button>
    </div>
  </form>
);

const AccessPage = () => {
  const rows = Route.useLoaderData();
  const router = useRouter();
  const [fresh, setFresh] = createSignal<Created>();
  const [notice, setNotice] = createSignal("");
  const [error, setError] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const run = async (operation: () => Promise<void>) => {
    if (busy()) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await operation();
      await router.invalidate();
    } catch {
      setError(m.error_generic());
    } finally {
      setBusy(false);
    }
  };
  const create = (event: SubmitEvent, close: () => void) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!(form instanceof HTMLFormElement)) return;
    const input = Object.fromEntries(new FormData(form));
    void run(async () => {
      const result = await api<Created>("/zugaenge", "POST", input);
      if (!result.ok) throw new Error("Access creation failed");
      close();
      setFresh(result.data);
    });
  };
  const revoke = async (row: Access) => {
    if (!(await ask(m.access_revoke_confirm({ name: row.name }), m.revoke_action()))) return;
    void run(async () => {
      const result = await api(`/zugaenge/${encodeURIComponent(row.id)}`, "DELETE");
      if (!result.ok) throw new Error("Access revocation failed");
      if (fresh()?.id === row.id) setFresh(undefined);
      setNotice(m.access_revoked({ name: row.name }));
      focus("access-list");
    });
  };
  const hide = () => {
    setFresh(undefined);
    focus("create-access");
  };

  return (
    <>
      <PageHead title={m.access_title()}>
        <Show when={!fresh()}>
          <OpenForm id="create-access" label={m.access_create()} variant="primary" head>
            {(close) => (
              <CreateAccess create={(event) => create(event, close)} busy={busy()} close={close} />
            )}
          </OpenForm>
        </Show>
      </PageHead>
      <section class="mb-8 grid min-w-0 gap-4" aria-label={m.access_create()}>
        <ErrorMessage text={error()} />
        <p>{m.access_duration()}</p>
        <TextField
          label={m.access_endpoint()}
          type="url"
          readonly
          value={new URL("/mcp", location.origin).href}
        />
        <Show when={fresh()} keyed>
          {(entry) => <NewToken token={entry.token} onClose={hide} />}
        </Show>
      </section>
      <p role="status">{notice()}</p>
      <AccessList rows={rows()} revoke={revoke} busy={busy()} />
    </>
  );
};

export const Route = createFileRoute("/zugaenge")({
  component: AccessPage,
  loader: async () => {
    const result = await api<{ rows: Access[] }>("/zugaenge");
    if (!result.ok) throw new Error("Access list unavailable");
    return result.data.rows;
  },
});
