import {
  checkboxClass,
  checkClass,
  controlClass,
  fieldGridClass,
  hintClass,
  labelClass,
  typedTextClass,
} from "@zuwendung/ui";
import { For, Show } from "solid-js";
import { dateLabel } from "../funding.ts";
import { moneyLabel } from "../money.ts";
import { m } from "../paraglide/messages.js";
import { expenseLabel } from "./label.ts";
import type { Choices } from "./selection.ts";
import type { CaseChoice, Expense, Preview, Row } from "./types.ts";

const stateNames = { new: m.import_new, changed: m.import_changed, unchanged: m.import_same };

const blockedNames: Record<string, () => string> = {
  income_selection_required: m.import_blocked_income,
  confirmation_required: m.import_blocked_confirmation,
  exceeds_payment: m.exceeds_payment_error,
  expense_required: m.expense_required_error,
};
export const blockedName = (reason: string) => (blockedNames[reason] ?? m.error_generic)();

type Props = {
  preview: Preview;
  choices: Choices;
  change: (kind: keyof Choices, number: string, value: string | boolean) => void;
  expenses: Expense[];
  cases: CaseChoice[];
};

const IncomeChoice = (props: Props & { row: Row }) => {
  const number = () => props.row.number;
  const role = () => props.choices.role[number()] ?? "";
  const rows = () => props.preview.rows.filter((row) => row.amountCents < 0 && !row.id);
  const funded = () =>
    props.cases.filter((entry) => ["bewilligt", "abgeschlossen"].includes(entry.status));
  return (
    <div class={fieldGridClass}>
      <label class={labelClass}>
        {m.import_income_kind({ number: number() })}
        <select
          class={controlClass}
          value={role()}
          onChange={(event) => {
            props.change("target", number(), "");
            props.change("role", number(), event.currentTarget.value);
          }}
        >
          <option value="">{props.row.role ? m.import_income_keep() : m.choose()}</option>
          <option value="foerderung">{m.import_income_funding()}</option>
          <option value="erstattung">{m.import_income_refund()}</option>
        </select>
      </label>
      <Show when={role()}>
        <label class={labelClass}>
          {role() === "foerderung"
            ? m.import_income_case({ number: number() })
            : m.import_income_expense({ number: number() })}
          <select
            class={controlClass}
            value={props.choices.target[number()] ?? ""}
            onChange={(event) => props.change("target", number(), event.currentTarget.value)}
          >
            <option value="">{m.choose()}</option>
            <Show
              when={role() === "foerderung"}
              fallback={
                <>
                  <For each={rows()} keyed={(row) => row.number}>
                    {(row) => (
                      <option value={`number:${row().number}`}>
                        {m.import_from_file({
                          number: row().number,
                          name: row().name || row().purpose,
                        })}
                      </option>
                    )}
                  </For>
                  <For each={props.expenses} keyed={(expense) => expense.id}>
                    {(expense) => (
                      <option value={`id:${expense().id}`}>{expenseLabel(expense())}</option>
                    )}
                  </For>
                </>
              }
            >
              <For each={funded()} keyed={(entry) => entry.id}>
                {(entry) => <option value={entry().id}>{entry().name}</option>}
              </For>
            </Show>
          </select>
        </label>
      </Show>
    </div>
  );
};

const PreviewRow = (props: Props & { row: Row }) => (
  <li class="grid grid-cols-1 gap-3 border-border border-t py-4 wrap-anywhere">
    <p class={typedTextClass}>
      <strong>{stateNames[props.row.state]()}</strong> · {props.row.number} ·{" "}
      {dateLabel(props.row.date)} · {props.row.name} · {moneyLabel(props.row.amountCents)}
    </p>
    <p class={`${hintClass} ${typedTextClass}`}>{props.row.purpose}</p>
    <Show when={props.row.blocked}>
      {(reason) => (
        <p>
          {m.import_locked()} {blockedName(reason())}
        </p>
      )}
    </Show>
    <Show when={props.row.amountCents > 0}>
      <IncomeChoice {...props} row={props.row} />
    </Show>
    <Show when={props.row.requiresConfirmation}>
      <label class={checkClass}>
        <input
          class={checkboxClass}
          type="checkbox"
          checked={Boolean(props.choices.confirmed[props.row.number])}
          onChange={(event) =>
            props.change("confirmed", props.row.number, event.currentTarget.checked)
          }
        />
        {m.import_confirm_change({ number: props.row.number })}
      </label>
    </Show>
  </li>
);

export const PreviewList = (props: Props) => {
  const count = (state: Row["state"]) =>
    props.preview.rows.filter((row) => row.state === state).length;
  return (
    <>
      <h3 class="font-semibold wrap-anywhere" id="vorschau" tabindex={-1}>
        {m.import_preview_title({ year: String(props.preview.year) })}
      </h3>
      <p>
        {m.import_summary({
          added: count("new"),
          changed: count("changed"),
          same: count("unchanged"),
          missing: props.preview.missing.length,
          skipped: props.preview.skipped,
        })}
      </p>
      <Show when={props.preview.missing.length}>
        <p>{m.import_missing_hint()}</p>
        <ul>
          <For each={props.preview.missing} keyed={(entry) => entry.id}>
            {(entry) => (
              <li>
                {entry().number}
                {entry().kept ? `, ${m.import_missing_kept()}` : ""}
              </li>
            )}
          </For>
        </ul>
      </Show>
      <ul class="grid grid-cols-1">
        <For each={props.preview.rows} keyed={(row) => row.number}>
          {(row) => <PreviewRow {...props} row={row()} />}
        </For>
      </ul>
    </>
  );
};
