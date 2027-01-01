import { calendarDays, combineShifts, plusThreeMonths, reminderStage } from "@zuwendung/foerderung";
import { and, eq, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { user } from "../db/auth-schema.ts";
import { deadlineEntry, deadlineShift, reminderMark } from "../db/deadline-schema.ts";
import type { Db } from "../db/open.ts";
import { akte, treffer } from "../db/schema.ts";
import { assignmentFor, type OpenRow, openRows } from "../deadlines/read.ts";
import { searchMorning, searchWeek } from "./search.ts";
import { date, link, type Message, text } from "./text.ts";

type ReadDb = Pick<Db, "select">;
const title = (row: Pick<OpenRow, "title">) => text(row.title ?? "Antragsfrist");
const remaining = (today: string, due: string) => {
  const days = calendarDays(today, due);
  if (days === 0) return "heute";
  if (days === 1) return "morgen";
  if (days === -1) return "seit gestern abgelaufen";
  return days > 0 ? `noch ${days} Tage` : `seit ${-days} Tagen abgelaufen`;
};
const person = (row: Pick<OpenRow, "assignee">) => text(row.assignee?.name ?? "Nicht zugeordnet");

const lineFor = (
  row: Pick<OpenRow, "title" | "akteName" | "akteId" | "due">,
  today: string,
  url: string,
) =>
  `${title(row)} · ${text(row.akteName)} · ${date(row.due)} · ${remaining(today, row.due ?? today)} · ${link(url, "akten", row.akteId)}`;

const pendingShifts = (db: ReadDb) =>
  db
    .select({
      id: deadlineShift.id,
      key: deadlineShift.key,
      oldDue: deadlineShift.oldDue,
      newDue: deadlineShift.newDue,
      title: deadlineShift.title,
      kind: deadlineShift.kind,
      akteId: deadlineShift.akteId,
      akteName: akte.name,
      liveTitle: deadlineEntry.title,
      assignee: { id: user.id, name: user.name },
    })
    .from(deadlineShift)
    .innerJoin(akte, eq(akte.id, deadlineShift.akteId))
    .leftJoin(deadlineEntry, eq(deadlineEntry.id, deadlineShift.key))
    .leftJoin(
      user,
      eq(
        user.id,
        sql`CASE WHEN ${deadlineEntry.id} IS NOT NULL
    THEN ${deadlineEntry.assigneeId} ELSE ${deadlineShift.assigneeId} END`,
      ),
    )
    .where(
      and(
        ne(akte.status, "verworfen"),
        // Closed entries no longer remind, so their earlier date changes stay silent too.
        or(
          and(eq(deadlineShift.kind, "antragsfrist"), eq(akte.status, "entwurf")),
          and(isNotNull(deadlineEntry.id), isNull(deadlineEntry.doneAt)),
        ),
        isNull(deadlineShift.mailId),
        eq(deadlineShift.suppressed, false),
      ),
    )
    .orderBy(deadlineShift.id)
    .all();

type Line = {
  row: Pick<OpenRow, "assignee" | "kind">;
  body: string;
  mark?: string;
  shifts?: number[];
};
const groupMorning = (lines: Line[]) => {
  const groups = Map.groupBy(lines, ({ row }) => row.assignee?.id ?? null);
  return [...groups.values()].flatMap((group) => {
    const first = group[0];
    if (!first) return [];
    const tasks = group.filter(({ row }) => row.kind === "aufgabe").length;
    const deadlines = group.length - tasks;
    const counts = [
      deadlines ? `${deadlines} ${deadlines === 1 ? "Frist" : "Fristen"}` : "",
      tasks ? `${tasks} ${tasks === 1 ? "Aufgabe" : "Aufgaben"}` : "",
    ].filter(Boolean);
    return [
      {
        subject: `${person(first.row)}: ${counts.join(", ")}`,
        body: group.map(({ body }) => body).join("\n"),
        marks: group.flatMap(({ mark }) => (mark ? [mark] : [])),
        shifts: group.flatMap(({ shifts }) => shifts ?? []),
      },
    ];
  });
};

const sentMarks = (db: ReadDb) =>
  new Set(
    db
      .select({ key: reminderMark.key })
      .from(reminderMark)
      .all()
      .map(({ key }) => key),
  );

/** The one morning mail about the search, without what other mails already told. */
export const searchMessage = (db: ReadDb, today: string, url: string) =>
  searchMorning(db, today, url, sentMarks(db))[0];

export const morningMessages = (db: ReadDb, today: string, url: string) => {
  const marks = sentMarks(db);
  const revisions = new Map(
    db
      .select({
        key: deadlineShift.key,
        id: sql<number>`max(${deadlineShift.id})`,
      })
      .from(deadlineShift)
      .where(isNotNull(deadlineShift.mailId))
      .groupBy(deadlineShift.key)
      .all()
      .map(({ key, id }) => [key, id]),
  );
  const shifts = combineShifts(pendingShifts(db));
  for (const shift of shifts) if (shift.moved) revisions.set(shift.key, shift.id);
  const lines = new Map<string, Line>();
  for (const row of openRows(db)) {
    if (!row.due) continue;
    const stage = reminderStage(today, row.due, row.kind);
    const mark = JSON.stringify([row.id, row.due, revisions.get(row.id) ?? 0, stage]);
    if (stage === null || marks.has(mark)) continue;
    lines.set(row.id, { row, mark, body: lineFor(row, today, url) });
  }
  const suppressed: number[] = [];
  for (const shift of shifts) {
    const changes = shift.changes.map(({ id }) => id);
    if (!shift.moved) {
      suppressed.push(...changes);
      continue;
    }
    const existing = lines.get(shift.key);
    const assignee =
      shift.kind === "antragsfrist" ? assignmentFor(db, shift.akteId) : shift.assignee;
    const row = { ...shift, title: shift.liveTitle ?? shift.title, assignee };
    const moved = `Verschoben: ${date(shift.oldDue)} → ${date(shift.newDue)}`;
    const base = shift.newDue
      ? lineFor({ ...row, due: shift.newDue }, today, url)
      : `${title(row)} · ${text(row.akteName)} · unklar · ${link(url, "akten", row.akteId)}`;
    lines.set(shift.key, {
      ...existing,
      row,
      shifts: changes,
      body: `${existing?.body ?? base} · ${moved}`,
    });
  }
  const messages = [...groupMorning([...lines.values()]), ...searchMorning(db, today, url, marks)];
  return { messages, suppressed };
};

export const weeklyMessage = (db: ReadDb, today: string, url: string): Message | null => {
  const marks = sentMarks(db);
  const leads = db
    .select({ id: treffer.id, name: treffer.name, due: treffer.deadline })
    .from(treffer)
    .where(eq(treffer.status, "neu"))
    .orderBy(treffer.deadline, treffer.name, treffer.id)
    .all()
    .filter(({ id }) => !marks.has(JSON.stringify(["lead", id])));
  const horizon = plusThreeMonths(today);
  const deadlines = openRows(db).filter(
    (row) => row.kind !== "aufgabe" && row.due && row.due <= horizon,
  );
  const search = searchWeek(db, today, url, marks);
  const sections = [
    leads.length
      ? [
          "Neue Treffer",
          ...leads.map(
            ({ id, name, due }) =>
              `${text(name)} · Frist: ${date(due)} · ${link(url, "treffer", id)}`,
          ),
        ].join("\n")
      : "",
    deadlines.length
      ? [
          "Offene Fristen",
          ...deadlines.map((row) => `${lineFor(row, today, url)} · ${person(row)}`),
        ].join("\n")
      : "",
    ...search.sections,
  ].filter(Boolean);
  return sections.length
    ? {
        subject: "Wochenübersicht",
        body: sections.join("\n\n"),
        marks: [...leads.map(({ id }) => JSON.stringify(["lead", id])), ...search.marks],
        shifts: [],
      }
    : null;
};
