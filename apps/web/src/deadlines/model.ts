import { euroToCents } from "../../../../packages/foerderung/src/fields.ts";
import type { Row } from "./types.ts";

/** Filter value for entries without a person. Ids never look like this. */
export const nobody = "niemand";

export const isOverdue = (due: string | null, today: string) => due !== null && due < today;

export const filterRows = (rows: Row[], person: string | undefined) => {
  if (!person) return rows;
  return rows.filter((row) => (row.assignee?.id ?? nobody) === person);
};

type Dated = { name: string; id: string; deadline: string | null };
export type Upcoming = {
  group: "treffer" | "akten";
  id: string;
  name: string;
  title: string | null;
  day: string;
};

/** The next dates of leads, cases and their entries. Cases already carry their application date. */
export const upcoming = (
  records: { leads: Dated[]; cases: Dated[] },
  rows: Row[],
  today: string,
  limit = 5,
): Upcoming[] => {
  const own = (group: Upcoming["group"], list: Dated[]) =>
    list.map((row) => ({
      group,
      id: row.id,
      name: row.name,
      title: null,
      day: row.deadline ?? "",
    }));
  const entries = rows
    .filter((row) => row.kind !== "antragsfrist")
    .map((row) => ({
      group: "akten" as const,
      id: row.akteId,
      name: row.akteName,
      title: row.title,
      day: row.due ?? "",
    }));
  return [...own("treffer", records.leads), ...own("akten", records.cases), ...entries]
    .filter((row) => row.day >= today)
    .sort((first, second) => first.day.localeCompare(second.day))
    .slice(0, limit);
};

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
