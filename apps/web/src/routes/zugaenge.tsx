import { createFileRoute, useRouter } from "@tanstack/solid-router";
import { Button, controlClass, formClass, hintClass, labelClass } from "@zuwendung/ui";
import { createSignal, For, Show } from "solid-js";
import { api } from "../api.ts";
import { ErrorMessage, focus } from "../forms.tsx";
import { ask } from "../frame/ask.tsx";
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
  <section
    class="mb-8 grid grid-cols-1 min-w-0 gap-4 *:[button]:justify-self-start"
    aria-labelledby="access-list"
  >
    <h2 class="font-semibold text-xl wrap-anywhere" id="access-list" tabindex={-1}>
      {m.access_existing()}
    </h2>
    <Show when={props.rows.length} fallback={<p>{m.access_empty()}</p>}>
      <ul class="divide-y divide-border rounded-lg border border-border *:flex *:flex-wrap *:items-center *:justify-between *:gap-3 *:px-4 *:py-3 *:wrap-anywhere">
        <For each={props.rows}>
          {(row) => (
            <li>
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
                onClick={() => props.revoke(row)}
              >
                {m.access_revoke({ name: row.name })}
              </Button>
            </li>
          )}
        </For>
      </ul>
    </Show>
  </section>
);

const CreateAccess = (props: { busy: boolean; create: (event: SubmitEvent) => void }) => (
  <form class={formClass} onSubmit={props.create}>
    <label class={labelClass}>
      {m.access_name()}
      <input
        class={controlClass}
        id="access-name"
        type="text"
        name="name"
        required
        maxlength={120}
      />
    </label>
    <label class={labelClass}>
      {m.access_right()}
      <select class={controlClass} name="right" aria-describedby="access-rights">
        <option value="suche">{m.access_search()}</option>
        <option value="schreiben">{m.access_write()}</option>
      </select>
    </label>
    <div id="access-rights">
      <For each={Object.values(rights)}>
        {(right) => (
          <p class={hintClass}>
            <strong>{right.label()}</strong> {right.hint()}
          </p>
        )}
      </For>
    </div>
    <Button variant="primary" type="submit" aria-disabled={props.busy ? "true" : "false"}>
      {m.access_create()}
    </Button>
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
  const create = (event: SubmitEvent) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!(form instanceof HTMLFormElement)) return;
    const input = Object.fromEntries(new FormData(form));
    void run(async () => {
      const result = await api<Created>("/zugaenge", "POST", input);
      if (!result.ok) throw new Error("Access creation failed");
      setFresh(result.data);
      form.reset();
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
    focus("access-name");
  };

  return (
    <>
      <h1 class="text-balance font-semibold font-title text-[1.75rem]/[2.125rem] wrap-anywhere md:text-2xl">
        {m.access_title()}
      </h1>
      <section
        class="mb-8 grid grid-cols-1 min-w-0 gap-4 *:[button]:justify-self-start"
        aria-labelledby="access-create"
      >
        <h2 class="font-semibold text-xl wrap-anywhere" id="access-create">
          {m.access_create()}
        </h2>
        <p>{m.access_duration()}</p>
        <label class={labelClass}>
          {m.access_endpoint()}
          <input
            class={controlClass}
            type="url"
            readonly
            value={new URL("/mcp", location.origin).href}
          />
        </label>
        <CreateAccess create={create} busy={busy()} />
        <ErrorMessage text={error()} />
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
