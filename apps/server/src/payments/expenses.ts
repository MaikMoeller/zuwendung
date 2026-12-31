import { and, desc, eq, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Db } from "../db/open.ts";
import {
  allocation,
  payment,
  paymentUsage,
  receipt,
  receiptPayment,
} from "../db/payment-schema.ts";
import { log } from "../protocol.ts";
import { type ReadDb, write } from "./common.ts";
import type { expenseFilters, withoutReceipt } from "./input.ts";
import { receiptDetails } from "./receipts.ts";

const documented = sql<boolean>`(${payment.noReceiptReason} IS NOT NULL OR EXISTS (
  SELECT 1 FROM ${receiptPayment} JOIN ${receipt} ON ${receipt.id} = ${receiptPayment.receiptId}
  WHERE ${receiptPayment.paymentId} = ${payment.id} AND ${receipt.content} IS NOT NULL
    AND ${receipt.match} IS NOT 'Beilage'
))`.mapWith(Boolean);

const confirmed = sql<boolean>`EXISTS (
  SELECT 1 FROM ${allocation} WHERE ${allocation.paymentId} = ${payment.id}
    AND ${allocation.state} = 'bestaetigt'
)`.mapWith(Boolean);

export const readExpenses = (db: ReadDb, filters: z.infer<typeof expenseFilters>) => {
  const caseProject = filters.akteId
    ? sql<number>`coalesce((SELECT sum(${allocation.projectCents}) FROM ${allocation}
      WHERE ${allocation.paymentId} = ${payment.id} AND ${allocation.state} = 'bestaetigt'
        AND ${allocation.akteId} = ${filters.akteId}), 0)`
    : sql<number>`0`;
  const expenses = db
    .select({
      payment,
      paidCents: paymentUsage.paidCents,
      availableCents: sql<number>`${paymentUsage.paidCents} - ${paymentUsage.fundedCents}`,
      availableProjectCents: sql<number>`${paymentUsage.paidCents} - ${caseProject}`,
      documented,
      allocated: confirmed,
    })
    .from(payment)
    .innerJoin(paymentUsage, eq(paymentUsage.paymentId, payment.id))
    .where(
      and(
        filters.year === undefined ? undefined : eq(payment.year, filters.year),
        filters.unallocated === "true" ? sql`NOT ${confirmed}` : undefined,
        filters.withoutReceipt === "true" ? sql`NOT ${documented}` : undefined,
      ),
    )
    .orderBy(desc(payment.date), payment.number)
    .all()
    .map(({ payment, ...summary }) => ({ ...payment, ...summary }));
  const query = filters.q?.toLowerCase();
  return {
    expenses: query
      ? expenses.filter((row) =>
          [row.name, row.purpose, row.number, row.account].join(" ").toLowerCase().includes(query),
        )
      : expenses,
  };
};

export const readExpense = (db: ReadDb, id: string) => {
  const row = db
    .select({
      payment,
      documented,
      usage: {
        paidCents: paymentUsage.paidCents,
        fundedCents: paymentUsage.fundedCents,
        projectCents: paymentUsage.projectCents,
      },
    })
    .from(payment)
    .innerJoin(paymentUsage, eq(paymentUsage.paymentId, payment.id))
    .where(eq(payment.id, id))
    .get();
  if (!row) return { error: "not_found" as const };
  const refunds = db
    .select()
    .from(payment)
    .where(eq(payment.refundOf, id))
    .orderBy(payment.date, payment.number)
    .all();
  const allocations = db
    .select()
    .from(allocation)
    .where(eq(allocation.paymentId, id))
    .orderBy(allocation.id)
    .all();
  return { ...row, refunds, allocations, receipts: receiptDetails(db, id) };
};

export const explainReceipt = (
  db: Db,
  now: () => number,
  actorId: string,
  id: string,
  input: z.infer<typeof withoutReceipt>,
) =>
  write(db, actorId, (tx, actor) => {
    const row = tx.select().from(payment).where(eq(payment.id, id)).get();
    if (row?.role !== "ausgabe") return { error: "not_found" as const };
    if (row.version !== input.version) return { error: "stale_version" as const };
    tx.update(payment)
      .set({
        noReceiptReason: input.reason,
        noReceiptBy: input.reason ? actor.name : null,
        version: row.version + 1,
      })
      .where(eq(payment.id, id))
      .run();
    log(tx, actor, now(), "payment_receipt_reason_updated", id);
    return readExpense(tx, id);
  });
