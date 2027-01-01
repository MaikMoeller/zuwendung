import { createFileRoute, Link } from "@tanstack/solid-router";
import { linkTargetClass, PageHead } from "@zuwendung/ui";
import { createMemo, createSignal, Loading, onSettled, Show } from "solid-js";
import { api } from "../api.ts";
import { Enroll } from "../forms.tsx";
import { m } from "../paraglide/messages.js";

const Invitation = () => {
  const [token, setToken] = createSignal(window.location.hash.slice(1));
  onSettled(() => {
    const read = () => setToken(window.location.hash.slice(1));
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  });
  const result = createMemo(async () => {
    const candidate = token();
    if (!/^[A-Za-z0-9_-]{43}$/.test(candidate)) return { invalid: true };
    const response = await api("/invitations/check", "POST", { token: candidate });
    if (response.ok) return { candidate };
    return response.status === 410 ? { invalid: true } : { failed: true };
  });
  return (
    <section class="mx-auto grid grid-cols-1 w-full max-w-[33rem]">
      <PageHead title={m.invite()} />
      <div class="grid grid-cols-1 gap-4">
        <Loading on={token()} fallback={<p role="status">{m.loading()}</p>}>
          <Show
            when={result().candidate}
            keyed
            fallback={
              <p role="alert">{result().failed ? m.error_generic() : m.invite_invalid()}</p>
            }
          >
            {(validToken) => (
              <Enroll endpoint="/invitations/accept" action={m.invite()} token={validToken} />
            )}
          </Show>
        </Loading>
        <p>
          <Link class={linkTargetClass} to="/anmelden">
            {m.sign_in()}
          </Link>
        </p>
      </div>
    </section>
  );
};
export const Route = createFileRoute("/einladung")({ component: Invitation });
