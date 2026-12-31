import { For, Show } from "solid-js";
import { focus } from "../forms.tsx";
import { m } from "../paraglide/messages.js";
import { type App, createAction } from "./action.ts";
import type { Tracked } from "./field.ts";
import { busyState, Messages, Section } from "./parts.tsx";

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

/** Typed text whose field is gone, so it can still be copied. */
export const LeftInputs = (props: { app: Pick<App, "inputs">; focusId: string }) => {
  const discard = () => {
    if (!window.confirm(m.left_discard_confirm())) return;
    props.app.inputs.discardLeft();
    focus(props.focusId);
  };
  const count = () => props.app.inputs.left().length;
  return (
    <>
      <p role="status" class="visually-hidden">
        {count() ? m.left_title() : ""}
      </p>
      <Show when={count()}>
        <Section id="eingaben" title={m.left_title()}>
          <p>{m.left_hint()}</p>
          <dl class="facts">
            <For each={props.app.inputs.left()}>
              {(entry) => (
                <div>
                  <dt>{entry.label}</dt>
                  <dd class="record-text">{entry.input.typed() || m.conflict_empty()}</dd>
                </div>
              )}
            </For>
          </dl>
          <button type="button" onClick={discard}>
            {m.left_discard()}
          </button>
        </Section>
      </Show>
    </>
  );
};

/** The page keeps the last loaded state if loading fails, and says so. */
export const OutdatedNotice = (props: {
  app: Pick<App, "outdated" | "reload">;
  focusId: string;
}) => {
  const action = createAction();
  const reload = async () => {
    const loaded = await action.run(async () => {
      if (await props.app.reload()) return true;
      action.setError(m.error_generic());
      return false;
    });
    if (loaded) focus(props.focusId);
  };
  return (
    <Show when={props.app.outdated()}>
      <div class="entry">
        <p class="error">{m.outdated_hint()}</p>
        <button type="button" aria-disabled={busyState(action)} onClick={() => void reload()}>
          {m.reload_state()}
        </button>
        <Messages action={action} />
      </div>
    </Show>
  );
};
