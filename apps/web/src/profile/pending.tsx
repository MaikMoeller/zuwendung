import { Button, formClass, hintClass } from "@zuwendung/ui";
import { Show } from "solid-js";
import { FormState } from "../antrag/form-state.tsx";
import { busyState, Messages, Section } from "../antrag/parts.tsx";
import { createWorkAction, type Work } from "../deadlines/work.ts";
import { Area, Input } from "../fit/fields.tsx";
import { createTracked } from "../fit/tracked.ts";
import { focus } from "../forms.tsx";
import { ask } from "../frame/ask.tsx";
import { dateLabel } from "../funding.ts";
import { m } from "../paraglide/messages.js";
import type { Profile } from "./types.ts";

export const PendingPurposes = (props: { work: Work; profile: Profile }) => {
  const action = createWorkAction(props.work);
  const pending = () => props.profile.pendingPurposes;
  // Registering replaces this field, so it must still be the one that is shown.
  const purposes = () => props.profile.fields.find(({ field }) => field === "satzungszwecke");
  const form = createTracked(props.work, m.pending_title(), {
    text: { label: m.profile_text(), stored: () => pending().text },
  });
  const day = createTracked(props.work, m.pending_title(), {
    date: { label: m.registered_on(), stored: () => "" },
  });
  const save = async (event: SubmitEvent) => {
    event.preventDefault();
    const sent = form.values();
    await action.send(
      "/profil/satzung-beschlossen",
      "PUT",
      { text: sent.text, version: pending().version },
      { conflict: form.conflict, settle: () => form.settle(sent) },
    );
  };
  const register = async (event: SubmitEvent) => {
    event.preventDefault();
    if (form.dirty()) {
      action.setNotice("");
      return void action.setError(m.save_text_first());
    }
    if (!(await ask(m.register_confirm(), m.register_action()))) return;
    const sent = day.values();
    const done = await action.send(
      "/profil/satzung-beschlossen/eingetragen",
      "POST",
      { date: sent.date, version: pending().version, purposesVersion: purposes()?.version ?? 1 },
      { settle: () => day.settle(sent) },
    );
    if (done) focus("profil-satzungszwecke");
  };
  return (
    <Section id="satzung-beschlossen" title={m.pending_title()}>
      <p class={hintClass}>{m.pending_hint()}</p>
      <Show when={props.profile.purposesRegisteredOn}>
        {(date) => <p>{m.last_registered({ date: dateLabel(date()) })}</p>}
      </Show>
      <form class={formClass} onSubmit={save} aria-label={m.pending_title()}>
        <Area label={m.pending_text()} field={form.fields.text} maxlength={5000} />
        <FormState focusId="satzung-beschlossen" entries={form.states()} />
        <Button type="submit" aria-disabled={busyState(action)}>
          {m.pending_save()}
        </Button>
      </form>
      <Show when={pending().text}>
        <form class={formClass} onSubmit={register} aria-label={m.register_action()}>
          <Input label={m.registered_on()} field={day.fields.date} type="date" required />
          <Button type="submit" aria-disabled={busyState(action)}>
            {m.register_action()}
          </Button>
        </form>
      </Show>
      <Messages action={action} />
    </Section>
  );
};
