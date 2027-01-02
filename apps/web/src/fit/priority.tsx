import { actionsClass, Button, formClass, hintClass, typedTextClass } from "@zuwendung/ui";
import { createSignal, Show } from "solid-js";
import { FormState } from "../antrag/form-state.tsx";
import { busyState, Messages, Section } from "../antrag/parts.tsx";
import { createWorkAction, type Work } from "../deadlines/work.ts";
import { focus } from "../forms.tsx";
import { giveUp } from "../frame/give-up.ts";
import { timestampLabel } from "../funding.ts";
import { m } from "../paraglide/messages.js";
import { Area, Select } from "./fields.tsx";
import type { ProgramData } from "./load.ts";
import { createTracked } from "./tracked.ts";
import type { PriorityEntry } from "./types.ts";
import { priorityLabels } from "./words.ts";

const options = (): [string, string][] =>
  (["hoch", "mittel", "niedrig"] as const).map((value) => [value, priorityLabels[value]()]);

const Entry = (props: { entry: PriorityEntry }) => (
  <>
    <p>
      <strong>{priorityLabels[props.entry.priority]()}</strong>
    </p>
    <p class={typedTextClass}>{props.entry.reason}</p>
    <p class={hintClass}>
      {m.by_at({ name: props.entry.authorName, date: timestampLabel(props.entry.setAt) })}
      <Show when={props.entry.accessName}>
        {(access) => <> · {m.via_access({ access: access() })}</>}
      </Show>
    </p>
  </>
);

export const PrioritySection = (props: { work: Work; data: ProgramData }) => {
  const action = createWorkAction(props.work);
  const path = () => `/treffer/${encodeURIComponent(props.data.row.id)}/prioritaet`;
  const fit = () => props.data.fit;
  const form = createTracked(props.work, m.priority_title(), {
    priority: {
      label: m.priority_title(),
      stored: () => fit().priority?.priority ?? "mittel",
      show: (value) => new Map(options()).get(value) ?? value,
    },
    reason: { label: m.justification(), stored: () => fit().priority?.reason ?? "" },
  });
  const [editing, setEditing] = createSignal(false);
  const open = () => {
    action.setNotice("");
    setEditing(true);
    focus("priority-value");
  };
  const close = () => {
    setEditing(false);
    focus("prioritaet-edit");
  };
  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    const sent = form.values();
    const saved = await action.send(
      path(),
      "PUT",
      { ...sent, version: fit().priority?.version ?? null },
      { conflict: form.conflict, settle: () => form.settle(sent) },
    );
    if (saved && !form.dirty()) close();
  };
  const confirm = async ({ id, version }: PriorityEntry) => {
    if (await action.send(`${path()}/bestaetigen`, "POST", { id, version })) focus("prioritaet");
  };
  /** Puts the proposal into the form, where a person can adjust and save it. */
  const adopt = (proposal: PriorityEntry) => {
    form.fields.priority.set(proposal.priority);
    form.fields.reason.set(proposal.reason);
    open();
  };
  return (
    <Section id="prioritaet" title={m.priority_title()}>
      <Show when={fit().priority} fallback={<p>{m.priority_none()}</p>}>
        {(entry) => <Entry entry={entry()} />}
      </Show>
      <Show when={fit().priorityProposal}>
        {(proposal) => (
          <div class="grid grid-cols-1 gap-3 border-border border-t py-3 wrap-anywhere">
            <h3 class="font-semibold wrap-anywhere">{m.proposal()}</h3>
            <Entry entry={proposal()} />
            <div class={actionsClass}>
              <Button aria-disabled={busyState(action)} onClick={() => void confirm(proposal())}>
                {m.priority_confirm()}
              </Button>
              <Button onClick={() => adopt(proposal())}>{m.priority_change()}</Button>
            </div>
          </div>
        )}
      </Show>
      <Show
        when={editing()}
        fallback={
          <Button id="prioritaet-edit" onClick={open}>
            {m.priority_edit()}
          </Button>
        }
      >
        <form class={formClass} onSubmit={submit} aria-label={m.priority_set()}>
          <Select
            id="priority-value"
            label={m.priority_title()}
            field={form.fields.priority}
            options={options()}
          />
          <Area
            label={m.justification()}
            field={form.fields.reason}
            required
            maxlength={1000}
            rows={2}
          />
          <FormState focusId="prioritaet" entries={form.states()} />
          <div class={actionsClass}>
            <Button type="submit" aria-disabled={busyState(action)}>
              {m.priority_set()}
            </Button>
            <Button
              onClick={async () => {
                if (!(await giveUp(form))) return;
                close();
              }}
            >
              {m.cancel()}
            </Button>
          </div>
        </form>
      </Show>
      <Messages action={action} />
    </Section>
  );
};
