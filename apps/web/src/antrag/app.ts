import { useBlocker } from "@tanstack/solid-router";
import { createSignal, flush, untrack } from "solid-js";
import { focus } from "../forms.tsx";
import { m } from "../paraglide/messages.js";
import type { App } from "./action.ts";
import { createInputs } from "./field.ts";
import { createState } from "./state.ts";
import type { Words } from "./words.ts";

type Options<D extends object> = {
  akteId: () => string;
  /** Path below /api */
  base: () => string;
  words: Words;
  initial: () => D;
  load: () => Promise<D>;
  version: (data: D) => number;
};

/** The state of a page on which something is written, approved and sent. */
export const createApp = <D extends object>(options: Options<D>) => {
  const inputs = createInputs();
  const { data, outdated, reload } = createState(options.initial, options.load, () =>
    inputs.remember(),
  );
  const [lost, setLost] = createSignal(false);
  const [changes, setChanges] = createSignal(0);
  const app: App = {
    get akteId() {
      return options.akteId();
    },
    get base() {
      return options.base();
    },
    words: options.words,
    version: () => options.version(data() as D),
    revoked: () => setLost(true),
    inputs,
    reload: async (settle) => {
      const before = untrack(inputs.left).length;
      const loaded = await reload(settle);
      flush();
      // The focused field may be among those that are gone.
      if (untrack(inputs.left).length > before && document.activeElement === document.body)
        focus("eingaben");
      return loaded;
    },
    focus: (id) => {
      if (document.activeElement?.id !== "eingaben") focus(id);
    },
    outdated,
    changing: () => changes() > 0,
    setChanging: (step) => setChanges((current) => current + step),
  };
  useBlocker({
    shouldBlockFn: ({ current, next }) =>
      current.pathname !== next.pathname &&
      untrack(inputs.unsaved) &&
      !window.confirm(m.leave_confirm()),
    enableBeforeUnload: () => untrack(inputs.unsaved),
  });
  return { app, data: data as () => D, lost, approved: () => setLost(false) };
};
