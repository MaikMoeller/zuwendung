import { deadlineShift } from "../db/deadline-schema.ts";
import type { Db } from "../db/open.ts";
import type { akte } from "../db/schema.ts";
import { applicationKey, assignmentFor } from "./read.ts";

type Shift = typeof deadlineShift.$inferInsert;
type WriteDb = Pick<Db, "select" | "insert">;
export const recordShift = (db: WriteDb, shift: Shift) => {
  if (shift.oldDue !== shift.newDue) db.insert(deadlineShift).values(shift).run();
};

type Case = typeof akte.$inferSelect;
export const recordApplicationShift = (db: WriteDb, before: Case, after: Case) => {
  if (before.deadline === after.deadline) return;
  recordShift(db, {
    key: applicationKey(before.id),
    akteId: before.id,
    kind: "antragsfrist",
    oldDue: before.deadline,
    newDue: after.deadline,
    assigneeId: assignmentFor(db, before.id)?.id ?? null,
  });
};
