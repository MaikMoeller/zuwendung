import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import type { z } from "zod";
import type { Db } from "../db/open.ts";
import { allocation, grantPlanItem, payment } from "../db/payment-schema.ts";
import { log } from "../protocol.ts";
import { eligibleCase, type ReadDb, write } from "./common.ts";
import type { changeAllocation, confirm, propose } from "./input.ts";

const findItem = (db: ReadDb, akteId: string, itemId: string) =>
  db
    .select({ id: grantPlanItem.id })
    .from(grantPlanItem)
    .where(and(eq(grantPlanItem.akteId, akteId), eq(grantPlanItem.id, itemId)))
    .get();

const findPayment = (db: ReadDb, id: string) =>
  db.select().from(payment).where(eq(payment.id, id)).get();

/** Names the booking in the history of the case, without its payee. */
const named = (expense?: { number: string; year: number }) =>
  expense ? { title: `${expense.number} (${expense.year})` } : {};

export const readAllocations = (db: ReadDb, akteId: string) => {
  const current = eligibleCase(db, akteId);
  if ("error" in current) return current;
  const rows = db
    .select()
    .from(allocation)
    .where(eq(allocation.akteId, akteId))
    .orderBy(allocation.id)
    .all();
  return { allocations: rows };
};

export const proposeAllocation = (
  db: Db,
  now: () => number,
  actorId: string,
  akteId: string,
  input: z.infer<typeof propose>,
  accessName?: string,
) =>
  write(db, actorId, (tx, actor) => {
    const current = eligibleCase(tx, akteId);
    if ("error" in current) return current;
    const expense = findPayment(tx, input.paymentId);
    if (!expense) return { error: "not_found" as const };
    if (expense.role !== "ausgabe") return { error: "expense_required" as const };
    if (expense.missing) return { error: "payment_missing" as const };
    if (!findItem(tx, akteId, input.itemId)) return { error: "not_found" as const };
    const id = randomUUID();
    const row = tx
      .insert(allocation)
      .values({
        ...input,
        id,
        akteId,
        state: "vorschlag",
        createdBy: actor.id,
        accessName,
      })
      .returning()
      .get();
    log(tx, actor, now(), "allocation_proposed", akteId, {
      ...named(expense),
      ...(accessName ? { accessName } : {}),
    });
    return { allocation: row };
  });

type Edit =
  | { kind: "confirm"; value: z.infer<typeof confirm> }
  | { kind: "change"; value: z.infer<typeof changeAllocation> }
  | { kind: "remove"; value: { version: number } };

export const editAllocation = (
  db: Db,
  now: () => number,
  actorId: string,
  akteId: string,
  id: string,
  edit: Edit,
) =>
  write(db, actorId, (tx, actor) => {
    const current = eligibleCase(tx, akteId);
    if ("error" in current) return current;
    const existing = tx
      .select()
      .from(allocation)
      .where(and(eq(allocation.id, id), eq(allocation.akteId, akteId)))
      .get();
    if (!existing) return { error: "not_found" as const };
    if (existing.version !== edit.value.version) return { error: "stale_version" as const };
    const expense = findPayment(tx, existing.paymentId);
    if (edit.kind === "remove") {
      tx.delete(allocation).where(eq(allocation.id, id)).run();
      log(tx, actor, now(), "allocation_removed", akteId, named(expense));
      return { ok: true };
    }
    if (edit.kind === "confirm" && existing.state !== "vorschlag")
      return { error: "locked" as const };
    if (edit.kind === "confirm" && expense?.missing) return { error: "payment_missing" as const };
    const values = edit.kind === "confirm" ? edit.value.correction : edit.value;
    if (values && !findItem(tx, akteId, values.itemId)) return { error: "not_found" as const };
    const state = edit.kind === "confirm" ? "bestaetigt" : existing.state;
    const row = tx
      .update(allocation)
      .set({
        ...values,
        state,
        version: existing.version + 1,
      })
      .where(eq(allocation.id, id))
      .returning()
      .get();
    log(
      tx,
      actor,
      now(),
      edit.kind === "confirm" ? "allocation_confirmed" : "allocation_updated",
      akteId,
      named(expense),
    );
    return { allocation: row };
  });
