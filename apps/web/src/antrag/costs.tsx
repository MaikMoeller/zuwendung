import {
  actionsClass,
  Button,
  controlClass,
  fieldGridClass,
  formClass,
  hintClass,
  labelClass,
} from "@zuwendung/ui";
import { For, Show } from "solid-js";
import { costKinds, costTotals } from "../../../../packages/foerderung/src/application.ts";
import { euroToCents } from "../../../../packages/foerderung/src/fields.ts";
import { focus } from "../forms.tsx";
import { eurosLabel, germanEuros } from "../funding.ts";
import { m } from "../paraglide/messages.js";
import { type App, createChange } from "./action.ts";
import { createField } from "./field.ts";
import { FormState } from "./form-state.tsx";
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

const CostRow = (props: {
  row: Row;
  number: number;
  edit: (changes: Partial<Row>) => void;
  remove: () => void;
}) => (
  <fieldset class={fieldGridClass}>
    <legend>{m.cost_position({ number: props.number })}</legend>
    <label class={labelClass}>
      {m.cost_kind()}
      <select
        class={controlClass}
        id={`cost-${props.row.key}`}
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
    <label class={labelClass}>
      {m.cost_amount()}
      <input
        class={controlClass}
        type="text"
        required
        inputmode="decimal"
        value={props.row.amount}
        onInput={(event) => props.edit({ amount: event.currentTarget.value })}
      />
    </label>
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
  const state = { added: 0 };
  const add = () => {
    const key = `new-${++state.added}`;
    rows.set([...rows.value(), { key, kind: "ausgabe", label: "", amount: "" }]);
    focus(`cost-${key}`);
  };
  const edit = (key: string, changes: Partial<Row>) =>
    rows.set(rows.value().map((row) => (row.key === key ? { ...row, ...changes } : row)));
  const remove = (key: string) => {
    rows.set(rows.value().filter((row) => row.key !== key));
    focus("cost-add");
  };
  const save = async (event: SubmitEvent) => {
    event.preventDefault();
    const sent = rows.value();
    const items = parse(sent);
    if (!items) {
      action.setNotice("");
      return void action.setError(m.cost_error());
    }
    await action.change(
      "/kostenplan",
      "PUT",
      { items },
      { conflict: rows.conflict, settle: () => rows.settle(sent) },
    );
  };
  const totals = () => {
    const items = parse(rows.value());
    return items ? costTotals(items) : null;
  };
  return (
    <Section id="kostenplan" title={m.cost_title()}>
      <p class={hintClass}>{m.cost_hint()}</p>
      <form class={formClass} onSubmit={save}>
        <For each={rows.value()} keyed={(row) => row.key}>
          {(row, index) => (
            <CostRow
              row={row()}
              number={index() + 1}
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
        <div class={actionsClass}>
          <Button id="cost-add" onClick={add}>
            {m.cost_add()}
          </Button>
          <Button type="submit" aria-disabled={busyState(action)}>
            {m.cost_save()}
          </Button>
        </div>
      </form>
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
