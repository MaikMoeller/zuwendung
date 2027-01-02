import { actionsClass, Button, formClass, List, SaveButton, typedTextClass } from "@zuwendung/ui";
import { Pencil } from "lucide";
import { createSignal, For, Show } from "solid-js";
import { euroToCents } from "../../../../packages/foerderung/src/fields.ts";
import { type IdeaField, ideaFields } from "../../../../packages/foerderung/src/fit.ts";
import { FormState } from "../antrag/form-state.tsx";
import { busyState, Messages, Section } from "../antrag/parts.tsx";
import { createWorkAction, type Work } from "../deadlines/work.ts";
import { Area, Input } from "../fit/fields.tsx";
import { createTracked } from "../fit/tracked.ts";
import type { Idea } from "../fit/types.ts";
import { focus } from "../forms.tsx";
import { ask } from "../frame/ask.tsx";
import { giveUp } from "../frame/give-up.ts";
import { OpenForm } from "../frame/opened.tsx";
import { germanEuros } from "../funding.ts";
import { m } from "../paraglide/messages.js";

const labels: Record<IdeaField, () => string> = {
  title: m.idea_title,
  problem: m.idea_problem,
  goal: m.idea_goal,
  audience: m.idea_audience,
  measures: m.idea_measures,
  location: m.idea_location,
  period: m.idea_period,
  purposes: m.idea_purposes,
  totalCostCents: m.idea_total_cost,
  fundingNeedCents: m.idea_funding_need,
};
const limits = {
  problem: 5000,
  goal: 5000,
  audience: 2000,
  measures: 5000,
  location: 500,
  period: 500,
  purposes: 2000,
} as const;
const money = ["totalCostCents", "fundingNeedCents"] as const;
const isMoney = (field: IdeaField): field is (typeof money)[number] =>
  field === "totalCostCents" || field === "fundingNeedCents";

const stored = (idea: Idea, field: IdeaField) =>
  isMoney(field) ? germanEuros(idea[field]) : idea[field];

type Sent = Record<IdeaField, string>;
const cents = (value: string) => (value.trim() ? euroToCents(value.trim()) : null);
/** The fields that hold something, but not a German amount */
const wrongAmounts = (sent: Sent) =>
  money.filter((field) => sent[field].trim() && cents(sent[field]) === null);
const fieldId = (field: IdeaField) => `idea-field-${field}`;

const createIdeaForm = (work: Work, idea: () => Idea) =>
  createTracked(
    work,
    m.idea_fields(),
    Object.fromEntries(
      ideaFields.map((field) => [
        field,
        { label: labels[field](), stored: () => stored(idea(), field) },
      ]),
    ) as Record<IdeaField, { label: string; stored: () => string }>,
  );

type Form = ReturnType<typeof createIdeaForm>;

const Release = (props: {
  field: IdeaField;
  idea: Idea;
  busy: "true" | "false";
  toggle: (field: IdeaField, released: boolean) => void;
}) => {
  const released = () => Boolean(props.idea.released[props.field]);
  const filled = () => stored(props.idea, props.field) !== "";
  const name = () => labels[props.field]();
  return (
    <div class={actionsClass}>
      <span>{released() ? m.release_state_on() : m.release_state_off()}</span>
      <Show when={released() || filled()}>
        <Button aria-disabled={props.busy} onClick={() => props.toggle(props.field, !released())}>
          {released() ? m.release_off({ name: name() }) : m.release_on({ name: name() })}
        </Button>
      </Show>
    </div>
  );
};

const FieldInput = (props: { field: IdeaField; form: Form; wrong: Partial<Sent> }) => {
  const value = () => props.form.fields[props.field];
  const label = () => labels[props.field]();
  if (props.field === "title")
    return <Input label={label()} field={value()} required maxlength={200} />;
  if (isMoney(props.field))
    return (
      <Input
        label={label()}
        id={fieldId(props.field)}
        error={props.wrong[props.field] === value().value() ? m.idea_amount_error() : undefined}
        field={value()}
        inputmode="decimal"
        maxlength={24}
        hint={m.idea_amount_hint()}
      />
    );
  return <Area label={label()} field={value()} maxlength={limits[props.field]} rows={2} />;
};

