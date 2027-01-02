import {
  actionsClass,
  Button,
  errorClass,
  factsClass,
  hintClass,
  SaveButton,
  typedTextClass,
} from "@zuwendung/ui";
import { For, Show } from "solid-js";
import { focus } from "../forms.tsx";
import { ask } from "../frame/ask.tsx";
import { m } from "../paraglide/messages.js";
import { type Action, type App, createAction } from "./action.ts";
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
        <p class={hintClass}>{m.unsaved_hint()}</p>
      </Show>
      <Show when={conflicts().length}>
        <div class="grid grid-cols-1 gap-3 border-border border-t py-3 wrap-anywhere">
          <p class={errorClass}>{m.conflict_hint()}</p>
          <dl class={factsClass}>
            <For each={conflicts()}>
              {(entry) => (
                <div>
                  <dt>{m.conflict_stored({ label: entry.label })}</dt>
                  <dd class={typedTextClass}>{entry.stored() || m.conflict_empty()}</dd>
                </div>
              )}
            </For>
          </dl>
          <div class={actionsClass}>
            <Button onClick={() => decide("keep")}>{m.conflict_keep()}</Button>
            <Button onClick={() => decide("discard")}>{m.conflict_take()}</Button>
          </div>
        </div>
      </Show>
    </>
  );
};

/** Saving and leaving a form that was opened to add something */
export const FormActions = (props: { label: string; action: Action; cancel: () => void }) => (
  <div class={actionsClass}>
    <SaveButton label={props.label} busyLabel={m.saving()} busy={props.action.busy()} />
    <Button
      aria-disabled={busyState(props.action)}
      onClick={() => props.action.busy() || props.cancel()}
    >
      {m.cancel()}
    </Button>
  </div>
);

/** Explains why approval and dispatch have to wait. */
export const UnsavedNotice = (props: { app: App; focusId: string }) => {
  const discard = async () => {
    if (!(await ask(m.unsaved_discard_confirm(), m.discard_action()))) return;
    props.app.inputs.discardBlocking();
    focus(props.focusId);
  };
  return (
    <Show when={props.app.inputs.blocking()}>
      <p>{m.unsaved_block()}</p>
      <Show when={props.app.inputs.blockingLabels().length}>
        <p class={`${hintClass} wrap-anywhere`}>
          {m.unsaved_where({ names: props.app.inputs.blockingLabels().join(", ") })}
        </p>
      </Show>
      <Button onClick={discard}>{m.unsaved_discard()}</Button>
    </Show>
  );
};

/** Typed text whose field is gone, so it can still be copied. */
export const LeftInputs = (props: { app: Pick<App, "inputs">; focusId: string }) => {
  const discard = async () => {
    if (!(await ask(m.left_discard_confirm(), m.discard_action()))) return;
    props.app.inputs.discardLeft();
    focus(props.focusId);
  };
  const count = () => props.app.inputs.left().length;
  return (
    <>
      <p role="status" class="sr-only">
        {count() ? m.left_title() : ""}
      </p>
      <Show when={count()}>
        <Section id="eingaben" title={m.left_title()}>
          <p>{m.left_hint()}</p>
          <dl class={factsClass}>
            <For each={props.app.inputs.left()}>
              {(entry) => (
                <div>
                  <dt>{entry.label}</dt>
                  <dd class={typedTextClass}>{entry.input.typed() || m.conflict_empty()}</dd>
                </div>
              )}
            </For>
          </dl>
          <Button onClick={discard}>{m.left_discard()}</Button>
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
      <div class="grid grid-cols-1 gap-3 border-border border-t py-3 wrap-anywhere">
        <p class={errorClass}>{m.outdated_hint()}</p>
        <Button aria-disabled={busyState(action)} onClick={() => void reload()}>
          {m.reload_state()}
        </Button>
        <Messages action={action} />
      </div>
    </Show>
  );
};
