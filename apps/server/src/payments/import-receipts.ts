import { randomUUID } from "node:crypto";
import type { ListedReceipt } from "@zuwendung/foerderung";
import { and, eq, sql } from "drizzle-orm";
import { payment, receipt, receiptPayment } from "../db/payment-schema.ts";
import type { Tx } from "./common.ts";

const unused = sql`NOT EXISTS (
  SELECT 1 FROM ${receiptPayment} WHERE ${receiptPayment.receiptId} = ${receipt.id}
)`;

export const dropOrphanedReceipts = (tx: Tx) => {
  tx.delete(receipt).where(unused).run();
};

/** Receipts of bookings that keep their old state, because they are blocked or missing. */
const keptReceipts = (tx: Tx, year: number, imported: ReadonlySet<string>) =>
  new Set(
    tx
      .select({ paymentId: payment.id, sha256: receipt.sha256 })
      .from(receiptPayment)
      .innerJoin(payment, eq(payment.id, receiptPayment.paymentId))
      .innerJoin(receipt, eq(receipt.id, receiptPayment.receiptId))
      .where(eq(payment.year, year))
      .all()
      .flatMap((row) => (imported.has(row.paymentId) ? [] : [row.sha256])),
  );

/** Imported bookings lose the links the new list no longer has, or whose row cannot be stored. */
const dropListLinks = (
  tx: Tx,
  rows: ListedReceipt[],
  imported: ReadonlyMap<string, string>,
  blocked: ReadonlySet<string>,
) => {
  const waiting = new Set(
    rows
      .filter(({ bookings }) => bookings.some((number) => blocked.has(number)))
      .flatMap(({ bookings, sha256 }) =>
        bookings.map((number) => `${imported.get(number)} ${sha256}`),
      ),
  );
  const links = tx
    .select({
      paymentId: receiptPayment.paymentId,
      receiptId: receiptPayment.receiptId,
      sha256: receipt.sha256,
    })
    .from(receiptPayment)
    .innerJoin(receipt, eq(receipt.id, receiptPayment.receiptId))
    .where(eq(receiptPayment.source, "liste"))
    .all();
  const taken = new Set(imported.values());
  for (const { paymentId, receiptId, sha256 } of links)
    if (taken.has(paymentId) && !waiting.has(`${paymentId} ${sha256}`))
      tx.delete(receiptPayment)
        .where(
          and(eq(receiptPayment.paymentId, paymentId), eq(receiptPayment.receiptId, receiptId)),
        )
        .run();
};

/**
 * Only imported bookings take over the new list. A blocked or missing one keeps its old state, so
 * the details of its receipts stay as they were, even if the list moves them to another booking.
 * Shared metadata can identify a party from any associated booking, so a receipt is only stored
 * when all of its bookings are.
 */
export const replaceReceiptList = (
  tx: Tx,
  year: number,
  rows: ListedReceipt[],
  imported: ReadonlyMap<string, string>,
  blocked: ReadonlySet<string>,
) => {
  const kept = keptReceipts(tx, year, new Set(imported.values()));
  dropListLinks(tx, rows, imported, blocked);
  for (const { bookings, sha256, ...fields } of rows) {
    const ids = bookings.flatMap((number) => imported.get(number) ?? []);
    if (!ids.length || ids.length < bookings.length) continue;
    const metadata = { ...fields, year };
    const { id } = tx
      .insert(receipt)
      .values({ ...metadata, id: randomUUID(), sha256, source: "liste" })
      .onConflictDoUpdate({ target: receipt.sha256, set: kept.has(sha256) ? { sha256 } : metadata })
      .returning({ id: receipt.id })
      .get();
    for (const paymentId of ids) {
      tx.insert(receiptPayment)
        .values({ paymentId, receiptId: id, source: "liste" })
        .onConflictDoNothing()
        .run();
    }
  }
};
