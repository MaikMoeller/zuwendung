import { createRootRoute, Link, Outlet, redirect } from "@tanstack/solid-router";
import { createSignal, Show } from "solid-js";
import { api, auth, type Session } from "../api.ts";
import { m } from "../paraglide/messages.js";

const Shell = () => {
  const context = Route.useRouteContext();
  const [error, setError] = createSignal(false);
  const signOut = async () => {
    try {
      const result = await auth.signOut();
      if (!result.error) {
        location.assign("/anmelden");
        return;
      }
    } catch {
      /* The same message covers a network failure. */
    }
    setError(true);
  };
  return (
    <>
      <a class="skip" href="#content">
        {m.skip()}
      </a>
      <header class="top">
        <div class="top-inner">
          <Link class="brand" to="/">
            {m.app_name()}
          </Link>
          <Show when={context().session}>
            <nav aria-label={m.nav()}>
              <Link to="/" activeOptions={{ exact: true }}>
                {m.home()}
              </Link>
              <Link to="/treffer">{m.leads()}</Link>
              <Link to="/suche">{m.search_title()}</Link>
              <Link to="/ideen">{m.ideas_title()}</Link>
              <Link to="/foerdergeber">{m.givers_title()}</Link>
              <Link to="/verein">{m.profile_title()}</Link>
              <Link to="/akten">{m.cases()}</Link>
              <Link to="/fristen">{m.schedule_title()}</Link>
              <Link to="/zahlungen">{m.payments_title()}</Link>
              <Link to="/vereinsunterlagen">{m.library_title()}</Link>
              <Link to="/personen">{m.members()}</Link>
              <Link to="/zugaenge">{m.access_title()}</Link>
              <button type="button" onClick={signOut}>
                {m.sign_out()}
              </button>
            </nav>
          </Show>
        </div>
      </header>
      <main id="content" tabindex={-1}>
        <Show when={error()}>
          <p class="error" role="alert">
            {m.error_generic()}
          </p>
        </Show>
        <Outlet />
      </main>
      <footer>
        <Link to="/rechtliches">{m.legal()}</Link>
      </footer>
    </>
  );
};

export const Route = createRootRoute({
  component: Shell,
  pendingComponent: () => (
    <main>
      <p role="status">{m.loading()}</p>
    </main>
  ),
  errorComponent: () => (
    <main>
      <h1>{m.error_generic()}</h1>
      <a href="/">{m.home()}</a>
    </main>
  ),
  notFoundComponent: () => <h1>{m.not_found()}</h1>,
  beforeLoad: async ({ location }) => {
    const result = await api<Session>("/session");
    if (!result.ok && result.status !== 401) throw new Error("Session unavailable");
    const session = result.ok ? result.data : null;
    if (
      session ||
      ["/anmelden", "/einrichtung", "/einladung", "/rechtliches"].includes(
        location.pathname.replace(/\/$/, ""),
      )
    )
      return { session };
    throw redirect({ to: "/anmelden" });
  },
});
