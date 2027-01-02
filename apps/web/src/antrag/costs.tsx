import {
  Button,
  controlClass,
  fieldGridClass,
  formClass,
  hintClass,
  labelClass,
  SaveButton,
  TextField,
} from "@zuwendung/ui";
import { createSignal, For, Show } from "solid-js";
import { costKinds, costTotals } from "../../../../packages/foerderung/src/application.ts";
import { euroToCents } from "../../../../packages/foerderung/src/fields.ts";
import { focus } from "../forms.tsx";
import { giveUp } from "../frame/give-up.tsx";
import { OpenForm } from "../frame/opened.tsx";
import { eurosLabel, germanEuros } from "../funding.ts";
import { m } from "../paraglide/messages.js";
import { type App, type Change, createChange } from "./action.ts";
import { createField } from "./field.ts";
import { FormActions, FormState } from "./form-state.tsx";
import { busyState, Messages, Section } from "./parts.tsx";
import type { Draft, Totals } from "./types.ts";

type Kind = (typeof costKinds)[number];
type Row = { key: string; kind: Kind; label: string; amount: string };

export const costLabel: Record<Kind, () => string> = {
  ausgabe: m.cost_expense,
  foerderung: m.cost_grant,
  eigenmittel: m.cost_own,
  drittmittel: m.cost_third,
};

export const TotalsText = (props: { totals: Totals }) => (
  <p>
    {m.cost_totals({
      expenses: eurosLabel(props.totals.expenses),
      income: eurosLabel(props.totals.income),
    })}{" "}
    <strong>{props.totals.balanced ? m.cost_balanced() : m.cost_unbalanced()}</strong>
  </p>
);

const amountId = (key: string) => `cost-amount-${key}`;

const CostFields = (props: {
  id: string;
  row: Row;
  /** The amount that was rejected. The error goes as soon as the field says something else. */
  wrong: string | undefined;
  edit: (changes: Partial<Row>) => void;
}) => (
  <>
    <label class={labelClass}>
      {m.cost_kind()}
      <select
        class={controlClass}
        id={`cost-${props.id}`}
        value={props.row.kind}
        onChange={(event) => props.edit({ kind: event.currentTarget.value as Kind })}
      >
        <For each={costKinds}>{(kind) => <option value={kind}>{costLabel[kind]()}</option>}</For>
      </select>
    </label>
    <label class={labelClass}>
      {m.cost_label()}
      <input
        class={controlClass}
        type="text"
        required
        maxlength={200}
        value={props.row.label}
        onInput={(event) => props.edit({ label: event.currentTarget.value })}
      />
    </label>
    <TextField
      label={m.cost_amount()}
      id={amountId(props.id)}
      error={props.wrong === props.row.amount ? m.cost_amount_error() : undefined}
      type="text"
      required
      inputmode="decimal"
      value={props.row.amount}
      onInput={(event) => props.edit({ amount: event.currentTarget.value })}
    />
  </>
);

const CostRow = (props: {
  row: Row;
  number: number;
  wrong: string | undefined;
  edit: (changes: Partial<Row>) => void;
  remove: () => void;
}) => (
  <fieldset class={fieldGridClass}>
    <legend class="font-semibold text-sm">{m.cost_position({ number: props.number })}</legend>
    <CostFields id={props.row.key} row={props.row} wrong={props.wrong} edit={props.edit} />
    <Button onClick={props.remove}>{m.cost_remove({ number: props.number })}</Button>
  </fieldset>
);

const parse = (rows: Row[]) => {
  const items = rows.map(({ kind, label, amount }) => ({
    kind,
    label: label.trim(),
    cents: euroToCents(amount),
  }));
  return items.every((item) => item.cents !== null && item.label)
    ? items.map((item) => ({ ...item, cents: item.cents ?? 0 }))
    : null;
};

const rowText = ({ kind, label, amount }: Row) => {
  const cents = euroToCents(amount);
  return `${costLabel[kind]()}: ${label.trim()}, ${cents === null ? amount : eurosLabel(cents)}`;
};
const rowsText = (rows: Row[]) => rows.map(rowText).join("\n");
const sameRows = (first: Row[], second: Row[]) =>
  JSON.stringify(first.map(rowText)) === JSON.stringify(second.map(rowText));

const emptyRow: Row = { key: "new", kind: "ausgabe", label: "", amount: "" };

