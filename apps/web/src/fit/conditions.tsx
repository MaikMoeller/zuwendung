import { actionsClass, Button, formClass, hintClass, typedTextClass } from "@zuwendung/ui";
import { createMemo, For, Show, untrack } from "solid-js";
import { conditionKinds } from "../../../../packages/foerderung/src/fit.ts";
import { FormState } from "../antrag/form-state.tsx";
import { busyState, Messages } from "../antrag/parts.tsx";
import { createWorkAction, type Work, type WorkAction } from "../deadlines/work.ts";
import { focus } from "../forms.tsx";
import { ask } from "../frame/ask.tsx";
import { giveUp } from "../frame/give-up.ts";
import { m } from "../paraglide/messages.js";
import { conditionRank } from "./counts.ts";
import { type Close, Editable, noticeOf } from "./editing.tsx";
import { Area, Input, Select } from "./fields.tsx";
import { Rating } from "./rating.tsx";
import { createTracked } from "./tracked.ts";
import type { Condition } from "./types.ts";
import { kindLabels } from "./words.ts";

/** `path` is the list of conditions of the programme. */
type Props = { work: Work; path: string; condition?: Condition; close: Close };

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
    if (saved && !form.dirty()) props.close(noticeOf(action));
  };
  const label = () => (props.condition ? m.condition_edit() : m.condition_new());
  return (
    <form class={formClass} onSubmit={submit} aria-label={label()}>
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
      <div class={actionsClass}>
        <Button type="submit" aria-disabled={busyState(action)}>
          {props.condition ? m.condition_save() : m.condition_add()}
        </Button>
        <Button
          onClick={async () => {
            if (!(await giveUp(form))) return;
            props.close();
          }}
        >
          {m.cancel()}
        </Button>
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
  const heading = () => `bedingung-${props.condition.id}`;
  const one = () => `${props.path}/${encodeURIComponent(props.condition.id)}`;
  const confirm = async () => {
    const target = heading();
    const body = { version: props.condition.version };
    if (await props.action.send(`${one()}/bestaetigen`, "POST", body)) focus(target);
  };
  const remove = async () => {
    if (!(await ask(m.condition_remove_confirm({ name: props.condition.text }), m.remove_action())))
      return;
    const body = { version: props.condition.version };
    if (await props.action.send(one(), "DELETE", body)) focus("passung");
  };
  const needsIdea = () => props.condition.kind === "projekt" && props.ideaId === null;
  return (
    <li class="grid grid-cols-1 gap-3 border-border border-t py-3 wrap-anywhere">
      <h3 id={heading()} tabindex={-1} class={typedTextClass}>
        {props.condition.text}
      </h3>
      <p class={`${hintClass} ${typedTextClass}`}>
        {kindLabels[props.condition.kind]()} · {m.condition_source()}: {props.condition.source}
      </p>
      <Show when={props.condition.state === "vorschlag"}>
        <p>
          <strong>{m.proposal()}</strong>
          <Show when={props.condition.accessName}>
            {(access) => <> · {m.via_access({ access: access() })}</>}
          </Show>
        </p>
        <Button aria-disabled={busyState(props.action)} onClick={() => void confirm()}>
          {m.condition_confirm()}
        </Button>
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
      <Editable
        headingId={heading()}
        action={props.action}
        forms={[
          {
            label: m.condition_change(),
            children: (close) => (
              <ConditionForm
                work={props.work}
                path={props.path}
                condition={props.condition}
                close={close}
              />
            ),
          },
        ]}
        after={
          <Button
            variant="ghost"
            aria-disabled={busyState(props.action)}
            onClick={() => void remove()}
          >
            {m.condition_remove()}
          </Button>
        }
      />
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
  // Sorted once for each idea, so an entry never moves away from under the person rating it.
  const order = createMemo<{ ideaId: string | null; ranks: Map<string, number> }>((before) => {
    const { ideaId, conditions } = props;
    if (before && before.ideaId === ideaId) return before;
    return {
      ideaId,
      ranks: new Map(conditions.map((one) => [one.id, conditionRank(one, ideaId)])),
    };
  });
  const rank = (one: Condition) => order().ranks.get(one.id) ?? order().ranks.size + 3;
  const sorted = () => props.conditions.toSorted((one, two) => rank(one) - rank(two));
  return (
    <>
      <Show when={props.conditions.length} fallback={<p>{m.condition_empty()}</p>}>
        <ul class="grid grid-cols-1">
          <For each={sorted()} keyed={(entry) => entry.id}>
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