export const IdeaForm = (props: { work: Work; idea: Idea }) => {
  const action = createWorkAction(props.work);
  const [lapsed, setLapsed] = createSignal("");
  /** Amounts that were rejected. The error goes as soon as the field says something else. */
  const [wrong, setWrong] = createSignal<Partial<Sent>>({});
  const form = createIdeaForm(props.work, () => props.idea);
  const clear = () => {
    setWrong({});
    action.setError("");
    action.setNotice("");
  };
  const path = () => `/ideen/${encodeURIComponent(props.idea.id)}`;
  const save = async (event: SubmitEvent, close: () => void) => {
    event.preventDefault();
    const sent = form.values();
    const rejected = wrongAmounts(sent);
    setLapsed("");
    setWrong(Object.fromEntries(rejected.map((field) => [field, sent[field]])));
    if (rejected[0]) {
      action.setError("");
      action.setNotice("");
      return focus(fieldId(rejected[0]));
    }
    const amounts = {
      totalCostCents: cents(sent.totalCostCents),
      fundingNeedCents: cents(sent.fundingNeedCents),
    };
    const released = ideaFields.filter((field) => props.idea.released[field]);
    const saved = await action.send(
      path(),
      "PUT",
      { ...sent, ...amounts, version: props.idea.version },
      { conflict: form.conflict, settle: () => form.settle(sent) },
    );
    if (!saved) return;
    const lost = released.filter((field) => !props.idea.released[field]);
    if (!form.dirty()) close();
    if (lost.length)
      setLapsed(
        m.release_lapsed_fields({ names: lost.map((field) => labels[field]()).join(", ") }),
      );
  };
  const toggle = async (field: IdeaField, released: boolean) => {
    setLapsed("");
    if (form.fields[field].dirty()) {
      action.setNotice("");
      return void action.setError(m.save_text_first());
    }
    const name = labels[field]();
    if (!released && !(await ask(m.release_off_confirm({ name }), m.release_off_action()))) return;
    await action.send(`${path()}/freigabe`, "PUT", {
      field,
      released,
      version: props.idea.version,
    });
  };
  return (
    <Section id="idee-angaben" title={m.idea_fields()}>
      <p>{m.release_meaning()}</p>
      <OpenForm id="edit-idea" label={m.idea_edit()} icon={Pencil} variant="primary" onOpen={clear}>
        {(close) => (
          <form
            class={formClass}
            onSubmit={(event) => void save(event, close)}
            aria-label={m.idea_fields()}
          >
            <For each={ideaFields}>
              {(field) => <FieldInput field={field} form={form} wrong={wrong()} />}
            </For>
            <FormState focusId="idee-angaben" entries={form.states()} />
            <div class={actionsClass}>
              <SaveButton label={m.idea_save()} busyLabel={m.saving()} busy={action.busy()} />
              <Button
                aria-disabled={action.busy() ? "true" : "false"}
                onClick={async () => {
                  if (action.busy()) return;
                  if (!(await giveUp(form))) return;
                  clear();
                  close();
                }}
              >
                {m.cancel()}
              </Button>
            </div>
          </form>
        )}
      </OpenForm>
      <p role="status">{lapsed()}</p>
      <Messages action={action} />
      <List>
        <For each={ideaFields}>
          {(field) => (
            <li class="grid min-w-0 gap-2 px-4 py-3 wrap-anywhere">
              <h3 class="font-semibold">{labels[field]()}</h3>
              <p class={typedTextClass}>{stored(props.idea, field) || m.unknown()}</p>
              <Release
                field={field}
                idea={props.idea}
                busy={busyState(action)}
                toggle={(name, released) => void toggle(name, released)}
              />
            </li>
          )}
        </For>
      </List>
    </Section>
  );
};
