import { compareDays } from "../deadlines/model.ts";
import type { Fields, RecordSummary } from "../funding.ts";
import { dateLabel, eurosLabel } from "../funding.ts";
import { m } from "../paraglide/messages.js";
import { getLocale } from "../paraglide/runtime.js";

/** Whole euros without cents, because lists need to be short. Other amounts stay exact. */
const shortEuros = (cents: number) =>
  cents % 100
    ? eurosLabel(cents)
    : new Intl.NumberFormat(getLocale(), {
        style: "currency",
        currency: "EUR",
        maximumFractionDigits: 0,
      }).format(cents / 100);

type Amount = Pick<Fields, "amountFromCents" | "amountToCents">;
/** The amount for a column that is called so */
export const shortAmount = ({ amountFromCents: from, amountToCents: to }: Amount) => {
  if (from !== null && to !== null)
    return from === to
      ? shortEuros(from)
      : m.amount_between({ from: shortEuros(from), to: shortEuros(to) });
  if (from !== null) return m.amount_at_least({ amount: shortEuros(from) });
  return to === null ? m.unknown() : m.amount_up_to({ amount: shortEuros(to) });
};

type Deadline = Pick<Fields, "deadline" | "deadlineState">;
/** Deadline and amount in one line that explains itself */
export const factLine = (row: Deadline & Amount, today: string) => {
  const deadline = () => {
    if (row.deadline)
      return row.deadline < today
        ? m.row_deadline_expired({ date: dateLabel(row.deadline) })
        : m.row_deadline({ date: dateLabel(row.deadline) });
    return row.deadlineState === "laufend" ? m.row_deadline_ongoing() : m.row_deadline_unknown();
  };
  const unknown = row.amountFromCents === null && row.amountToCents === null;
  return `${deadline()} · ${unknown ? m.row_amount_unknown() : shortAmount(row)}`;
};

/** The next deadline first. Past and missing ones come last, in the order of the server. */
export const byNextDeadline = (rows: RecordSummary[], today: string) => {
  const key = ({ deadline }: RecordSummary) => (deadline && deadline >= today ? deadline : null);
  return rows.toSorted((first, second) => compareDays(key(first), key(second)));
};
