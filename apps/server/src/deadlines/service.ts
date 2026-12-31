import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import type { z } from "zod";
import { caseAssignee, deadlineEntry } from "../db/deadline-schema.ts";
import type { Db } from "../db/open.ts";
import { akte } from "../db/schema.ts";
import { findActor, log } from "../protocol.ts";
import type * as input from "./input.ts";
import { assignmentFor, obligationOf, peopleFor, publicEntry } from "./read.ts";
import { recordShift } from "./shifts.ts";

type Entry = typeof deadlineEntry.$inferSelect;
type Fields = Omit<z.infer<typeof input.updateEntry>, "version">;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Actor = NonNullable<ReturnType<typeof findActor>>;

const validAssignee = (db: Tx, id: string | null) => id === null || Boolean(findActor(db, id));
const display = (db: Tx, entry: Entry) => ({
  entry: publicEntry(entry, peopleFor(db), obligationOf(db, entry.id)),
});

const linked = (db: Tx, entryId: string) => obligationOf(db, entryId) !== null;

const withEntry =
  (db: Db, now: () => number) =>
  <T>(
    actorId: string,
    akteId: string,
    entryId: string,
    version: number,
    write: (tx: Tx, entry: Entry, actor: Actor, timestamp: number) => T,
  ) =>
    db.transaction(
      (tx) => {
        const actor = findActor(tx, actorId);
        if (!actor) return { error: "unauthorized" as const };
        const row = tx.select().from(akte).where(eq(akte.id, akteId)).get();
        const entry = tx
          .select()
          .from(deadlineEntry)
          .where(and(eq(deadlineEntry.akteId, akteId), eq(deadlineEntry.id, entryId)))
          .get();
        if (!row || !entry) return { error: "not_found" as const };
        if (row.status === "verworfen") return { error: "locked" as const };
        if (entry.version !== version) return { error: "stale_version" as const };
        return write(tx, entry, actor, now());
      },
      { behavior: "immediate" },
    );

export const caseAssignment =
  (db: Db, now: () => number) =>
  (actorId: string, akteId: string, { version, assigneeId }: z.infer<typeof input.assignment>) =>
    db.transaction(
      (tx) => {
        const actor = findActor(tx, actorId);
        if (!actor) return { error: "unauthorized" as const };
        const current = tx.select().from(akte).where(eq(akte.id, akteId)).get();
        if (!current) return { error: "not_found" as const };
        if (current.version !== version) return { error: "stale_version" as const };
        if (!validAssignee(tx, assigneeId)) return { error: "invalid_input" as const };
        if ((assignmentFor(tx, akteId)?.id ?? null) === assigneeId) return { row: current };
        tx.insert(caseAssignee)
          .values({ akteId, assigneeId })
          .onConflictDoUpdate({ target: caseAssignee.akteId, set: { assigneeId } })
          .run();
        const row = tx
          .update(akte)
          .set({ version: version + 1 })
          .where(eq(akte.id, akteId))
          .returning()
          .get();
        log(tx, actor, now(), "akte_assigned", akteId);
        return { row };
      },
      { behavior: "immediate" },
    );

export const clearAssignments = (tx: Tx, actor: Actor, userId: string, timestamp: number) => {
  const cases = tx
    .update(caseAssignee)
    .set({ assigneeId: null })
    .where(eq(caseAssignee.assigneeId, userId))
    .returning({ id: caseAssignee.akteId })
    .all();
  for (const { id } of cases) {
    tx.update(akte)
      .set({ version: sql`${akte.version} + 1` })
      .where(eq(akte.id, id))
      .run();
    log(tx, actor, timestamp, "akte_assigned", id);
  }
  const entries = tx
    .update(deadlineEntry)
    .set({ assigneeId: null, version: sql`${deadlineEntry.version} + 1` })
    .where(eq(deadlineEntry.assigneeId, userId))
    .returning({ akteId: deadlineEntry.akteId, title: deadlineEntry.title })
    .all();
  for (const { akteId, title } of entries)
    log(tx, actor, timestamp, "frist_updated", akteId, { title });
};

