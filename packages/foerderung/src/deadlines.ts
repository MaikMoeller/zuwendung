export const entryKinds = ["frist", "aufgabe"] as const;
export type EntryKind = (typeof entryKinds)[number];
const dayMs = 86_400_000;
const dateAtUtc = (day: string) => new Date(`${day}T00:00:00Z`);
const isoDay = (date: Date) => date.toISOString().split("T")[0] ?? "";

export const calendarDays = (today: string, due: string) =>
  (dateAtUtc(due).getTime() - dateAtUtc(today).getTime()) / dayMs;

export const addDays = (day: string, days: number) =>
  isoDay(new Date(dateAtUtc(day).getTime() + days * dayMs));

export const berlinWeek = (day: string) => addDays(day, -((dateAtUtc(day).getUTCDay() + 6) % 7));

export const plusMonths = (day: string, months: number) => {
  const date = dateAtUtc(day);
  const originalDay = date.getUTCDate();
  date.setUTCMonth(date.getUTCMonth() + months, 1);
  if (date.getUTCFullYear() > 9999) return "9999-12-31";
  const following = new Date(date);
  following.setUTCMonth(following.getUTCMonth() + 1, 0);
  date.setUTCDate(Math.min(originalDay, following.getUTCDate()));
  return isoDay(date);
};
export const plusThreeMonths = (day: string) => plusMonths(day, 3);

export const reminderStage = (today: string, due: string, kind: EntryKind | "antragsfrist") => {
  const remaining = calendarDays(today, due);
  const stages = kind === "aufgabe" ? [1, 7] : [1, 7, 14, 30];
  return remaining < 0
    ? ("abgelaufen" as const)
    : (stages.find((step) => step >= remaining) ?? null);
};

export type DateShift = { key: string; oldDue: string | null; newDue: string | null };

export const combineShifts = <T extends DateShift>(ordered: T[]) => {
  const combined = new Map<string, { first: T; last: T; changes: T[] }>();
  for (const change of ordered) {
    const current = combined.get(change.key);
    if (current) {
      current.last = change;
      current.changes.push(change);
    } else {
      combined.set(change.key, { first: change, last: change, changes: [change] });
    }
  }
  return [...combined.values()].map(({ first, last, changes }) => ({
    ...last,
    oldDue: first.oldDue,
    changes,
    moved: first.oldDue !== last.newDue,
  }));
};
