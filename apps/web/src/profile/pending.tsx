import {
  actionsClass,
  Button,
  formClass,
  hintClass,
  SaveButton,
  typedTextClass,
} from "@zuwendung/ui";
import { Check, Pencil, Plus } from "lucide";
import { Show, untrack } from "solid-js";
import { FormState } from "../antrag/form-state.tsx";
import { busyState, Messages } from "../antrag/parts.tsx";
import { createWorkAction, type Work } from "../deadlines/work.ts";
import { Area, Input } from "../fit/fields.tsx";
import { createTracked } from "../fit/tracked.ts";
import { focus } from "../forms.tsx";
import { ask } from "../frame/ask.tsx";
import { giveUp } from "../frame/give-up.tsx";
import { OpenForm } from "../frame/opened.tsx";
import { dateLabel } from "../funding.ts";
import { m } from "../paraglide/messages.js";
import { Entry, entryActionsClass } from "./entry.tsx";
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
  const save = async (event: SubmitEvent, close: () => void) => {
    event.preventDefault();
    const sent = form.values();
    const emptied = pending().text && !sent.text.trim();
    if (emptied && !(await ask(m.pending_clear_confirm(), m.profile_clear_action()))) return;
    const saved = await action.send(
      "/profil/satzung-beschlossen",
      "PUT",
      { text: sent.text, version: pending().version },
      { conflict: form.conflict, settle: () => form.settle(sent) },
    );
    if (saved && !untrack(form.dirty)) close();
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
  const cancel = async (input: Parameters<typeof giveUp>[0], close: () => void) => {
    if (action.busy() || !(await giveUp(input))) return;
    action.setError("");
    close();
  };
  return (
    <Entry id="satzung-beschlossen" title={m.pending_title()}>
      <p class={hintClass}>{m.pending_hint()}</p>
      <Show when={pending().text} fallback={<p>{m.pending_none()}</p>}>
        <p class={typedTextClass}>{pending().text}</p>
      </Show>
      <Show when={props.profile.purposesRegisteredOn}>
        {(date) => <p>{m.last_registered({ date: dateLabel(date()) })}</p>}
      </Show>
      <div class={entryActionsClass}>
        <OpenForm
          id="beschluss-aendern"
          label={pending().text ? m.pending_edit() : m.pending_add()}
          icon={pending().text ? Pencil : Plus}
        >
          {(close) => (
            <form
              class={formClass}
              onSubmit={(event) => void save(event, close)}
              aria-label={m.pending_title()}
            >
              <Area label={m.pending_text()} field={form.fields.text} maxlength={5000} rows={5} />
              <FormState focusId="satzung-beschlossen" entries={form.states()} />
              <div class={actionsClass}>
                <SaveButton label={m.pending_save()} busyLabel={m.saving()} busy={action.busy()} />
                <Button aria-disabled={busyState(action)} onClick={() => void cancel(form, close)}>
                  {m.cancel()}
                </Button>
              </div>
            </form>
          )}
        </OpenForm>
        <Show when={pending().text}>
          <OpenForm id="beschluss-eingetragen" label={m.register_action()} icon={Check}>
            {(close) => (
              <form class={formClass} onSubmit={register} aria-label={m.register_action()}>
                <Input label={m.registered_on()} field={day.fields.date} type="date" required />
                <div class={actionsClass}>
                  <SaveButton
                    label={m.register_action()}
                    busyLabel={m.saving()}
                    busy={action.busy()}
                  />
                  <Button aria-disabled={busyState(action)} onClick={() => void cancel(day, close)}>
                    {m.cancel()}
                  </Button>
                </div>
              </form>
            )}
          </OpenForm>
        </Show>
      </div>
      <Messages action={action} />
    </Entry>
  );
};
