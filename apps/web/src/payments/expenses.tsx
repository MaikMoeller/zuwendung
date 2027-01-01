import {
  Button,
  checkboxClass,
  checkClass,
  fieldGridClass,
  hintClass,
  List,
  SelectField,
  StateMessage,
  TextField,
  typedTextClass,
} from "@zuwendung/ui";
import { Search } from "lucide";
import { createSignal, For, Show, untrack } from "solid-js";
import { createAction } from "../antrag/action.ts";
import { busyState, Messages, Section } from "../antrag/parts.tsx";
import type { Work } from "../deadlines/work.ts";
import { focus } from "../forms.tsx";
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
    if (detail()) {
      props.work.inputs.remember();
      setDetail(undefined);
      return;
    }
    return action.run(async () => {
      setDetail(await loadDetail(props.expense.id));
      focus(`ausgabe-${props.expense.id}`);
      return true;
    });
  };
  return (
    <li class="grid grid-cols-1 gap-3 px-4 py-4 wrap-anywhere *:[button]:justify-self-start">
      <h3 id={`ausgabe-${props.expense.id}`} tabindex={-1} class={typedTextClass}>
        {props.expense.name || props.expense.purpose || m.payment_unnamed()}
      </h3>
      <p class={hintClass}>
        {m.payment_name({
          number: props.expense.number,
          year: String(props.expense.year),
          date: dateLabel(props.expense.date),
        })}
      </p>
      <p class={typedTextClass}>{props.expense.purpose}</p>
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
        <p class={`${hintClass} ${typedTextClass}`}>{props.expense.hint}</p>
      </Show>
      <Button
        aria-expanded={detail() ? "true" : "false"}
        aria-disabled={busyState(action)}
        aria-label={m.expense_details({ name: expenseLabel(props.expense) })}
        onClick={() => void toggle()}
      >
        {m.details_short()}
      </Button>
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
  // An entry with unsaved input stays on screen, even if it does not match the new filter.
  const [kept, setKept] = createSignal<readonly string[]>([]);
  const matching = () => props.expenses.filter((expense) => matches(expense, props.filters));
  const shown = () =>
    props.expenses.filter(
      (expense) => matches(expense, props.filters) || kept().includes(expense.id),
    );
  const filter = (next: Filters) => {
    setKept(untrack(props.work.inputs.unsavedParts));
    props.filter(next);
  };
  const set = (changes: Filters) => filter({ ...props.filters, ...changes });
  return (
    <Section id="ausgaben" title={m.expenses_title()}>
      <div class={fieldGridClass}>
        <TextField
          id="expense-query"
          label={m.expenses_search()}
          type="search"
          value={props.filters.q ?? ""}
          onInput={(event) => set({ q: event.currentTarget.value || undefined })}
        />
        <SelectField
          label={m.expenses_year()}
          value={props.filters.year ? String(props.filters.year) : ""}
          onChange={(event) => set({ year: Number(event.currentTarget.value) || undefined })}
        >
          <option value="">{m.expenses_all_years()}</option>
          <For each={years()}>{(year) => <option value={String(year)}>{year}</option>}</For>
        </SelectField>
      </div>
      <div class="flex flex-wrap gap-x-6">
        <label class={checkClass}>
          <input
            class={checkboxClass}
            type="checkbox"
            checked={Boolean(props.filters.unallocated)}
            onChange={(event) => set({ unallocated: event.currentTarget.checked || undefined })}
          />
          {m.expenses_only_unallocated()}
        </label>
        <label class={checkClass}>
          <input
            class={checkboxClass}
            type="checkbox"
            checked={Boolean(props.filters.missing)}
            onChange={(event) => set({ missing: event.currentTarget.checked || undefined })}
          />
          {m.expenses_only_undocumented()}
        </label>
      </div>
      <p role="status">{m.expenses_count({ count: matching().length })}</p>
      <Show
        when={shown().length}
        fallback={
          <StateMessage
            icon={Search}
            title={m.expenses_empty()}
            text={props.expenses.length ? undefined : m.expenses_empty_hint()}
          >
            <Show when={props.expenses.length}>
              <Button
                onClick={() => {
                  filter({});
                  focus("expense-query");
                }}
              >
                {m.filters_reset()}
              </Button>
            </Show>
          </StateMessage>
        }
      >
        <List>
          <For each={shown()} keyed={(expense) => expense.id}>
            {(expense) => <Item work={props.work} expense={expense()} cases={props.cases} />}
          </For>
        </List>
      </Show>
    </Section>
  );
};
