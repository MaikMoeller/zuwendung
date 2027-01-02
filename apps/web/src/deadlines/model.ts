import { euroToCents } from "../../../../packages/foerderung/src/fields.ts";
import type { Entry, Row } from "./types.ts";

/** Filter value for entries without a person. Ids never look like this. */
export const nobody = "niemand";

export const isOverdue = (due: string | null, today: string) => due !== null && due < today;

export const filterRows = (rows: Row[], person: string | undefined) => {
  if (!person) return rows;
  return rows.filter((row) => (row.assignee?.id ?? nobody) === person);
};

/** Earlier days first and missing ones last */
export const compareDays = (first: string | null, second: string | null) => {
  if (first === second) return 0;
  if (first === null || second === null) return first === null ? 1 : -1;
  return first < second ? -1 : 1;
};

/** Open entries by date, so overdue ones come first. Entries without a date come last. */
export const byUrgency = (rows: Row[]) =>
  rows.toSorted((first, second) => compareDays(first.due, second.due));

/** Whole days from today, negative in the past */
export const daysUntil = (day: string, today: string) =>
  Math.round((Date.parse(day) - Date.parse(today)) / 86_400_000);

export type Origin = "giver" | "own" | "unknown";
export type Tick = { version: number };
/** What only the case knows about an entry. Missing if the case could not be loaded. */
export type Detail = Pick<
  Entry,
  "title" | "due" | "assignee" | "doneAt" | "version" | "obligationId"
>;

/** Whose date it is. Obligations carry the dates of the funder. */
export const originOf = (row: Row, detail: Detail | undefined): Origin => {
  if (row.kind === "antragsfrist") return "giver";
  if (!detail) return "unknown";
  return detail.obligationId ? "giver" : "own";
};

/** Whether the case still knows the entry as the list shows it, which comes from another request */
export const unchanged = (row: Row, detail: Detail) =>
  detail.doneAt === null &&
  detail.title === row.title &&
  detail.due === row.due &&
  detail.assignee?.id === row.assignee?.id;

/**
 * An obligation is completed with its proof, so only own entries can be ticked off. The version
 * belongs to what the case says, so it must not complete something else than what is on the screen.
 */
export const tickOf = (row: Row, detail: Detail | undefined): Tick | null =>
  detail && originOf(row, detail) === "own" && unchanged(row, detail)
    ? { version: detail.version }
    : null;

export type NoticeText = {
  granted: string;
  date: string;
  reference: string;
  periodFrom: string;
  periodTo: string;
};

/** What to send for a notice. Empty fields stay unknown. */
export const noticeBody = (text: NoticeText) => {
  const granted = text.granted.trim();
  const grantedCents = granted ? euroToCents(granted) : null;
  if (granted && grantedCents === null) return { error: "amount" as const };
  if (text.periodFrom && text.periodTo && text.periodFrom > text.periodTo)
    return { error: "period" as const };
  return {
    body: {
      grantedCents,
      date: text.date || null,
      reference: text.reference.trim() || null,
      periodFrom: text.periodFrom || null,
      periodTo: text.periodTo || null,
    },
  };
};

/** "1234,5" and "1.234,50" are the same amount. */
export const sameAmount = (first: string, second: string) => {
  const cents = euroToCents(first);
  return cents === null ? first.trim() === second.trim() : cents === euroToCents(second);
};