/** Adds one position and saves the plan with it. */
const NewCost = (props: {
  app: App;
  action: Change;
  wrong: string | undefined;
  save: (added: Row, settle: () => void) => Promise<boolean>;
  close: () => void;
}) => {
  const row = props.app.inputs.track(
    m.cost_new(),
    createField(
      () => emptyRow,
      (first, second) => sameRows([first], [second]),
      rowText,
    ),
  );
  const add = async (event: SubmitEvent) => {
    event.preventDefault();
    const sent = row.value();
    const added = await props.save(sent, () => row.settle(sent));
    // What was typed while saving stays in the form.
    if (added && !row.dirty()) props.close();
  };
  const cancel = async () => {
    if (!(await giveUp(row))) return;
    props.close();
  };
  return (
    <form class={formClass} onSubmit={add}>
      <fieldset class={fieldGridClass}>
        <legend class="font-semibold text-sm">{m.cost_new()}</legend>
        <CostFields
          id="new"
          row={row.value()}
          wrong={props.wrong}
          edit={(changes) => row.set({ ...row.value(), ...changes })}
        />
      </fieldset>
      <FormActions label={m.cost_add()} action={props.action} cancel={cancel} />
    </form>
  );
};

export const CostSection = (props: { app: App; draft: Draft }) => {
  const action = createChange(props.app);
  const stored = (): Row[] =>
    props.draft.cost.items.map((item, index) => ({
      key: String(index),
      kind: item.kind,
      label: item.label,
      amount: germanEuros(item.cents),
    }));
  const rows = props.app.inputs.track(m.cost_title(), createField(stored, sameRows, rowsText));
  const [wrong, setWrong] = createSignal<Record<string, string>>({});
  const edit = (key: string, changes: Partial<Row>) =>
    rows.set(rows.value().map((row) => (row.key === key ? { ...row, ...changes } : row)));
  const remove = (key: string) => {
    rows.set(rows.value().filter((row) => row.key !== key));
    focus(document.getElementById("cost-add") ? "cost-add" : "kostenplan");
  };
  const save = async (added: Row[] = [], settle?: () => void) => {
    const sent = rows.value();
    const all = [...sent, ...added];
    const rejected = all.filter(({ amount }) => euroToCents(amount) === null);
    setWrong(Object.fromEntries(rejected.map(({ key, amount }) => [key, amount])));
    if (rejected[0]) {
      action.setNotice("");
      action.setError("");
      focus(amountId(rejected[0].key));
      return false;
    }
    const items = parse(all);
    if (!items) {
      action.setNotice("");
      action.setError(m.cost_error());
      return false;
    }
    const settleAll = () => {
      rows.settle(sent);
      settle?.();
    };
    return action.change(
      "/kostenplan",
      "PUT",
      { items },
      { conflict: rows.conflict, settle: settleAll },
    );
  };
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    void save();
  };
  const totals = () => {
    const items = parse(rows.value());
    return items ? costTotals(items) : null;
  };
  return (
    <Section id="kostenplan" title={m.cost_title()}>
      <p class={hintClass}>{m.cost_hint()}</p>
      <form class={formClass} onSubmit={submit}>
        <For each={rows.value()} keyed={(row) => row.key}>
          {(row, index) => (
            <CostRow
              row={row()}
              number={index() + 1}
              wrong={wrong()[row().key]}
              edit={(changes) => edit(row().key, changes)}
              remove={() => remove(row().key)}
            />
          )}
        </For>
        <Show when={rows.value().length ? totals() : null}>
          {(sum) => <TotalsText totals={sum()} />}
        </Show>
        <FormState
          focusId="kostenplan"
          entries={[
            {
              label: m.cost_title(),
              field: rows,
              stored: () => rowsText(stored()),
            },
          ]}
        />
        <Show when={rows.value().length || rows.dirty()}>
          <SaveButton
            variant="outline"
            label={m.cost_save()}
            busyLabel={m.saving()}
            busy={action.busy()}
          />
        </Show>
      </form>
      <OpenForm id="cost-add" label={m.cost_add()}>
        {(close) => (
          <NewCost
            app={props.app}
            action={action}
            wrong={wrong()[emptyRow.key]}
            save={(added, settle) => save([added], settle)}
            close={close}
          />
        )}
      </OpenForm>
      <Show when={props.draft.cost.waived || !props.draft.cost.items.length}>
        <Show when={props.draft.cost.waived}>
          <p>{m.cost_waived()}</p>
        </Show>
        <Button
          aria-disabled={busyState(action)}
          onClick={() =>
            void action.change("/kostenplan/bestaetigung", "PUT", {
              waived: !props.draft.cost.waived,
            })
          }
        >
          {props.draft.cost.waived ? m.cost_waive_undo() : m.cost_waive()}
        </Button>
      </Show>
      <Messages action={action} />
    </Section>
  );
};
