import { and, asc, eq, isNull, ne, sql } from "drizzle-orm";
import { user } from "../db/auth-schema.ts";
import { caseAssignee, deadlineEntry } from "../db/deadline-schema.ts";
import type { Db } from "../db/open.ts";
import { obligation } from "../db/report-schema.ts";
import { akte } from "../db/schema.ts";

type ReadDb = Pick<Db, "select">;
export type Person = { id: string; name: string };
const personColumns = { id: user.id, name: user.name };

export const peopleFor = (db: ReadDb) =>
  db.select(personColumns).from(user).orderBy(user.name, user.id).all();

export const assignmentFor = (db: ReadDb, akteId: string) =>
  db
    .select(personColumns)
    .from(caseAssignee)
    .innerJoin(user, eq(caseAssignee.assigneeId, user.id))
    .where(eq(caseAssignee.akteId, akteId))
    .get() ?? null;

export const publicEntry = (
  { assigneeId, ...entry }: typeof deadlineEntry.$inferSelect,
  people: Person[],
  obligationId?: string | null,
) => ({
  ...entry,
  assignee: people.find(({ id }) => id === assigneeId) ?? null,
  ...(obligationId && { obligationId }),
});

/** Title, date and completion of such an entry belong to its obligation. */
export const obligationOf = (db: ReadDb, entryId: string) =>
  db.select({ id: obligation.id }).from(obligation).where(eq(obligation.entryId, entryId)).get()
    ?.id ?? null;

export const entriesFor = (db: ReadDb, people: Person[], akteId?: string) =>
  db
    .select({ entry: deadlineEntry, obligationId: obligation.id })
    .from(deadlineEntry)
    .leftJoin(obligation, eq(obligation.entryId, deadlineEntry.id))
    .where(akteId === undefined ? undefined : eq(deadlineEntry.akteId, akteId))
    .orderBy(
      sql`${deadlineEntry.doneAt} IS NOT NULL`,
      sql`${deadlineEntry.due} IS NULL`,
      asc(deadlineEntry.due),
      asc(deadlineEntry.title),
      asc(deadlineEntry.id),
    )
    .all()
    .map(({ entry, obligationId }) => publicEntry(entry, people, obligationId));

export const applicationKey = (id: string) => `application:${id}`;

export type OpenRow = {
  id: string;
  akteId: string;
  akteName: string;
  kind: "antragsfrist" | "frist" | "aufgabe";
  title: string | null;
  due: string | null;
  assignee: Person | null;
};
export const openRows = (db: ReadDb): OpenRow[] => {
  const cases = db
    .select({
      id: akte.id,
      akteName: akte.name,
      due: akte.deadline,
      assignee: personColumns,
    })
    .from(akte)
    .leftJoin(caseAssignee, eq(akte.id, caseAssignee.akteId))
    .leftJoin(user, eq(user.id, caseAssignee.assigneeId))
    .where(and(eq(akte.status, "entwurf"), eq(akte.deadlineState, "bekannt")))
    .all();
  const added = db
    .select({
      id: deadlineEntry.id,
      akteId: akte.id,
      akteName: akte.name,
      kind: deadlineEntry.kind,
      title: deadlineEntry.title,
      due: deadlineEntry.due,
      assignee: personColumns,
    })
    .from(deadlineEntry)
    .innerJoin(akte, eq(akte.id, deadlineEntry.akteId))
    .leftJoin(user, eq(user.id, deadlineEntry.assigneeId))
    .where(and(ne(akte.status, "verworfen"), isNull(deadlineEntry.doneAt)))
    .all();
  return [
    ...cases.map((row) => ({
      ...row,
      akteId: row.id,
      id: applicationKey(row.id),
      kind: "antragsfrist" as const,
      title: null,
    })),
    ...added,
  ].sort(
    (a, b) =>
      (a.due ?? "~").localeCompare(b.due ?? "~") ||
      a.akteName.localeCompare(b.akteName) ||
      (a.title ?? "").localeCompare(b.title ?? "") ||
      a.id.localeCompare(b.id),
  );
};
