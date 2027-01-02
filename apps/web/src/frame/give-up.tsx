import { Button } from "@zuwendung/ui";
import { untrack } from "solid-js";
import { m } from "../paraglide/messages.js";
import { ask } from "./ask.tsx";

type Given = { dirty: () => boolean; discard: () => unknown };

/** Leaves a form without saving. Asks first if something was typed or picked, then drops it. */
export const giveUp = async (...inputs: Given[]) => {
  const dirty = untrack(() => inputs.some((input) => input.dirty()));
  if (dirty && !(await ask(m.cancel_confirm(), m.discard_action(), m.keep_editing()))) return false;
  for (const input of inputs) input.discard();
  return true;
};

/** Leaves a form. It waits while something is saved, because that can no longer be stopped. */
export const CancelButton = (props: { busy: boolean; inputs: Given[]; onCancel: () => void }) => (
  <Button
    aria-disabled={props.busy ? "true" : "false"}
    onClick={async () => {
      if (!props.busy && (await giveUp(...props.inputs))) props.onCancel();
    }}
  >
    {m.cancel()}
  </Button>
);
