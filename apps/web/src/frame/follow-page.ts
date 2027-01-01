import type { AnyRouter } from "@tanstack/solid-router";
import { m } from "../paraglide/messages.js";

const showTitle = (content: HTMLElement) => {
  const heading = content.querySelector("h1")?.textContent?.trim();
  const title = heading ? `${heading} · ${m.app_name()}` : m.app_name();
  if (document.title !== title) document.title = title;
};

/** The target of the address, or the content, unless the new page already took the focus itself */
const moveFocus = (content: HTMLElement, hash: string) => {
  const target = hash ? document.getElementById(hash) : null;
  if (target) {
    target.focus();
    return;
  }
  if (content !== document.activeElement && content.contains(document.activeElement)) return;
  content.focus({ preventScroll: true });
};

/** Names the document after its heading and moves the focus on every change of page or target. */
export const followPage = (router: AnyRouter, content: HTMLElement) => {
  const observer = new MutationObserver(() => showTitle(content));
  observer.observe(content, { childList: true, subtree: true, characterData: true });
  showTitle(content);
  const unsubscribe = router.subscribe(
    "onRendered",
    ({ fromLocation, toLocation, pathChanged, hashChanged }) => {
      if (fromLocation && pathChanged) moveFocus(content, toLocation.hash);
      else if ((!fromLocation || hashChanged) && toLocation.hash)
        document.getElementById(toLocation.hash)?.focus();
    },
  );
  return () => {
    observer.disconnect();
    unsubscribe();
  };
};
