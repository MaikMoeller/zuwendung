import {
  actionsClass,
  Button,
  controlClass,
  fieldGridClass,
  formClass,
  hintClass,
  labelClass,
  typedTextClass,
} from "@zuwendung/ui";
import { createSignal, For, Show } from "solid-js";
import { euroToCents } from "../../../../packages/foerderung/src/fields.ts";
import { createField } from "../antrag/field.ts";
import { FormState } from "../antrag/form-state.tsx";
import { busyState, Messages, Section } from "../antrag/parts.tsx";
import { api } from "../api.ts";
import { createWorkAction, type Work } from "../deadlines/work.ts";
import { focus } from "../forms.tsx";
import { ask } from "../frame/ask.tsx";
import { giveUp } from "../frame/give-up.ts";
import { dateLabel, eurosLabel, germanEuros } from "../funding.ts";
import { moneyLabel } from "../money.ts";
import { m } from "../paraglide/messages.js";
import type { Plan, PlanItem } from "./types.ts";

type Row = { key: string; id?: string; label: string; amount: string };

const rowText = ({ label, amount }: Row) => {
  const cents = euroToCents(amount);
  return `${label.trim()}, ${cents === null ? amount : eurosLabel(cents)}`;
};
const rowsText = (rows: Row[]) => rows.map(rowText).join("\n");
const sameRows = (first: Row[], second: Row[]) => rowsText(first) === rowsText(second);

const parse = (rows: Row[]) => {
  const items = rows.map(({ id, label, amount }) => ({
    ...(id && { id }),
    label: label.trim(),
    plannedCents: euroToCents(amount),
  }));
  return items.every((item) => item.plannedCents !== null && item.label) ? items : null;
};

const Positions = (props: { items: PlanItem[] }) => (
  <Show when={props.items.length} fallback={<p>{m.plan_empty()}</p>}>
    <ul class="divide-y divide-border rounded-lg border border-border *:flex *:flex-wrap *:items-center *:justify-between *:gap-3 *:px-4 *:py-3 *:wrap-anywhere">
      <For each={props.items} keyed={(item) => item.id}>
        {(item) => (
          <li class={typedTextClass}>
            <strong>{item().label}</strong>
            <span>
              {m.plan_actual({
                planned: eurosLabel(item().plannedCents),
                actual: eurosLabel(item().projectCents),
                funded: eurosLabel(item().fundedCents),
              })}
            </span>
          </li>
        )}
      </For>
    </ul>
  </Show>
);

const PlanRow = (props: {
  row: Row;
  number: number;
  edit: (changes: Partial<Row>) => void;
  remove: () => void;
}) => (
  <fieldset class={fieldGridClass}>
    <legend>{m.cost_position({ number: props.number })}</legend>
    <label class={labelClass}>
      {m.cost_label()}
      <input
        class={controlClass}
        id={`plan-${props.row.key}`}
        required
        maxlength={500}
        value={props.row.label}
        onInput={(event) => props.edit({ label: event.currentTarget.value })}
      />
    </label>
    <label class={labelClass}>
      {m.cost_amount()}
      <input
        class={controlClass}
        required
        inputmode="decimal"
        value={props.row.amount}
        onInput={(event) => props.edit({ amount: event.currentTarget.value })}
      />
    </label>
    <Button onClick={props.remove}>{m.cost_remove({ number: props.number })}</Button>
  </fieldset>
);

