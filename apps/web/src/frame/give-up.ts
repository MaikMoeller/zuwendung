import { untrack } from "solid-js";
import { m } from "../paraglide/messages.js";
import { ask } from "./ask.tsx";

type Given = { dirty: () => boolean; discard: () => unknown };

/** Leaves a form without saving. Asks first if something was typed or picked, then drops it. */
export const giveUp = async (...inputs: Given[]) => {
  const dirty = untrack(() => inputs.some((input) => input.dirty()));
  if (dirty && !(await ask(m.cancel_confirm(), m.discard_action()))) return false;
  for (const input of inputs) input.discard();
  return true;
};
