import { Link, useNavigate, useRouterState } from "@tanstack/solid-router";
import { cn } from "@zuwendung/ui";
import type { Element } from "solid-js";
import { createEffect, For, Show, untrack } from "solid-js";
import { m } from "../paraglide/messages.js";
import { activeTab, hiddenTab } from "./tab-state.ts";

export type Tab = {
  key: string;
  label: string;
  count?: number | undefined;
  content: () => Element;
};

/** Opens the part that hides the target in the address, and then moves the focus to the target. */
export const openTargets = (search: (key: string) => object) => {
  const location = useRouterState({ select: (state) => state.location });
  const navigate = useNavigate();
  createEffect(
    () => location().hash && { hash: location().hash, visit: location().state },
    (target) => {
      if (!target) return;
      const element = document.getElementById(target.hash);
      const tab = hiddenTab(element);
      if (!tab) return;
      void navigate({
        to: ".",
        search: search(tab) as never,
        hash: target.hash,
        replace: true,
        resetScroll: false,
      }).then(() => element?.focus());
    },
  );
};

/**
 * Parts of one page, each with its own address. All of them stay in the document, so typed input
 * survives the change, and each is built only once. A target in the address opens the part it is in.
 */
export const Tabs = (props: { tabs: readonly Tab[] }) => {
  const location = useRouterState({ select: (state) => state.location });
  const keys = () => props.tabs.map(({ key }) => key);
  const active = () => activeTab(keys(), location().search);
  const search = (key: string) => ({ bereich: key === keys()[0] ? undefined : key }) as never;
  openTargets(search);
  // let: the element exists only once the bar is rendered.
  let bar: HTMLElement | undefined;
  // On a phone the bar scrolls sideways. Only the bar may move, never the page.
  const showActive = () => {
    const link = bar?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!bar || !link) return;
    const [outer, inner] = [bar.getBoundingClientRect(), link.getBoundingClientRect()];
    if (inner.left < outer.left) bar.scrollLeft -= outer.left - inner.left;
    if (inner.right > outer.right) bar.scrollLeft += inner.right - outer.right;
  };
  // The first time, the bar is not in the document yet, and a font that loads late widens it.
  createEffect(active, () => {
    requestAnimationFrame(() => void document.fonts.ready.then(showActive));
  });
  return (
    <>
      <nav
        ref={(element) => {
          bar = element;
        }}
        aria-label={m.tabs_label()}
        class="mt-6 overflow-x-auto border-border border-b"
      >
        <ul class="flex gap-1">
          <For each={props.tabs} keyed={(tab) => tab.key}>
            {(tab) => (
              <li>
                <Link
                  to="."
                  search={search(tab().key)}
                  replace
                  resetScroll={false}
                  activeOptions={{ exact: true, explicitUndefined: false }}
                  aria-current={active() === tab().key ? "page" : undefined}
                  class={cn(
                    "-mb-px flex min-h-tap min-w-tap items-center justify-center gap-2 whitespace-nowrap border-b-2 px-3 text-sm focus-visible:-outline-offset-2",
                    active() === tab().key
                      ? "border-primary font-semibold text-foreground"
                      : "border-transparent text-muted-foreground hover:text-foreground",
                  )}
                >
                  {tab().label}
                  <Show when={tab().count !== undefined}>
                    <span class="text-muted-foreground tabular-nums">{tab().count}</span>
                  </Show>
                </Link>
              </li>
            )}
          </For>
        </ul>
      </nav>
      <For each={props.tabs} keyed={(tab) => tab.key}>
        {(tab) => (
          <div data-tab={tab().key} hidden={active() !== tab().key} class="pt-5">
            {untrack(() => tab().content())}
          </div>
        )}
      </For>
    </>
  );
};
