import { actionsClass, Button, formClass, hintClass } from "@zuwendung/ui";
import { createSignal, Show, untrack } from "solid-js";
import type { ProfileField } from "../../../../packages/foerderung/src/fit.ts";
import { FormState } from "../antrag/form-state.tsx";
import { busyState, Messages, Section } from "../antrag/parts.tsx";
import { createWorkAction, type Work } from "../deadlines/work.ts";
import { Area } from "../fit/fields.tsx";
import { createTracked } from "../fit/tracked.ts";
import { m } from "../paraglide/messages.js";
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
  const path = () => `/profil/felder/${props.field.field}`;
  const form = createTracked(props.work, untrack(name), {
    text: { label: m.profile_text(), stored: () => props.field.text },
  });
  const save = async (event: SubmitEvent) => {
    event.preventDefault();
    const sent = form.values();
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
  };
  const release = async (released: boolean) => {
    setLapsed(false);
    if (form.dirty()) {
      action.setNotice("");
      return void action.setError(m.save_text_first());
    }
    await action.send(`${path()}/freigabe`, "PUT", { released, version: props.field.version });
  };
  return (
    <Section id={`profil-${props.field.field}`} title={name()}>
      <form class={formClass} onSubmit={save} aria-label={name()}>
        <Area
          label={m.profile_text_for({ name: name() })}
          field={form.fields.text}
          maxlength={5000}
        />
        <Show when={!props.field.text}>
          <p class={hintClass}>
            <strong>{m.unknown()}</strong> · {m.profile_empty()}
          </p>
        </Show>
        <FormState focusId={`profil-${props.field.field}`} entries={form.states()} />
        <p>{props.field.released ? m.release_state_on() : m.release_state_off()}</p>
        <div class={actionsClass}>
          <Button type="submit" aria-disabled={busyState(action)}>
            {m.profile_save({ name: name() })}
          </Button>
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
        <p role="status">{lapsed() ? m.release_lapsed() : ""}</p>
        <Messages action={action} />
      </form>
    </Section>
  );
};
