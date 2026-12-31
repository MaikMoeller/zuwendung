import { randomUUID } from "node:crypto";
import type { ListedReceipt } from "@zuwendung/foerderung";
import { and, eq, notInArray, sql } from "drizzle-orm";
import { receipt, receiptPayment } from "../db/payment-schema.ts";
import type { Tx } from "./common.ts";

const unused = sql`NOT EXISTS (
  SELECT 1 FROM ${receiptPayment} WHERE ${receiptPayment.receiptId} = ${receipt.id}
)`;

export const dropOrphanedReceipts = (tx: Tx) => {
  tx.delete(receipt).where(unused).run();
};

/**
 * Only imported bookings take over the new list. A blocked one keeps its old state, so receipts
 * that touch it stay exactly as they were. Shared metadata can identify a party from any
 * associated booking, so a receipt is only stored when all of its bookings are.
 */
export const replaceReceiptList = (
  tx: Tx,
  year: number,
  rows: ListedReceipt[],
  imported: ReadonlyMap<string, string>,
  blocked: ReadonlySet<string>,
) => {
  const touched = new Set(
    rows.flatMap(({ bookings, sha256 }) =>
      bookings.some((number) => blocked.has(number)) ? [sha256] : [],
    ),
  );
  const held = tx
    .select({ id: receipt.id, sha256: receipt.sha256 })
    .from(receipt)
    .all()
    .flatMap(({ id, sha256 }) => (touched.has(sha256) ? [id] : []));
  for (const paymentId of imported.values())
    tx.delete(receiptPayment)
      .where(
        and(
          eq(receiptPayment.source, "liste"),
          eq(receiptPayment.paymentId, paymentId),
          notInArray(receiptPayment.receiptId, held),
        ),
      )
      .run();
  for (const { bookings, sha256, ...fields } of rows) {
    const ids = bookings.flatMap((number) => imported.get(number) ?? []);
    if (!ids.length || ids.length < bookings.length) continue;
    const metadata = { ...fields, year };
    const { id } = tx
      .insert(receipt)
      .values({ ...metadata, id: randomUUID(), sha256, source: "liste" })
      .onConflictDoUpdate({ target: receipt.sha256, set: metadata })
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
