import { useBlocker } from "@tanstack/solid-router";
import { flush, untrack } from "solid-js";
import { createInputs } from "../antrag/field.ts";
import { createState } from "../antrag/state.ts";
import type { Work } from "../deadlines/work.ts";
import { focus } from "../forms.tsx";
import { m } from "../paraglide/messages.js";

/** Reloads in place, because a failing route loader would take all typed input with it. */
export const createPage = <T extends object>(loaded: () => T, load: () => Promise<T>) => {
  const inputs = createInputs();
  const { data, outdated, reload } = createState(loaded, load, () => inputs.remember());
  const work: Work = {
    akteId: "",
    // Paths of these pages are written out, they reach across programmes, ideas and givers.
    base: "",
    inputs,
    reload: async (settle) => {
      const before = untrack(inputs.left).length;
      const current = await reload(settle);
      flush();
      // The focused field may be among those that are gone.
      if (untrack(inputs.left).length > before && document.activeElement === document.body)
        focus("eingaben");
      return current;
    },
    outdated,
  };
  useBlocker({
    shouldBlockFn: ({ current, next }) =>
      current.pathname !== next.pathname &&
      untrack(inputs.unsaved) &&
      !window.confirm(m.leave_confirm()),
    enableBeforeUnload: () => untrack(inputs.unsaved),
  });
  return { work, data };
};
