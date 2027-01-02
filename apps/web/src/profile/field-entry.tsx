import { actionsClass, Button, formClass, SaveButton, typedTextClass } from "@zuwendung/ui";
import { Pencil } from "lucide";
import { createSignal, Show, untrack } from "solid-js";
import type { ProfileField } from "../../../../packages/foerderung/src/fit.ts";
import { FormState } from "../antrag/form-state.tsx";
import { busyState, Messages } from "../antrag/parts.tsx";
import { createWorkAction, type Work } from "../deadlines/work.ts";
import { Area } from "../fit/fields.tsx";
import { createTracked } from "../fit/tracked.ts";
import { ask } from "../frame/ask.tsx";
import { giveUp } from "../frame/give-up.tsx";
import { OpenForm } from "../frame/opened.tsx";
import { m } from "../paraglide/messages.js";
import { Entry, entryActionsClass } from "./entry.tsx";
import type { FieldState } from "./types.ts";

export const fieldLabels: Record<ProfileField, () => string> = {
  rechtsform: m.profile_legal_form,
  sitz: m.profile_seat,
  wirkungsgebiet: m.profile_region,
  satzungszwecke: m.profile_purposes,
  taetigkeiten: m.profile_activities,
  zielgruppen: m.profile_audiences,
  bisherige_projekte: m.profile_projects,
};

export const FieldEntry = (props: { work: Work; field: FieldState }) => {
  const action = createWorkAction(props.work);
  const [lapsed, setLapsed] = createSignal(false);
  const name = () => fieldLabels[props.field.field]();
  const id = () => `profil-${props.field.field}`;
  const path = () => `/profil/felder/${props.field.field}`;
  const form = createTracked(props.work, untrack(name), {
    text: { label: m.profile_text(), stored: () => props.field.text },
  });
  const save = async (event: SubmitEvent, close: () => void) => {
    event.preventDefault();
    const sent = form.values();
    const emptied = props.field.text && !sent.text.trim();
    if (
      emptied &&
      !(await ask(m.profile_clear_confirm({ name: name() }), m.profile_clear_action()))
    )
      return;
    const released = props.field.released;
    const changed = sent.text.trim() !== props.field.text;
    setLapsed(false);
    const saved = await action.send(
      path(),
      "PUT",
      { text: sent.text, version: props.field.version },
      { conflict: form.conflict, settle: () => form.settle(sent) },
    );
    if (saved && released && changed) setLapsed(true);
    // What was typed meanwhile stays in view.
    if (saved && !untrack(form.dirty)) close();
  };
  const release = async (released: boolean) => {
    setLapsed(false);
    if (form.dirty()) {
      action.setNotice("");
      return void action.setError(m.save_text_first());
    }
    if (!released && !(await ask(m.release_off_confirm({ name: name() }), m.release_off_action())))
      return;
    await action.send(`${path()}/freigabe`, "PUT", { released, version: props.field.version });
  };
  const cancel = async (close: () => void) => {
    if (action.busy() || !(await giveUp(form))) return;
    action.setError("");
    close();
  };
  return (
    <Entry id={id()} title={name()} released={props.field.released}>
      <Show
        when={props.field.text}
        fallback={
          <p class="text-muted-foreground">
            <strong>{m.unknown()}</strong> · {m.profile_empty()}
          </p>
        }
      >
        <p class={typedTextClass}>{props.field.text}</p>
      </Show>
      <div class={entryActionsClass}>
        <OpenForm id={`${id()}-aendern`} label={m.profile_edit({ name: name() })} icon={Pencil}>
          {(close) => (
            <form
              class={formClass}
              onSubmit={(event) => void save(event, close)}
              aria-label={name()}
            >
              <Area
                label={m.profile_text_for({ name: name() })}
                field={form.fields.text}
                maxlength={5000}
                rows={5}
              />
              <FormState focusId={id()} entries={form.states()} />
              <div class={actionsClass}>
                <SaveButton
                  label={m.profile_save({ name: name() })}
                  busyLabel={m.saving()}
                  busy={action.busy()}
                />
                <Button aria-disabled={busyState(action)} onClick={() => void cancel(close)}>
                  {m.cancel()}
                </Button>
              </div>
            </form>
          )}
        </OpenForm>
        <Show when={props.field.released || props.field.text}>
          <Button
            aria-disabled={busyState(action)}
            onClick={() => void release(!props.field.released)}
          >
            {props.field.released
              ? m.release_off({ name: name() })
              : m.release_on({ name: name() })}
          </Button>
        </Show>
      </div>
      <p role="status" class="empty:hidden">
        {lapsed() ? m.release_lapsed() : ""}
      </p>
      <Messages action={action} />
    </Entry>
  );
};
