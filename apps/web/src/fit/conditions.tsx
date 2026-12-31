import { createSignal, For, Show, untrack } from "solid-js";
import { conditionKinds } from "../../../../packages/foerderung/src/fit.ts";
import { FormState } from "../antrag/form-state.tsx";
import { busyState, Messages } from "../antrag/parts.tsx";
import { createWorkAction, type Work, type WorkAction } from "../deadlines/work.ts";
import { focus } from "../forms.tsx";
import { m } from "../paraglide/messages.js";
import { Area, Input, Select } from "./fields.tsx";
import { Rating } from "./rating.tsx";
import { createTracked } from "./tracked.ts";
import type { Condition } from "./types.ts";
import { kindLabels } from "./words.ts";

/** `path` is the list of conditions of the programme. */
type Props = { work: Work; path: string; condition?: Condition; close?: () => void };

export const ConditionForm = (props: Props) => {
  const action = createWorkAction(props.work);
  const current = () => props.condition;
  const form = createTracked(props.work, untrack(() => current()?.text) ?? m.condition_new(), {
    kind: {
      label: m.condition_kind(),
      stored: () => current()?.kind ?? "verein",
      show: (value) => kindLabels[value as Condition["kind"]](),
    },
    text: { label: m.condition_text(), stored: () => current()?.text ?? "" },
    source: { label: m.condition_source(), stored: () => current()?.source ?? "" },
  });
  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    const sent = form.values();
    const { kind, ...fields } = sent;
    const entry = current();
    const options = { conflict: form.conflict, settle: () => form.settle(sent) };
    const saved = entry
      ? await action.send(
          `${props.path}/${encodeURIComponent(entry.id)}`,
          "PUT",
          { ...fields, version: entry.version },
          options,
        )
      : await action.send(props.path, "POST", { kind, ...fields }, { ...options, creating: true });
    if (saved && props.close && !form.dirty()) props.close();
  };
  const label = () => (props.condition ? m.condition_edit() : m.condition_new());
  return (
    <form onSubmit={submit} aria-label={label()}>
      <Show when={!props.condition}>
        <Select
          label={m.condition_kind()}
          field={form.fields.kind}
          options={conditionKinds.map((kind) => [kind, kindLabels[kind]()] as const)}
        />
      </Show>
      <Area
        label={m.condition_text()}
        field={form.fields.text}
        required
        maxlength={1000}
        rows={2}
      />
      <Input label={m.condition_source()} field={form.fields.source} required maxlength={500} />
      <FormState focusId="passung" entries={form.states()} />
      <div class="record-actions">
        <button type="submit" aria-disabled={busyState(action)}>
          {props.condition ? m.condition_save() : m.condition_add()}
        </button>
        <Show when={props.close}>
          <button
            type="button"
            onClick={() => {
              form.discard();
              props.close?.();
            }}
          >
            {m.cancel()}
          </button>
        </Show>
      </div>
      <Messages action={action} />
    </form>
  );
};

type Subjects = { club: number; idea: number };

type ItemProps = {
  work: Work;
  path: string;
  condition: Condition;
  /** The idea shown for project conditions, null without a linked idea. */
  ideaId: string | null;
  /** Versions of the profile and of the shown idea. */
  subjects: Subjects;
  action: WorkAction;
};

const ConditionItem = (props: ItemProps) => {
  const [editing, setEditing] = createSignal(false);
  const heading = () => `bedingung-${props.condition.id}`;
  const one = () => `${props.path}/${encodeURIComponent(props.condition.id)}`;
  const confirm = async () => {
    const target = heading();
    const body = { version: props.condition.version };
    if (await props.action.send(`${one()}/bestaetigen`, "POST", body)) focus(target);
  };
  const remove = async () => {
    if (!window.confirm(m.condition_remove_confirm({ name: props.condition.text }))) return;
    const body = { version: props.condition.version };
    if (await props.action.send(one(), "DELETE", body)) focus("passung");
  };
  const needsIdea = () => props.condition.kind === "projekt" && props.ideaId === null;
  return (
    <li class="entry">
      <h3 id={heading()} tabindex={-1} class="record-text">
        {props.condition.text}
      </h3>
      <p class="hint record-text">
        {kindLabels[props.condition.kind]()} · {m.condition_source()}: {props.condition.source}
      </p>
      <Show when={props.condition.state === "vorschlag"}>
        <p>
          <strong>{m.proposal()}</strong>
          <Show when={props.condition.accessName}>
            {(access) => <> · {m.via_access({ access: access() })}</>}
          </Show>
        </p>
        <button
          type="button"
          aria-disabled={busyState(props.action)}
          onClick={() => void confirm()}
        >
          {m.condition_confirm()}
        </button>
      </Show>
      <Show
        when={!needsIdea()}
        fallback={
          <p>
            <strong>{m.unknown()}</strong> · {m.rating_needs_idea()}
          </p>
        }
      >
        <For each={[`${props.condition.id} ${props.ideaId ?? ""}`]}>
          {() => (
            <Rating
              work={props.work}
              path={one()}
              condition={props.condition}
              ideaId={props.condition.kind === "verein" ? null : props.ideaId}
              subjectVersion={
                props.condition.kind === "verein" ? props.subjects.club : props.subjects.idea
              }
              action={props.action}
            />
          )}
        </For>
      </Show>
      <Show
        when={editing()}
        fallback={
          <div class="record-actions">
            <button type="button" onClick={() => setEditing(true)}>
              {m.condition_change()}
            </button>
            <button
              type="button"
              aria-disabled={busyState(props.action)}
              onClick={() => void remove()}
            >
              {m.condition_remove()}
            </button>
          </div>
        }
      >
        <ConditionForm
          work={props.work}
          path={props.path}
          condition={props.condition}
          close={() => {
            setEditing(false);
            focus(heading());
          }}
        />
      </Show>
    </li>
  );
};

export const ConditionList = (props: {
  work: Work;
  path: string;
  conditions: Condition[];
  ideaId: string | null;
  subjects: Subjects;
}) => {
  // Lives here, because entries vanish with their own buttons.
  const action = createWorkAction(props.work);
  return (
    <>
      <Show when={props.conditions.length} fallback={<p>{m.condition_empty()}</p>}>
        <ul class="entry-list">
          <For each={props.conditions} keyed={(entry) => entry.id}>
            {(entry) => (
              <ConditionItem
                work={props.work}
                path={props.path}
                condition={entry()}
                ideaId={props.ideaId}
                subjects={props.subjects}
                action={action}
              />
            )}
          </For>
        </ul>
      </Show>
      <Messages action={action} />
    </>
  );
};
