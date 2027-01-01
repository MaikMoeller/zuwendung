import { createFileRoute, useRouter } from "@tanstack/solid-router";
import {
  Button,
  formClass,
  hintClass,
  List,
  PageHead,
  StateMessage,
  TextField,
} from "@zuwendung/ui";
import { KeyRound } from "lucide";
import { createSignal, For, Show } from "solid-js";
import { type AccessKey, api, auth, type Member } from "../api.ts";
import { ErrorMessage, focus } from "../forms.tsx";
import { ask } from "../frame/ask.tsx";
import { m } from "../paraglide/messages.js";

const People = () => {
  const members = Route.useLoaderData();
  const context = Route.useRouteContext();
  const router = useRouter();
  const [link, setLink] = createSignal("");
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
    } catch {
      setError(m.error_generic());
    } finally {
      setBusy(false);
    }
  };
  const invite = () =>
    run(async () => {
      const result = await api<{ token: string }>("/invitations", "POST");
      if (!result.ok) return void setError(m.error_generic());
      setLink(`${location.origin}/einladung#${result.data.token}`);
    });
  const copy = () =>
    run(async () => {
      await navigator.clipboard.writeText(link());
      setNotice(m.invite_copied());
    });
  const remove = (person: Member) =>
    run(async () => {
      if (!(await ask(m.confirm_remove({ name: person.name }), m.remove_action()))) return;
      const result = await api(`/members/${encodeURIComponent(person.id)}`, "DELETE");
      if (!result.ok)
        return void setError(result.error === "last_member" ? m.last_member() : m.error_generic());
      if (person.id === context().session?.id) {
        location.assign("/anmelden");
        return;
      }
      await router.invalidate();
      setNotice(m.person_removed({ name: person.name }));
      focus("members-title");
    });
  return (
    <>
      <PageHead title={m.members()} id="members-title" />
      <section
        class="mb-8 grid grid-cols-1 min-w-0 gap-4 *:[button]:justify-self-start"
        aria-label={m.members()}
      >
        <List>
          <For each={members().people}>
            {(person) => (
              <li class="flex min-w-0 flex-wrap items-center justify-between gap-3 px-4 py-3 wrap-anywhere">
                <div>
                  <strong>{person.name}</strong>
                  <br />
                  {person.email}
                  <p class={hintClass}>
                    {m.role()} <Show when={person.id === context().session?.id}>({m.self()})</Show>
                  </p>
                </div>
                <Show when={members().people.length > 1}>
                  <Button
                    aria-disabled={busy() ? "true" : "false"}
                    onClick={() => void remove(person)}
                  >
                    {m.remove_person({ name: person.name })}
                  </Button>
                </Show>
              </li>
            )}
          </For>
        </List>
        <Show when={members().people.length === 1}>
          <p class={hintClass}>{m.last_member()}</p>
        </Show>
        <Button
          type="button"
          variant="primary"
          aria-disabled={busy() ? "true" : "false"}
          onClick={() => void invite()}
        >
          {m.invite_create()}
        </Button>
        <Show when={link()}>
          <div class={formClass}>
            <TextField
              label={m.invite_link()}
              type="text"
              value={link()}
              readonly
              spellcheck={false}
              aria-describedby="link-expiry"
            />
            <p class={hintClass} id="link-expiry">
              {m.invite_expiry()}
            </p>
            <Button aria-disabled={busy() ? "true" : "false"} onClick={() => void copy()}>
              {m.invite_copy()}
            </Button>
          </div>
        </Show>
        <ErrorMessage text={error()} />
        <p role="status">{notice()}</p>
      </section>
      <Passkeys keys={members().keys} />
    </>
  );
};

const Passkeys = (props: { keys: AccessKey[] }) => {
  const router = useRouter();
  const [error, setError] = createSignal("");
  const [notice, setNotice] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const change = async (key?: AccessKey) => {
    if (busy()) return;
    if (
      key &&
      !(await ask(
        m.passkey_remove_confirm({ name: key.name ?? m.passkey_default() }),
        m.passkey_remove(),
      ))
    )
      return;
    if (busy()) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = key
        ? await auth.passkey.deletePasskey({ id: key.id })
        : await auth.passkey.addPasskey({ name: m.passkey_default() });
      if (result.error) {
        setError(m.error_generic());
        return;
      }
      await router.invalidate();
      setNotice(key ? m.passkey_removed() : m.passkey_added());
      if (key) focus("passkeys-title");
    } catch {
      setError(m.error_generic());
    } finally {
      setBusy(false);
    }
  };
  return (
    <section
      class="mb-8 grid grid-cols-1 min-w-0 gap-4 *:[button]:justify-self-start"
      aria-labelledby="passkeys-title"
    >
      <h2 class="font-semibold text-xl wrap-anywhere" id="passkeys-title" tabindex={-1}>
        {m.passkeys()}
      </h2>
      <Show
        when={props.keys.length}
        fallback={
          <StateMessage icon={KeyRound} title={m.passkey_empty()} text={m.passkey_note()} />
        }
      >
        <List>
          <For each={props.keys}>
            {(key) => (
              <li class="flex min-w-0 flex-wrap items-center justify-between gap-3 px-4 py-3 wrap-anywhere">
                <span>{key.name ?? m.passkey_default()}</span>
                <Button aria-disabled={busy() ? "true" : "false"} onClick={() => void change(key)}>
                  {m.passkey_remove()}
                </Button>
              </li>
            )}
          </For>
        </List>
      </Show>
      <Show when={props.keys.length}>
        <p class={hintClass}>{m.passkey_note()}</p>
      </Show>
      <Button aria-disabled={busy() ? "true" : "false"} onClick={() => void change()}>
        {m.passkey_add()}
      </Button>
      <ErrorMessage text={error()} />
      <p role="status">{notice()}</p>
    </section>
  );
};

export const Route = createFileRoute("/personen")({
  component: People,
  loader: async () => {
    const [people, keys] = await Promise.all([
      api<{ members: Member[] }>("/members"),
      api<AccessKey[]>("/auth/passkey/list-user-passkeys"),
    ]);
    if (!people.ok || !keys.ok) throw new Error("People unavailable");
    return { people: people.data.members, keys: keys.data };
  },
});
