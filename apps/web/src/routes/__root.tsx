import {
  createRootRoute,
  Outlet,
  redirect,
  useRouter,
  useRouterState,
} from "@tanstack/solid-router";
import { cn, Skeleton } from "@zuwendung/ui";
import type { Element } from "solid-js";
import { onSettled, Show } from "solid-js";
import { api, type Session } from "../api.ts";
import { CaptureDialog } from "../capture/dialog.tsx";
import { AskDialog } from "../frame/ask.tsx";
import { followPage } from "../frame/follow-page.ts";
import { showLogo } from "../frame/logo.ts";
import { LegalFooter, Sidebar, TabBar, TopBar } from "../frame/nav.tsx";
import { signOutFailed } from "../frame/sign-out.ts";
import { loadError, NotFound } from "../frame/states.tsx";
import { m } from "../paraglide/messages.js";

/** Says that the next page is on its way, while the current one stays. */
const Loading = () => {
  const loading = useRouterState({ select: (state) => state.isLoading });
  return (
    <p
      role="status"
      class="pointer-events-none fixed inset-x-0 top-2 z-20 flex justify-center text-sm"
    >
      <Show when={loading()}>
        <span class="loading-hint rounded-md border border-border bg-background px-3 py-1 shadow-md">
          {m.loading()}
        </span>
      </Show>
    </p>
  );
};

const SkipLink = () => (
  <a
    href="#content"
    class="fixed top-2 left-2 z-30 -translate-y-20 rounded-md bg-primary px-4 py-3 font-semibold text-primary-foreground focus:translate-y-0"
  >
    {m.skip()}
  </a>
);

const Shell = () => {
  const context = Route.useRouteContext();
  const router = useRouter();
  const signedIn = () => Boolean(context().session);
  // let: the element exists only once the page is rendered.
  let content: HTMLElement | undefined;
  onSettled(() => (content ? followPage(router, content) : undefined));
  return (
    <>
      <SkipLink />
      <Loading />
      <div class={cn(signedIn() && "md:grid md:grid-cols-[14rem_minmax(0,1fr)]")}>
        <Show when={signedIn()}>
          <Sidebar />
        </Show>
        <div class="flex min-h-dvh min-w-0 flex-col">
          <TopBar signedIn={signedIn()} />
          <main
            id="content"
            tabindex={-1}
            ref={(element) => {
              content = element;
            }}
            class={cn(
              "w-full max-w-[70rem] px-4 pt-2 outline-none md:px-8 md:pt-5",
              signedIn()
                ? "pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-12"
                : "mx-auto pb-8",
            )}
          >
            <Show when={signOutFailed()}>
              <p class="mb-4 text-danger" role="alert">
                {m.error_generic()}
              </p>
            </Show>
            <Outlet />
          </main>
          <Show when={!signedIn()}>
            <LegalFooter />
          </Show>
        </div>
      </div>
      <Show when={signedIn()}>
        <TabBar />
        <CaptureDialog />
      </Show>
      <AskDialog />
    </>
  );
};

/** The frame while nobody knows who is signed in: still loading, or the session did not load */
const Bare = (props: { failed?: boolean; children: Element }) => {
  const router = useRouter();
  // let: the element exists only once the page is rendered.
  let content: HTMLElement | undefined;
  onSettled(() => {
    if (!content) return;
    // What had the focus went away with the whole page.
    if (props.failed && document.activeElement === document.body) content.focus();
    return followPage(router, content);
  });
  return (
    <>
      <SkipLink />
      <div class="flex min-h-dvh flex-col">
        <TopBar signedIn={false} />
        <main
          id="content"
          tabindex={-1}
          ref={(element) => {
            content = element;
          }}
          class="mx-auto w-full max-w-[70rem] px-4 py-8 outline-none md:px-8"
        >
          {props.children}
        </main>
        <LegalFooter />
      </div>
    </>
  );
};

export const Route = createRootRoute({
  component: Shell,
  pendingComponent: () => (
    <Bare>
      <div>
        <Skeleton label={m.loading()} />
      </div>
    </Bare>
  ),
  errorComponent: (props) => <Bare failed>{loadError(m.load_failed)({ reset: props.reset })}</Bare>,
  notFoundComponent: NotFound,
  beforeLoad: async ({ location }) => {
    const result = await api<Session>("/session");
    if (!result.ok && result.status !== 401) throw new Error("Session unavailable");
    const session = result.ok ? result.data : null;
    showLogo(session?.logo ?? null);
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
