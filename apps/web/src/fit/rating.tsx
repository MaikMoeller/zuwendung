import {
  actionsClass,
  Button,
  errorClass,
  formClass,
  hintClass,
  typedTextClass,
} from "@zuwendung/ui";
import { createSignal, Show, untrack } from "solid-js";
import { ratings } from "../../../../packages/foerderung/src/fit.ts";
import { FormState } from "../antrag/form-state.tsx";
import { busyState, Messages } from "../antrag/parts.tsx";
import { createWorkAction, type Work, type WorkAction } from "../deadlines/work.ts";
import { focus } from "../forms.tsx";
import { giveUp } from "../frame/give-up.ts";
import { timestampLabel } from "../funding.ts";
import { m } from "../paraglide/messages.js";
import { Area, Select } from "./fields.tsx";
import { createTracked } from "./tracked.ts";
import type { Assessment, Condition } from "./types.ts";
import { ratingLabels } from "./words.ts";

type Props = {
  work: Work;
  /** Path of the condition below /api */
  path: string;
  condition: Condition;
  /** Null for a condition on the club. */
  ideaId: string | null;
  /** Version of the profile or idea as shown, so a rating never counts for unseen contents. */
  subjectVersion: number;
  action: WorkAction;
};

const Entry = (props: { entry: Assessment }) => (
  <>
    <p>
      <strong>{ratingLabels[props.entry.rating]()}</strong>
    </p>
    <p class={typedTextClass}>{props.entry.reason}</p>
    <p class={hintClass}>
      {m.by_at({ name: props.entry.authorName, date: timestampLabel(props.entry.assessedAt) })}
      <Show when={props.entry.accessName}>
        {(access) => <> · {m.via_access({ access: access() })}</>}
      </Show>
    </p>
    <Show when={props.entry.changedSince}>
      <p>
        <strong>{m.changed_since()}</strong>
      </p>
    </Show>
  </>
);

type Start = { rating: string; reason: string };

const RatingForm = (props: Props & { start: Start | undefined; close: () => void }) => {
  const action = createWorkAction(props.work);
  const current = () => own(props).find((entry) => entry.state === "bestaetigt");
  const name = untrack(() => `${m.rating_title()} ${props.condition.text}`);
  const form = createTracked(props.work, name, {
    rating: {
      label: m.rating_title(),
      stored: () => current()?.rating ?? "unklar",
      show: (value) => ratingLabels[value as Assessment["rating"]](),
    },
    reason: { label: m.justification(), stored: () => current()?.reason ?? "" },
  });
  // Writing while the component is built is not allowed, so the proposal goes in right after.
  const start = untrack(() => props.start);
  if (start)
    queueMicrotask(() => {
      form.fields.rating.set(start.rating);
      form.fields.reason.set(start.reason);
    });
  // What the person had in front of them. A reload must not pass newer contents off as read.
  const shown = () => ({
    conditionVersion: props.condition.contentVersion,
    subjectVersion: props.subjectVersion,
  });
  const [seen, setSeen] = createSignal(untrack(shown));
  const changed = () =>
    seen().conditionVersion !== shown().conditionVersion ||
    seen().subjectVersion !== shown().subjectVersion;
  const accept = () => {
    setSeen(shown());
    action.setError("");
    focus(`rating-${props.condition.id}`);
  };
  const close = () => {
    const target = `bedingung-${props.condition.id}`;
    props.close();
    focus(target);
  };
  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    if (changed()) return void action.setError(m.rating_contents_error());
    const sent = form.values();
    const saved = await action.send(
      `${props.path}/bewertung`,
      "PUT",
      {
        ...sent,
        ideaId: props.ideaId,
        version: current()?.version ?? null,
        ...seen(),
      },
      { conflict: form.conflict, settle: () => form.settle(sent) },
    );
    if (saved && !form.dirty()) close();
  };
  return (
    <form
      class={formClass}
      onSubmit={submit}
      aria-label={m.rating_for({ text: props.condition.text })}
    >
      <Select
        id={`rating-${props.condition.id}`}
        label={m.rating_title()}
        field={form.fields.rating}
        options={ratings.map((value) => [value, ratingLabels[value]()] as const)}
      />
      <Area
        label={m.justification()}
        field={form.fields.reason}
        required
        maxlength={1000}
        rows={2}
      />
      <FormState focusId={`bedingung-${props.condition.id}`} entries={form.states()} />
      <Show when={changed()}>
        <div class="grid grid-cols-1 gap-3 border-border border-t py-3 wrap-anywhere">
          <p class={errorClass}>{m.rating_contents_changed()}</p>
          <Button onClick={accept}>{m.rating_contents_checked()}</Button>
        </div>
      </Show>
      <div class={actionsClass}>
        <Button type="submit" aria-disabled={busyState(action)}>
          {m.rating_save()}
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
      <Messages action={action} />
    </form>
  );
};

const own = (props: Props) =>
  props.condition.assessments.filter((entry) => entry.ideaId === props.ideaId);

/** The confirmed rating, and a proposal always beside it, never in its place. */
export const Rating = (props: Props) => {
  const [editing, setEditing] = createSignal<{ start?: Start }>();
  const current = () => own(props).find((entry) => entry.state === "bestaetigt");
  const proposal = () => own(props).find((entry) => entry.state === "vorschlag");
  const excluded = () =>
    props.condition.state === "bestaetigt" && current()?.rating === "nicht_erfuellt";
  const open = (start?: Start) => {
    setEditing(start ? { start } : {});
    focus(`rating-${props.condition.id}`);
  };
  const confirm = async ({ id, version }: Assessment) => {
    const target = `bedingung-${props.condition.id}`;
    const body = { ideaId: props.ideaId, id, version };
    if (await props.action.send(`${props.path}/bewertung/bestaetigen`, "POST", body)) focus(target);
  };
  return (
    <>
      <Show
        when={current()}
        fallback={
          <p>
            <strong>{m.unknown()}</strong> · {m.rating_none()}
          </p>
        }
      >
        {(entry) => <Entry entry={entry()} />}
      </Show>
      <Show when={excluded()}>
        <p class={errorClass}>{m.exclusion()}</p>
      </Show>
      <Show when={proposal()}>
        {(entry) => (
          <div class="grid grid-cols-1 gap-3 border-border border-t py-3 wrap-anywhere">
            <h4 class="font-semibold wrap-anywhere">{m.rating_proposal()}</h4>
            <Entry entry={entry()} />
            <div class={actionsClass}>
              <Button aria-disabled={busyState(props.action)} onClick={() => void confirm(entry())}>
                {m.rating_confirm()}
              </Button>
              <Button onClick={() => open(entry())}>{m.rating_change_proposal()}</Button>
            </div>
          </div>
        )}
      </Show>
      <Show
        when={editing()}
        fallback={
          <div class={actionsClass}>
            <Button onClick={() => open()}>{current() ? m.rating_change() : m.rating_new()}</Button>
          </div>
        }
      >
        {(state) => (
          <RatingForm
            work={props.work}
            path={props.path}
            condition={props.condition}
            ideaId={props.ideaId}
            subjectVersion={props.subjectVersion}
            action={props.action}
            start={state().start}
            close={() => setEditing(undefined)}
          />
        )}
      </Show>
    </>
  );
};
