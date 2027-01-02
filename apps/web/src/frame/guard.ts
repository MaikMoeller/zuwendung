import { useBlocker } from "@tanstack/solid-router";
import { m } from "../paraglide/messages.js";
import { ask } from "./ask.tsx";

/** Asks before leaving a page with typed input. Another part of the same page keeps it. */
export const guardInputs = (unsaved: () => boolean) =>
  useBlocker({
    shouldBlockFn: async ({ current, next }) =>
      current.pathname !== next.pathname &&
      unsaved() &&
      !(await ask(m.leave_confirm(), m.leave_action())),
    enableBeforeUnload: unsaved,
  });
