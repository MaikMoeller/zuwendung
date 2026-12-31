import { For, Show } from "solid-js";
import { focus } from "../forms.tsx";
import { m } from "../paraglide/messages.js";
import type { App } from "./action.ts";
import type { Tracked } from "./field.ts";

type Entry = { label: string; field: Tracked; stored: () => string };

/** Tells what is not saved yet and lets the person decide when someone else saved meanwhile. */
export const FormState = (props: { focusId: string; entries: Entry[] }) => {
  const conflicts = () => props.entries.filter(({ field }) => field.conflict());
  const decide = (choice: "keep" | "discard") => {
    for (const { field } of conflicts()) field[choice]();
    focus(props.focusId);
  };
  return (
    <>
      <Show when={props.entries.some(({ field }) => field.dirty())}>
        <p class="hint">{m.unsaved_hint()}</p>
      </Show>
      <Show when={conflicts().length}>
        <div class="entry">
          <p class="error">{m.conflict_hint()}</p>
          <dl class="facts">
            <For each={conflicts()}>
              {(entry) => (
                <div>
                  <dt>{m.conflict_stored({ label: entry.label })}</dt>
                  <dd class="record-text">{entry.stored() || m.conflict_empty()}</dd>
                </div>
              )}
            </For>
          </dl>
          <div class="record-actions">
            <button type="button" onClick={() => decide("keep")}>
              {m.conflict_keep()}
            </button>
            <button type="button" onClick={() => decide("discard")}>
              {m.conflict_take()}
            </button>
          </div>
        </div>
      </Show>
    </>
  );
};

/** Explains why approval and dispatch have to wait. */
export const UnsavedNotice = (props: { app: App; focusId: string }) => {
  const discard = () => {
    if (!window.confirm(m.unsaved_discard_confirm())) return;
    props.app.inputs.discard();
    focus(props.focusId);
  };
  return (
    <Show when={props.app.inputs.unsaved()}>
      <p>{m.unsaved_block()}</p>
      <button type="button" onClick={discard}>
        {m.unsaved_discard()}
      </button>
    </Show>
  );
};
