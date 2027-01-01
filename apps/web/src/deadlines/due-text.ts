import { dateLabel } from "../funding.ts";
import { m } from "../paraglide/messages.js";
import { getLocale } from "../paraglide/runtime.js";
import { daysUntil, type Origin } from "./model.ts";

const originText: Record<Origin, () => string> = {
  giver: m.origin_giver,
  own: m.origin_own,
  unknown: m.origin_unknown,
};

/** Day and month are enough within this many days. */
const near = 60;
const shortDate = (day: string) =>
  new Intl.DateTimeFormat(getLocale(), {
    day: "2-digit",
    month: "2-digit",
    timeZone: "UTC",
  }).format(new Date(`${day}T00:00:00Z`));

/** Whose date it is, when it is and how long that takes */
export const dueText = (due: string | null, origin: Origin, today: string) => {
  if (!due)
    return { overdue: false, lead: origin === "own" ? m.due_none() : m.due_unknown(), rest: "" };
  const days = daysUntil(due, today);
  const date = Math.abs(days) <= near ? shortDate(due) : dateLabel(due);
  if (days < 0)
    return { overdue: true, lead: m.due_overdue({ date }), rest: `, ${originText[origin]()}` };
  const lead = `${originText[origin]()} ${date}`;
  if (days > near) return { overdue: false, lead, rest: "" };
  if (days === 0) return { overdue: false, lead, rest: `, ${m.due_today()}` };
  if (days === 1) return { overdue: false, lead, rest: `, ${m.due_tomorrow()}` };
  return { overdue: false, lead, rest: `, ${m.due_in_days({ count: days })}` };
};
