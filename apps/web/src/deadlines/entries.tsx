import { createSignal, For, Show } from "solid-js";
import { busyState, Messages, Section } from "../antrag/parts.tsx";
import { focus } from "../forms.tsx";
import { timestampLabel } from "../funding.ts";
import { m } from "../paraglide/messages.js";
import { EntryForm, kindName } from "./entry-form.tsx";
import { Due, personName } from "./people.tsx";
import type { CaseData, Entry } from "./types.ts";
import { createWorkAction, type Work, type WorkAction } from "./work.ts";

type Props = { work: Work; data: CaseData; readOnly: boolean };

const EntryFacts = (props: { entry: Entry; today: string }) => (
  <>
    <p class="hint">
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
      <p class="record-text">{props.entry.note}</p>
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
    if (!window.confirm(m.entry_remove_confirm({ name: props.entry.title }))) return;
    const body = { version: props.entry.version };
    if (await props.action.send(path(), "DELETE", body, undefined, m.entry_removed()))
      focus("fristen");
  };
  return (
    <li class="entry">
      <h3 id={heading()} tabindex={-1} class="record-text">
        {props.entry.title}
      </h3>
      <EntryFacts entry={props.entry} today={props.data.today} />
      <Show when={props.entry.obligationId}>
        {(id) => (
          <p>
            {m.entry_from_obligation()}{" "}
            <a class="action-link" href={`#pflicht-${id()}`}>
              {m.entry_to_obligation({ name: props.entry.title })}
            </a>
          </p>
        )}
      </Show>
      <Show when={!props.readOnly}>
        <Show
          when={editing() && (!done() || props.entry.obligationId)}
          fallback={
            <div class="record-actions">
              <Show when={!props.entry.obligationId}>
                <button
                  type="button"
                  aria-disabled={busyState(props.action)}
                  onClick={() => void toggle()}
                >
                  {done()
                    ? m.entry_reopen({ name: props.entry.title })
                    : m.entry_complete({ name: props.entry.title })}
                </button>
              </Show>
              <Show when={!done() || props.entry.obligationId}>
                <button
                  type="button"
                  id={`edit-${props.entry.id}`}
                  onClick={() => setEditing(true)}
                >
                  {m.entry_edit_name({ name: props.entry.title })}
                </button>
                <Show when={!props.entry.obligationId}>
                  <button
                    type="button"
                    aria-disabled={busyState(props.action)}
                    onClick={() => void remove()}
                  >
                    {m.entry_remove({ name: props.entry.title })}
                  </button>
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
        <ul class="entry-list">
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
        <h3>{m.entry_new()}</h3>
        <EntryForm work={props.work} people={props.data.people} assignee={props.data.assignee} />
      </Show>
    </Section>
  );
};
