import { actionsClass, Button, buttonClass, hintClass, typedTextClass } from "@zuwendung/ui";
import { createSignal, For, Show } from "solid-js";
import { busyState, Messages, Section } from "../antrag/parts.tsx";
import { focus } from "../forms.tsx";
import { ask } from "../frame/ask.tsx";
import { timestampLabel } from "../funding.ts";
import { m } from "../paraglide/messages.js";
import { EntryForm, kindName } from "./entry-form.tsx";
import { Due, personName } from "./people.tsx";
import type { CaseData, Entry } from "./types.ts";
import { createWorkAction, type Work, type WorkAction } from "./work.ts";

type Props = { work: Work; data: CaseData; readOnly: boolean };

const EntryFacts = (props: { entry: Entry; today: string }) => (
  <>
    <p class={hintClass}>
      {kindName[props.entry.kind]()} · {m.entry_due()}:{" "}
      <Due day={props.entry.due} today={props.today} done={props.entry.doneAt !== null} /> ·{" "}
      {m.assignee()}: {personName(props.entry.assignee)}
    </p>
    <Show when={props.entry.doneAt}>
      {(at) => (
        <p>
          {m.entry_done_by({
            date: timestampLabel(at()),
            name: props.entry.doneBy ?? m.unknown(),
          })}
        </p>
      )}
    </Show>
    <Show when={props.entry.note}>
      <p class={typedTextClass}>{props.entry.note}</p>
    </Show>
  </>
);

const EntryItem = (props: Props & { entry: Entry; action: WorkAction }) => {
  const [editing, setEditing] = createSignal(false);
  const heading = () => `entry-${props.entry.id}`;
  const path = () => `/fristen/${encodeURIComponent(props.entry.id)}`;
  const done = () => props.entry.doneAt !== null;
  const toggle = async () => {
    const target = heading();
    const body = { version: props.entry.version, done: !done() };
    const message = done() ? m.entry_reopened() : m.entry_completed();
    if (await props.action.send(`${path()}/erledigt`, "POST", body, undefined, message))
      focus(target);
  };
  const remove = async () => {
    if (!(await ask(m.entry_remove_confirm({ name: props.entry.title }), m.delete_action())))
      return;
    const body = { version: props.entry.version };
    if (await props.action.send(path(), "DELETE", body, undefined, m.entry_removed()))
      focus("fristen");
  };
  return (
    <li class="grid grid-cols-1 gap-3 border-border border-t py-4 wrap-anywhere">
      <h3 id={heading()} tabindex={-1} class={typedTextClass}>
        {props.entry.title}
      </h3>
      <EntryFacts entry={props.entry} today={props.data.today} />
      <Show when={props.entry.obligationId}>
        {(id) => (
          <p>
            {m.entry_from_obligation()}{" "}
            <a class={buttonClass({ variant: "ghost" })} href={`#pflicht-${id()}`}>
              {m.entry_to_obligation({ name: props.entry.title })}
            </a>
          </p>
        )}
      </Show>
      <Show when={!props.readOnly}>
        <Show
          when={editing() && (!done() || props.entry.obligationId)}
          fallback={
            <div class={actionsClass}>
              <Show when={!props.entry.obligationId}>
                <Button aria-disabled={busyState(props.action)} onClick={() => void toggle()}>
                  {done()
                    ? m.entry_reopen({ name: props.entry.title })
                    : m.entry_complete({ name: props.entry.title })}
                </Button>
              </Show>
              <Show when={!done() || props.entry.obligationId}>
                <Button id={`edit-${props.entry.id}`} onClick={() => setEditing(true)}>
                  {m.entry_edit_name({ name: props.entry.title })}
                </Button>
                <Show when={!props.entry.obligationId}>
                  <Button aria-disabled={busyState(props.action)} onClick={() => void remove()}>
                    {m.entry_remove({ name: props.entry.title })}
                  </Button>
                </Show>
              </Show>
            </div>
          }
        >
          <EntryForm
            work={props.work}
            people={props.data.people}
            entry={props.entry}
            close={() => setEditing(false)}
          />
        </Show>
      </Show>
    </li>
  );
};

export const EntriesSection = (props: Props) => {
  // Lives here, because entries move and vanish with their own buttons.
  const action = createWorkAction(props.work);
  return (
    <Section id="fristen" title={m.entries_title()}>
      <Show when={props.readOnly}>
        <p>{m.entries_read_only()}</p>
      </Show>
      <Show when={props.data.entries.length} fallback={<p>{m.entries_empty()}</p>}>
        <ul class="grid grid-cols-1">
          <For each={props.data.entries} keyed={(entry) => entry.id}>
            {(entry) => (
              <EntryItem
                work={props.work}
                data={props.data}
                readOnly={props.readOnly}
                entry={entry()}
                action={action}
              />
            )}
          </For>
        </ul>
      </Show>
      <Messages action={action} />
      <Show when={!props.readOnly}>
        <h3 class="font-semibold wrap-anywhere">{m.entry_new()}</h3>
        <EntryForm work={props.work} people={props.data.people} assignee={props.data.assignee} />
      </Show>
    </Section>
  );
};
