import { createSignal, For, Show } from "solid-js";
import { createAction } from "../antrag/action.ts";
import { busyState, Messages, Section } from "../antrag/parts.tsx";
import type { Work } from "../deadlines/work.ts";
import { dateLabel } from "../funding.ts";
import { moneyLabel } from "../money.ts";
import { m } from "../paraglide/messages.js";
import { Detail, loadDetail } from "./detail.tsx";
import { expenseLabel } from "./label.ts";
import type { CaseChoice, Expense, ExpenseDetail } from "./types.ts";

export type Filters = {
  q?: string | undefined;
  year?: number | undefined;
  unallocated?: boolean | undefined;
  missing?: boolean | undefined;
};

const matches = (expense: Expense, filters: Filters) => {
  const text = [expense.number, expense.name, expense.purpose, expense.account]
    .join(" ")
    .toLowerCase();
  return (
    text.includes((filters.q ?? "").trim().toLowerCase()) &&
    (!filters.year || expense.year === filters.year) &&
    (!filters.unallocated || !expense.allocated) &&
    (!filters.missing || !expense.documented)
  );
};

const Item = (props: { work: Work; expense: Expense; cases: CaseChoice[] }) => {
  const action = createAction();
  const [detail, setDetail] = createSignal<ExpenseDetail>();
  const toggle = () => {
    if (detail()) return void setDetail(undefined);
    return action.run(async () => {
      setDetail(await loadDetail(props.expense.id));
      return true;
    });
  };
  return (
    <li class="entry">
      <h3 id={`ausgabe-${props.expense.id}`} tabindex={-1} class="record-text">
        {props.expense.name || props.expense.purpose || m.payment_unnamed()}
      </h3>
      <p class="hint">
        {m.payment_name({
          number: props.expense.number,
          year: String(props.expense.year),
          date: dateLabel(props.expense.date),
        })}
      </p>
      <p class="record-text">{props.expense.purpose}</p>
      <p>
        <strong>{moneyLabel(props.expense.paidCents)}</strong> · {m.expense_available()}{" "}
        {moneyLabel(props.expense.availableCents)}
      </p>
      <p>
        {[
          props.expense.allocated ? m.expense_allocated() : m.expense_unallocated(),
          props.expense.documented ? m.expense_documented() : m.expense_undocumented(),
          !props.expense.checked && m.expense_unchecked(),
          props.expense.missing && m.expense_missing(),
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      <Show when={props.expense.hint}>
        <p class="record-text hint">{props.expense.hint}</p>
      </Show>
      <button
        type="button"
        aria-expanded={detail() ? "true" : "false"}
        aria-disabled={busyState(action)}
        onClick={() => void toggle()}
      >
        {m.expense_details({ name: expenseLabel(props.expense) })}
      </button>
      <Messages action={action} />
      <Show when={detail()}>
        {(found) => (
          <Detail work={props.work} initial={found()} listed={props.expense} cases={props.cases} />
        )}
      </Show>
    </li>
  );
};

export const ExpensesSection = (props: {
  work: Work;
  expenses: Expense[];
  cases: CaseChoice[];
  filters: Filters;
  filter: (next: Filters) => void;
}) => {
  const years = () => [...new Set(props.expenses.map((expense) => expense.year))].sort();
  const shown = () => props.expenses.filter((expense) => matches(expense, props.filters));
  const set = (changes: Filters) => props.filter({ ...props.filters, ...changes });
  return (
    <Section id="ausgaben" title={m.expenses_title()}>
      <div class="field-grid">
        <label>
          {m.expenses_search()}
          <input
            type="search"
            value={props.filters.q ?? ""}
            onInput={(event) => set({ q: event.currentTarget.value || undefined })}
          />
        </label>
        <label>
          {m.expenses_year()}
          <select
            value={props.filters.year ? String(props.filters.year) : ""}
            onChange={(event) => set({ year: Number(event.currentTarget.value) || undefined })}
          >
            <option value="">{m.expenses_all_years()}</option>
            <For each={years()}>{(year) => <option value={String(year)}>{year}</option>}</For>
          </select>
        </label>
      </div>
      <label class="check">
        <input
          type="checkbox"
          checked={Boolean(props.filters.unallocated)}
          onChange={(event) => set({ unallocated: event.currentTarget.checked || undefined })}
        />
        {m.expenses_only_unallocated()}
      </label>
      <label class="check">
        <input
          type="checkbox"
          checked={Boolean(props.filters.missing)}
          onChange={(event) => set({ missing: event.currentTarget.checked || undefined })}
        />
        {m.expenses_only_undocumented()}
      </label>
      <p role="status">{m.expenses_count({ count: shown().length })}</p>
      <Show when={shown().length} fallback={<p>{m.expenses_empty()}</p>}>
        <ul class="entry-list">
          <For each={shown()} keyed={(expense) => expense.id}>
            {(expense) => <Item work={props.work} expense={expense()} cases={props.cases} />}
          </For>
        </ul>
      </Show>
    </Section>
  );
};
