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

export const replaceReceiptList = (
  tx: Tx,
  year: number,
  rows: ListedReceipt[],
  imported: ReadonlyMap<string, string>,
) => {
  tx.delete(receiptPayment)
    .where(
      and(
        eq(receiptPayment.source, "liste"),
        sql`EXISTS (
    SELECT 1 FROM ${payment}
    WHERE ${payment.id} = ${receiptPayment.paymentId} AND ${payment.year} = ${year}
  )`,
      ),
    )
    .run();
  for (const { bookings, sha256, ...fields } of rows) {
    const ids = bookings.flatMap((number) => {
      const id = imported.get(number);
      return id ? [id] : [];
    });
    if (!ids.length) continue;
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
