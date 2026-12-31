import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { z } from "zod";
import { deadlineEntry } from "../db/deadline-schema.ts";
import type { Db } from "../db/open.ts";
import { obligation, report } from "../db/report-schema.ts";
import { assignmentFor } from "../deadlines/read.ts";
import { recordShift } from "../deadlines/shifts.ts";
import { inDelivery } from "../dispatch/attempts.ts";
import type { Actor, WriteDb } from "../dispatch/subject.ts";
import { eligibleCase, write } from "../payments/common.ts";
import { log } from "../protocol.ts";
import type * as input from "./input.ts";
import { findObligation, latestReport, wasApproved } from "./read.ts";

type Obligation = typeof obligation.$inferSelect;
type Fields = z.infer<typeof input.createObligation>;

/** The deadline exists exactly while a date is known. Its note and assignee stay with it. */
const syncEntry = (db: WriteDb, before: Obligation | null, after: Obligation) => {
  const current =
    before?.entryId &&
    db.select().from(deadlineEntry).where(eq(deadlineEntry.id, before.entryId)).get();
  if (current && after.due !== null) {
    if (current.title === after.title && current.due === after.due) return current.id;
    const entry = { title: after.title, due: after.due, version: current.version + 1 };
    db.update(deadlineEntry).set(entry).where(eq(deadlineEntry.id, current.id)).run();
    recordShift(db, {
      key: current.id,
      akteId: after.akteId,
      kind: "frist",
      title: after.title,
      oldDue: current.due,
      newDue: after.due,
      assigneeId: current.assigneeId,
    });
    return current.id;
  }
  if (after.due === null) return null;
  const id = randomUUID();
  db.insert(deadlineEntry)
    .values({
      id,
      akteId: after.akteId,
      kind: "frist",
      title: after.title,
      due: after.due,
      note: "",
      assigneeId: assignmentFor(db, after.akteId)?.id ?? null,
    })
    .run();
  return id;
};

const removeEntry = (db: WriteDb, id: string | null) => {
  if (id !== null) db.delete(deadlineEntry).where(eq(deadlineEntry.id, id)).run();
};

const setFulfilled = (
  db: WriteDb,
  row: Obligation,
  by: { name: string; timestamp: number; note: string | null } | null,
) => {
  const updated = db
    .update(obligation)
    .set({
      fulfilledAt: by?.timestamp ?? null,
      fulfilledBy: by?.name ?? null,
      fulfilledNote: by?.note ?? null,
      version: row.version + 1,
    })
    .where(eq(obligation.id, row.id))
    .returning()
    .get();
  const entry =
    row.entryId && db.select().from(deadlineEntry).where(eq(deadlineEntry.id, row.entryId)).get();
  if (entry)
    db.update(deadlineEntry)
      .set({
        doneAt: by?.timestamp ?? null,
        doneBy: by?.name ?? null,
        version: entry.version + 1,
      })
      .where(eq(deadlineEntry.id, entry.id))
      .run();
  return updated;
};

/** A sent report fulfils its obligation, in the transaction that records the submission. */
export const fulfilBySending = (db: WriteDb, actor: Actor, id: string, timestamp: number) => {
  const row = db.select().from(obligation).where(eq(obligation.id, id)).get();
  if (!row) return;
  setFulfilled(db, row, { name: actor.name, timestamp, note: null });
  log(db, actor, timestamp, "pflicht_fulfilled", row.akteId, { title: row.title });
};

const change =
  (db: Db, now: () => number) =>
  <T extends object>(
    actorId: string,
    akteId: string,
    id: string,
    version: number,
    edit: (tx: WriteDb, row: Obligation, actor: Actor, timestamp: number) => T,
  ) =>
    write(db, actorId, (tx, actor) => {
      const row = findObligation(tx, akteId, id);
      if (!row) return { error: "not_found" as const };
      if (row.version !== version) return { error: "stale_version" as const };
      if (inDelivery(latestReport(tx, id))) return { error: "locked" as const };
      return edit(tx, row, actor, now());
    });

/** For a case that is already known to take obligations, inside the caller's transaction. */
export const insertObligation = (
  db: WriteDb,
  actor: Actor,
  timestamp: number,
  akteId: string,
  fields: Fields,
  accessName?: string,
) => {
  const row: Obligation = {
    ...fields,
    id: randomUUID(),
    akteId,
    entryId: null,
    fulfilledAt: null,
    fulfilledBy: null,
    fulfilledNote: null,
    version: 1,
  };
  const created = { ...row, entryId: syncEntry(db, null, row) };
  db.insert(obligation).values(created).run();
  log(db, actor, timestamp, "pflicht_created", akteId, {
    title: row.title,
    ...(accessName && { accessName }),
  });
  return created;
};

export const createObligation =
  (db: Db, now: () => number) =>
  (actorId: string, akteId: string, fields: Fields, accessName?: string) =>
    write(db, actorId, (tx, actor) => {
      const current = eligibleCase(tx, akteId);
      return "error" in current
        ? current
        : { obligation: insertObligation(tx, actor, now(), akteId, fields, accessName) };
    });

export const obligationService = (db: Db, now: () => number) => {
  const withObligation = change(db, now);
  return {
    create: createObligation(db, now),
    change: (
      actorId: string,
      akteId: string,
      id: string,
      { version, ...fields }: z.infer<typeof input.changeObligation>,
    ) =>
      withObligation(actorId, akteId, id, version, (tx, row, actor, timestamp) => {
        if (row.fulfilledAt !== null) return { error: "locked" as const };
        if (Object.entries(fields).every(([key, value]) => row[key as keyof Fields] === value))
          return { obligation: row };
        const next = { ...row, ...fields, version: version + 1 };
        const entryId = syncEntry(tx, row, next);
        const updated = tx
          .update(obligation)
          .set({ ...next, entryId })
          .where(eq(obligation.id, id))
          .returning()
          .get();
        if (entryId === null) removeEntry(tx, row.entryId);
        log(tx, actor, timestamp, "pflicht_updated", akteId, { title: updated.title });
        return { obligation: updated };
      }),
    fulfil: (
      actorId: string,
      akteId: string,
      id: string,
      { version, note }: z.infer<typeof input.fulfilObligation>,
    ) =>
      withObligation(actorId, akteId, id, version, (tx, row, actor, timestamp) => {
        if (row.fulfilledAt !== null) return { error: "locked" as const };
        const updated = setFulfilled(tx, row, { name: actor.name, timestamp, note });
        log(tx, actor, timestamp, "pflicht_fulfilled", akteId, { title: row.title, reason: note });
        return { obligation: updated };
      }),
    reopen: (actorId: string, akteId: string, id: string, version: number) =>
      withObligation(actorId, akteId, id, version, (tx, row, actor, timestamp) => {
        if (row.fulfilledAt === null || latestReport(tx, id)?.status === "sent")
          return { error: "locked" as const };
        const updated = setFulfilled(tx, row, null);
        log(tx, actor, timestamp, "pflicht_reopened", akteId, { title: row.title });
        return { obligation: updated };
      }),
    /** Approved versions are kept for good, so their obligation is, too. */
    remove: (actorId: string, akteId: string, id: string, version: number) =>
      withObligation(actorId, akteId, id, version, (tx, row, actor, timestamp) => {
        if (wasApproved(tx, id)) return { error: "locked" as const };
        tx.delete(report).where(eq(report.obligationId, id)).run();
        tx.delete(obligation).where(eq(obligation.id, id)).run();
        removeEntry(tx, row.entryId);
        log(tx, actor, timestamp, "pflicht_removed", akteId, { title: row.title });
        return { ok: true as const };
      }),
  };
};
