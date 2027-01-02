import { flush, untrack } from "solid-js";
import { createInputs } from "../antrag/field.ts";
import { createState } from "../antrag/state.ts";
import type { Work } from "../deadlines/work.ts";
import { focus } from "../forms.tsx";
import { guardInputs } from "../frame/guard.ts";

/** Reloads in place, because a failing route loader would take all typed input with it. */
export const createPage = <T extends object>(
  loaded: () => T,
  load: () => Promise<T>,
  akteId = "",
) => {
  const inputs = createInputs();
  const { data, outdated, reload } = createState(loaded, load, () => inputs.remember());
  const work: Work = {
    akteId,
    // Without a case the paths are written out, they reach across programmes, ideas and givers.
    base: akteId && `/akten/${encodeURIComponent(akteId)}`,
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
  guardInputs(() => untrack(inputs.unsaved));
  return { work, data };
};