const createPlanForm = (work: Work, plan: () => Plan) => {
  const action = createWorkAction(work);
  const stored = (): Row[] =>
    plan().items.map((item) => ({
      key: item.id,
      id: item.id,
      label: item.label,
      amount: germanEuros(item.plannedCents),
    }));
  const rows = work.inputs.track(m.plan_title(), createField(stored, sameRows, rowsText));
  const [editing, setEditing] = createSignal(false);
  const open = () => {
    action.setNotice("");
    setEditing(true);
    const [first] = rows.value();
    focus(first ? `plan-${first.key}` : "plan-add");
  };
  const close = () => {
    setEditing(false);
    focus("plan-edit");
  };
  const state = { added: 0 };
  const add = () => {
    const key = `new-${++state.added}`;
    rows.set([...rows.value(), { key, label: "", amount: "" }]);
    focus(`plan-${key}`);
  };
  const edit = (key: string, changes: Partial<Row>) =>
    rows.set(rows.value().map((row) => (row.key === key ? { ...row, ...changes } : row)));
  const remove = (key: string) => {
    rows.set(rows.value().filter((row) => row.key !== key));
    focus("plan-add");
  };
  const save = async (event: SubmitEvent) => {
    event.preventDefault();
    const sent = rows.value();
    const items = parse(sent);
    if (!items) {
      action.setNotice("");
      return void action.setError(m.cost_error());
    }
    const saved = await action.send(
      "/kostenplan",
      "PUT",
      { version: plan().version, items },
      { conflict: rows.conflict, settle: () => rows.settle(sent) },
    );
    if (saved && !rows.dirty()) close();
  };
  const copy = async () => {
    if (rows.dirty()) {
      action.setNotice("");
      return void action.setError(m.unsaved_block());
    }
    if (plan().items.length && !(await ask(m.plan_copy_confirm(), m.replace_action()))) return;
    const draft = await api<{ version: number }>(`${work.base}/antrag`);
    if (!draft.ok) return void action.setError(m.error_generic());
    await action.send("/kostenplan/aus-antrag", "POST", {
      version: plan().version,
      applicationVersion: draft.data.version,
    });
  };
  return { action, rows, stored, editing, open, close, add, edit, remove, save, copy };
};

const PlanForm = (props: { form: ReturnType<typeof createPlanForm> }) => (
  <>
    <p class={hintClass}>{m.cost_hint()}</p>
    <form class={formClass} onSubmit={props.form.save} aria-label={m.plan_edit()}>
      <For each={props.form.rows.value()} keyed={(row) => row.key}>
        {(row, index) => (
          <PlanRow
            row={row()}
            number={index() + 1}
            edit={(changes) => props.form.edit(row().key, changes)}
            remove={() => props.form.remove(row().key)}
          />
        )}
      </For>
      <FormState
        focusId="kostenplan"
        entries={[
          {
            label: m.plan_title(),
            field: props.form.rows,
            stored: () => rowsText(props.form.stored()),
          },
        ]}
      />
      <div class={actionsClass}>
        <Button id="plan-add" onClick={props.form.add}>
          {m.cost_add()}
        </Button>
        <Button type="submit" aria-disabled={busyState(props.form.action)}>
          {m.cost_save()}
        </Button>
        <Button
          onClick={async () => {
            if (!(await giveUp(props.form.rows))) return;
            props.form.close();
          }}
        >
          {m.cancel()}
        </Button>
      </div>
    </form>
  </>
);

export const PlanSection = (props: { work: Work; plan: Plan }) => {
  const form = createPlanForm(props.work, () => props.plan);
  return (
    <Section id="kostenplan" title={m.plan_title()}>
      <Positions items={props.plan.items} />
      <Show
        when={form.editing()}
        fallback={
          <div class={actionsClass}>
            <Button id="plan-edit" onClick={form.open}>
              {m.plan_edit()}
            </Button>
            <Button
              variant="ghost"
              aria-disabled={busyState(form.action)}
              onClick={() => void form.copy()}
            >
              {m.plan_copy()}
            </Button>
          </div>
        }
      >
        <PlanForm form={form} />
      </Show>
      <Messages action={form.action} />
      <h3 class="font-semibold wrap-anywhere">{m.funding_received()}</h3>
      <Show when={props.plan.funding.length} fallback={<p>{m.funding_none()}</p>}>
        <ul class="divide-y divide-border rounded-lg border border-border *:flex *:flex-wrap *:items-center *:justify-between *:gap-3 *:px-4 *:py-3 *:wrap-anywhere">
          <For each={props.plan.funding} keyed={(payment) => payment.id}>
            {(payment) => (
              <li class={typedTextClass}>
                <span>{dateLabel(payment().date)}</span>
                <span>{moneyLabel(payment().amountCents)}</span>
              </li>
            )}
          </For>
        </ul>
      </Show>
    </Section>
  );
};
