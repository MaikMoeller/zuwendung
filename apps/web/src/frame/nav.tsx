import { Link, useLocation } from "@tanstack/solid-router";
import { buttonClass, cn, Icon } from "@zuwendung/ui";
import { ChevronLeft, LogOut, Menu } from "lucide";
import { createUniqueId, For, Show } from "solid-js";
import { CaptureButton } from "../capture/button.tsx";
import { m } from "../paraglide/messages.js";
import { type Area, type AreaGroup, areaGroups, backOf, mainAreas } from "./areas.ts";
import { logoAddress } from "./logo.ts";
import { signOut } from "./sign-out.ts";

const Brand = () => (
  <Link to="/" class="inline-flex min-h-11 max-w-full items-center gap-2.5 rounded-md">
    <Show
      when={logoAddress()}
      fallback={
        <span
          aria-hidden="true"
          class="grid size-8 place-items-center rounded-md bg-primary font-bold text-primary-foreground"
        >
          {m.app_name().charAt(0)}
        </span>
      }
    >
      {(address) => (
        <img
          src={address()}
          alt=""
          class="h-10 min-w-0 max-w-20 rounded-md bg-logo-surface object-contain p-1 [filter:var(--logo-filter)]"
        />
      )}
    </Show>
    <span class="shrink-0 whitespace-nowrap font-semibold font-title text-xl" translate="no">
      {m.app_name()}
    </span>
  </Link>
);

const sideItem =
  "flex min-h-11 w-full items-center gap-2.5 rounded-md px-2 text-left text-muted-foreground text-sm hover:bg-accent-surface hover:text-foreground data-[status=active]:bg-accent-surface data-[status=active]:font-semibold data-[status=active]:text-foreground";

const SideLink = (props: { area: Area }) => (
  <li>
    <Link to={props.area.to} activeOptions={{ exact: props.area.to === "/" }} class={sideItem}>
      <Icon icon={props.area.icon} />
      {props.area.label()}
    </Link>
  </li>
);

const SideGroup = (props: { group: AreaGroup }) => {
  const id = createUniqueId();
  return (
    <>
      <p id={id} class="px-2 pt-3 pb-1 text-muted-foreground text-xs">
        {props.group.title()}
      </p>
      <ul aria-labelledby={id}>
        <For each={props.group.areas}>{(area) => <SideLink area={area} />}</For>
      </ul>
    </>
  );
};

/** All areas in groups, from 768 px on */
export const Sidebar = () => (
  <div class="sticky top-0 hidden h-dvh flex-col overflow-y-auto border-border border-r bg-sidebar px-3 py-3.5 md:flex">
    <header class="px-2 pb-2">
      <Brand />
    </header>
    <nav aria-label={m.nav()} class="flex grow flex-col">
      <ul>
        <For each={mainAreas}>{(area) => <SideLink area={area} />}</For>
      </ul>
      <For each={areaGroups}>{(group) => <SideGroup group={group} />}</For>
      <div class="mt-auto pt-4">
        <ul class="border-border border-t pt-2">
          <li>
            <button type="button" class={sideItem} onClick={() => void signOut()}>
              <Icon icon={LogOut} />
              {m.sign_out()}
            </button>
          </li>
          <li>
            <Link to="/rechtliches" class={sideItem}>
              {m.legal()}
            </Link>
          </li>
        </ul>
      </div>
    </nav>
  </div>
);

/** The bar at the top of phones. Without a session it is the only one, on any screen. */
export const TopBar = (props: { signedIn: boolean }) => {
  const location = useLocation();
  return (
    <header
      class={cn(
        "flex h-14 items-center justify-between gap-2 px-4 md:px-10",
        props.signedIn && "md:hidden",
      )}
    >
      <Show
        when={props.signedIn && backOf(location().pathname, location().search)}
        fallback={<Brand />}
      >
        {(back) => (
          <Link
            to={back().to}
            class="-ml-1 inline-flex min-h-11 items-center gap-1 rounded-md pr-2"
          >
            <Icon icon={ChevronLeft} />
            <span class="font-semibold text-sm">{back().label()}</span>
          </Link>
        )}
      </Show>
      <Show when={props.signedIn}>
        <CaptureButton variant="ghost" />
      </Show>
    </header>
  );
};

const tab =
  "flex min-h-[3.75rem] flex-col items-center justify-center gap-0.5 text-muted-foreground text-xs data-[status=active]:font-semibold data-[status=active]:text-foreground";

/** The bar at the bottom of phones */
export const TabBar = () => {
  const path = useLocation({ select: (location) => location.pathname });
  const inMore = () => !mainAreas.some(({ to }) => to === `/${path().split("/")[1]}`);
  return (
    <nav
      aria-label={m.nav()}
      class="fixed inset-x-0 bottom-0 z-10 border-border border-t bg-background pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <ul class="grid grid-cols-5">
        <For each={mainAreas}>
          {(area) => (
            <li>
              <Link to={area.to} activeOptions={{ exact: area.to === "/" }} class={tab}>
                <Icon icon={area.icon} size={22} />
                {area.label()}
              </Link>
            </li>
          )}
        </For>
        <li>
          <Link
            to="/mehr"
            {...(inMore() && path() !== "/mehr" ? { "aria-current": "true" } : {})}
            class={cn(tab, inMore() && "font-semibold text-foreground")}
          >
            <Icon icon={Menu} size={22} />
            {m.more()}
          </Link>
        </li>
      </ul>
    </nav>
  );
};

export const LegalFooter = () => (
  <footer class="mt-auto px-4 py-4 text-center">
    <Link to="/rechtliches" class={buttonClass({ variant: "ghost" })}>
      {m.legal()}
    </Link>
  </footer>
);