export const createDeadline =
  (db: Db, now: () => number) =>
  (
    actorId: string,
    akteId: string,
    fields: z.infer<typeof input.createEntry>,
    accessName?: string,
  ) =>
    db.transaction(
      (tx) => {
        const actor = findActor(tx, actorId);
        if (!actor) return { error: "unauthorized" as const };
        const row = tx.select({ status: akte.status }).from(akte).where(eq(akte.id, akteId)).get();
        if (!row) return { error: "not_found" as const };
        if (row.status === "verworfen") return { error: "locked" as const };
        if ((!fields.due && fields.kind === "frist") || !validAssignee(tx, fields.assigneeId))
          return { error: "invalid_input" as const };
        const entry = tx
          .insert(deadlineEntry)
          .values({ ...fields, akteId, id: randomUUID() })
          .returning()
          .get();
        log(tx, actor, now(), "frist_created", akteId, {
          title: entry.title,
          ...(accessName && { accessName }),
        });
        return display(tx, entry);
      },
      { behavior: "immediate" },
    );

export const changeDeadline =
  (db: Db, now: () => number) =>
  (
    actorId: string,
    akteId: string,
    entryId: string,
    { version, ...fields }: Fields & { version: number },
    accessName?: string,
  ) =>
    withEntry(db, now)(actorId, akteId, entryId, version, (tx, current, actor, timestamp) => {
      if (current.doneAt !== null) return { error: "locked" as const };
      if ((!fields.due && current.kind === "frist") || !validAssignee(tx, fields.assigneeId))
        return { error: "invalid_input" as const };
      if (Object.entries(fields).every(([key, value]) => current[key as keyof Fields] === value))
        return display(tx, current);
      if ((fields.title !== current.title || fields.due !== current.due) && linked(tx, entryId))
        return { error: "locked" as const };
      const entry = tx
        .update(deadlineEntry)
        .set({ ...fields, version: version + 1 })
        .where(eq(deadlineEntry.id, entryId))
        .returning()
        .get();
      recordShift(tx, {
        key: entryId,
        akteId,
        kind: entry.kind,
        title: entry.title,
        oldDue: current.due,
        newDue: entry.due,
        assigneeId: entry.assigneeId,
      });
      log(tx, actor, timestamp, "frist_updated", akteId, {
        title: entry.title,
        ...(accessName && { accessName }),
      });
      return display(tx, entry);
    });

export const toggleDeadline =
  (db: Db, now: () => number) =>
  (
    actorId: string,
    akteId: string,
    entryId: string,
    { version, done }: z.infer<typeof input.toggleEntry>,
  ) =>
    withEntry(db, now)(actorId, akteId, entryId, version, (tx, current, actor, timestamp) => {
      if ((current.doneAt !== null) === done) return display(tx, current);
      if (linked(tx, entryId)) return { error: "locked" as const };
      const entry = tx
        .update(deadlineEntry)
        .set({
          doneAt: done ? timestamp : null,
          doneBy: done ? actor.name : null,
          version: version + 1,
        })
        .where(eq(deadlineEntry.id, entryId))
        .returning()
        .get();
      log(tx, actor, timestamp, done ? "frist_done" : "frist_reopened", akteId, {
        title: entry.title,
      });
      return display(tx, entry);
    });

export const removeDeadline =
  (db: Db, now: () => number) =>
  (actorId: string, akteId: string, entryId: string, version: number) =>
    withEntry(db, now)(actorId, akteId, entryId, version, (tx, entry, actor, timestamp) => {
      if (entry.doneAt !== null || linked(tx, entryId)) return { error: "locked" as const };
      tx.delete(deadlineEntry).where(eq(deadlineEntry.id, entryId)).run();
      log(tx, actor, timestamp, "frist_removed", akteId, { title: entry.title });
      return { ok: true as const };
    });
