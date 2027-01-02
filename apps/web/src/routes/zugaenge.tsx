import { createFileRoute } from "@tanstack/solid-router";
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
import { createSignal, For, Show, untrack } from "solid-js";
import { createAction } from "../antrag/action.ts";
import { OutdatedNotice } from "../antrag/form-state.tsx";
import { busyState } from "../antrag/parts.tsx";
import { createState } from "../antrag/state.ts";
import { api } from "../api.ts";
import { ErrorMessage, focus, holdFocus } from "../forms.tsx";
import { ask } from "../frame/ask.tsx";
import { CancelButton } from "../frame/give-up.tsx";
import { guardInputs } from "../frame/guard.ts";
import { OpenForm } from "../frame/opened.tsx";
import { timestampLabel } from "../funding.ts";
import { m } from "../paraglide/messages.js";
import { NewToken, tokenId } from "../zugaenge/new-token.tsx";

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
const errorId = "access-error";
const listId = "access-list";

const loadAccess = async () => {
  const result = await api<{ rows: Access[] }>("/zugaenge");
  if (!result.ok) throw new Error("Access list unavailable");
  return result.data.rows;
};

const createAccess = (loaded: () => Access[]) => {
  const { data, outdated, reload } = createState(loaded, loadAccess);
  const action = createAction();
  const [fresh, setFresh] = createSignal<Created>();
  /** Where the error stands: in the form, at the credential with this id or at the top */
  const [place, setPlace] = createSignal<string>("top");
  const errorAt = (where: string) => (place() === where ? action.error() : "");
  const clear = () => {
    action.setError("");
    action.setNotice("");
  };
  const fail = (where: string, text: string) => {
    setPlace(where);
    action.setError(text);
    return false;
  };
  const create = (input: object) => {
    const move = holdFocus();
    return action.run(async () => {
      const result = await api<Created>("/zugaenge", "POST", input);
      if (!result.ok) return fail("form", m.error_generic());
      // Nobody can show the token again, so it comes first, whatever happens to the list.
      setFresh(result.data);
      move(tokenId);
      return (await reload()) || fail("top", m.saved_not_loaded());
    });
  };
  const revoke = async (row: Access) => {
    if (action.busy()) return;
    if (!(await ask(m.access_revoke_confirm({ name: row.name }), m.revoke_action()))) return;
    const move = holdFocus();
    const done = await action.run(async () => {
      const result = await api(`/zugaenge/${encodeURIComponent(row.id)}`, "DELETE");
      if (!result.ok) return fail(row.id, m.error_generic());
      if (untrack(fresh)?.id === row.id) setFresh(undefined);
      if (!(await reload())) return fail("top", m.saved_not_loaded());
      action.setNotice(m.access_revoked({ name: row.name }));
      return true;
    });
    move(done ? listId : errorId);
  };
  const hide = () => {
    setFresh(undefined);
    focus("create-access");
  };
  const refresh = async () => {
    const loaded = await reload();
    if (loaded) clear();
    return loaded;
  };
  return {
    rows: data,
    outdated,
    reload: refresh,
    action,
    fresh,
    errorAt,
    clear,
    create,
    revoke,
    hide,
  };
};
type State = ReturnType<typeof createAccess>;

const AccessList = (props: { state: State }) => (
  <section class={sectionClass} aria-labelledby={listId}>
    <h2 class="font-semibold text-base wrap-anywhere" id={listId} tabindex={-1}>
      {m.access_existing()}
    </h2>
    <Show
      when={props.state.rows().length}
      fallback={
        <StateMessage icon={KeyRound} title={m.access_empty()} text={m.access_empty_hint()} />
      }
    >
      <List>
        <For each={props.state.rows()}>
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
              <ErrorMessage text={props.state.errorAt(row.id)} id={errorId} />
              <Button
                aria-disabled={busyState(props.state.action)}
                aria-label={m.access_revoke_name({ name: row.name })}
                onClick={() => void props.state.revoke(row)}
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

const CreateAccess = (props: { state: State; close: () => void }) => {
  const [dirty, setDirty] = createSignal(false);
  guardInputs(dirty);
  const changed = (event: Event) => {
    if (!(event.currentTarget instanceof HTMLFormElement)) return;
    const input = new FormData(event.currentTarget);
    setDirty(String(input.get("name")).trim() !== "" || input.get("right") !== "suche");
  };
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    if (!(event.currentTarget instanceof HTMLFormElement)) return;
    void props.state.create(Object.fromEntries(new FormData(event.currentTarget)));
  };
  return (
    <form class={formClass} onInput={changed} onChange={changed} onSubmit={submit}>
      <TextField
        label={m.access_name()}
        id="access-name"
        type="text"
        name="name"
        // The form closes after saving, what is typed now would be lost.
        readonly={props.state.action.busy()}
        required
        maxlength={120}
      />
      <SelectField
        label={m.access_right()}
        name="right"
        aria-describedby="access-rights"
        disabled={props.state.action.busy()}
      >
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
      <ErrorMessage text={props.state.errorAt("form")} />
      <div class={actionsClass}>
        <SaveButton
          variant="primary"
          label={m.access_create()}
          busyLabel={m.saving()}
          busy={props.state.action.busy()}
        />
        <CancelButton
          busy={props.state.action.busy()}
          inputs={[{ dirty, discard: () => setDirty(false) }]}
          onCancel={() => {
            props.state.clear();
            props.close();
          }}
        />
      </div>
    </form>
  );
};

const AccessPage = () => {
  const state = createAccess(Route.useLoaderData());
  return (
    <>
      <PageHead title={m.access_title()}>
        <Show when={!state.fresh()}>
          <OpenForm
            id="create-access"
            label={m.access_create()}
            variant="primary"
            head
            onOpen={state.clear}
          >
            {(close) => <CreateAccess state={state} close={close} />}
          </OpenForm>
        </Show>
      </PageHead>
      <section class="mb-6 grid min-w-0 gap-4" aria-label={m.access_create()}>
        <ErrorMessage text={state.errorAt("top")} id={errorId} />
        <OutdatedNotice app={state} focusId={listId} />
        <p>{m.access_duration()}</p>
        <TextField
          label={m.access_endpoint()}
          type="url"
          readonly
          value={new URL("/mcp", location.origin).href}
        />
        <Show when={state.fresh()} keyed>
          {(entry) => <NewToken token={entry.token} onClose={state.hide} />}
        </Show>
      </section>
      <p role="status">{state.action.notice()}</p>
      <AccessList state={state} />
    </>
  );
};

export const Route = createFileRoute("/zugaenge")({
  component: AccessPage,
  loader: loadAccess,
  // The page reloads itself. The router only loads when someone opens it.
  staleTime: Number.POSITIVE_INFINITY,
  gcTime: 0,
});
