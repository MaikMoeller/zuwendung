import { createFileRoute, useRouter } from "@tanstack/solid-router";
import { Button, controlClass, formClass, hintClass, labelClass } from "@zuwendung/ui";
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
      <h1
        class="text-balance font-semibold font-title text-[1.75rem]/[2.125rem] wrap-anywhere md:text-2xl"
        id="members-title"
        tabindex={-1}
      >
        {m.members()}
      </h1>
      <section
        class="mb-8 grid grid-cols-1 min-w-0 gap-4 *:[button]:justify-self-start"
        aria-label={m.members()}
      >
        <ul class="divide-y divide-border rounded-lg border border-border *:flex *:flex-wrap *:items-center *:justify-between *:gap-3 *:px-4 *:py-3 *:wrap-anywhere">
          <For each={members().people}>
            {(person) => (
              <li>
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
        </ul>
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
            <label class={labelClass}>
              {m.invite_link()}
              <input
                class={controlClass}
                type="text"
                value={link()}
                readonly
                spellcheck={false}
                aria-describedby="link-expiry"
              />
            </label>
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
  const change = async (id?: string) => {
    if (busy()) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = id
        ? await auth.passkey.deletePasskey({ id })
        : await auth.passkey.addPasskey({ name: m.passkey_default() });
      if (result.error) {
        setError(m.error_generic());
        return;
      }
      await router.invalidate();
      setNotice(id ? m.passkey_removed() : m.passkey_added());
      if (id) focus("passkeys-title");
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
      <Show when={props.keys.length}>
        <ul class="divide-y divide-border rounded-lg border border-border *:flex *:flex-wrap *:items-center *:justify-between *:gap-3 *:px-4 *:py-3 *:wrap-anywhere">
          <For each={props.keys}>
            {(key) => (
              <li>
                <span>{key.name ?? m.passkey_default()}</span>
                <Button
                  aria-disabled={busy() ? "true" : "false"}
                  onClick={() => void change(key.id)}
                >
                  {m.passkey_remove()}
                </Button>
              </li>
            )}
          </For>
        </ul>
      </Show>
      <p class={hintClass}>{m.passkey_note()}</p>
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
