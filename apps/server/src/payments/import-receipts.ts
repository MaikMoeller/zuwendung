import { randomUUID } from "node:crypto";
import type { ListedReceipt } from "@zuwendung/foerderung";
import { and, eq, isNull, or, sql } from "drizzle-orm";
import { payment, receipt, receiptPayment } from "../db/payment-schema.ts";
import type { Tx } from "./common.ts";

const unused = sql`NOT EXISTS (
  SELECT 1 FROM ${receiptPayment} WHERE ${receiptPayment.receiptId} = ${receipt.id}
)`;

export const dropOrphanedReceipts = (tx: Tx) => {
  tx.delete(receipt).where(unused).run();
};

/**
 * Receipts whose details still belong to a booking outside this import: it is blocked or missing,
 * or in another year whose list, or a person, brought the receipt. Maps the hash to the match.
 */
const keptReceipts = (tx: Tx, year: number, imported: ReadonlySet<string>) =>
  new Map(
    tx
      .select({ paymentId: payment.id, sha256: receipt.sha256, match: receipt.match })
      .from(receiptPayment)
      .innerJoin(payment, eq(payment.id, receiptPayment.paymentId))
      .innerJoin(receipt, eq(receipt.id, receiptPayment.receiptId))
      .where(or(eq(payment.year, year), eq(payment.year, receipt.year), isNull(receipt.year)))
      .all()
      .flatMap((row) => (imported.has(row.paymentId) ? [] : [[row.sha256, row.match] as const])),
  );

/** The pairs of booking number and receipt hash stored for a year. */
const linkedNumbers = (tx: Tx, year: number) =>
  new Set(
    tx
      .select({ number: payment.number, sha256: receipt.sha256 })
      .from(receiptPayment)
      .innerJoin(payment, eq(payment.id, receiptPayment.paymentId))
      .innerJoin(receipt, eq(receipt.id, receiptPayment.receiptId))
      .where(eq(payment.year, year))
      .all()
      .map(({ number, sha256 }) => `${number} ${sha256}`),
  );

/**
 * Imported bookings lose the links the new list no longer has. While a row waits for a blocked
 * booking, its old links stay, and all of them until that booking has the receipt itself.
 */
const dropListLinks = (
  tx: Tx,
  year: number,
  rows: ListedReceipt[],
  imported: ReadonlyMap<string, string>,
  blocked: ReadonlySet<string>,
) => {
  const linked = linkedNumbers(tx, year);
  const rowsWaiting = rows.filter(({ bookings }) => bookings.some((nr) => blocked.has(nr)));
  const moving = new Set(
    rowsWaiting.flatMap(({ bookings, sha256 }) =>
      bookings.some((nr) => blocked.has(nr) && !linked.has(`${nr} ${sha256}`)) ? [sha256] : [],
    ),
  );
  const waiting = new Set(
    rowsWaiting.flatMap(({ bookings, sha256 }) =>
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
    if (taken.has(paymentId) && !moving.has(sha256) && !waiting.has(`${paymentId} ${sha256}`))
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
 * when all of its bookings are. A mere enclosure does not become evidence through the old details,
 * so it is not linked until they can change.
 */
export const replaceReceiptList = (
  tx: Tx,
  year: number,
  rows: ListedReceipt[],
  imported: ReadonlyMap<string, string>,
  blocked: ReadonlySet<string>,
) => {
  const kept = keptReceipts(tx, year, new Set(imported.values()));
  dropListLinks(tx, year, rows, imported, blocked);
  for (const { bookings, sha256, ...fields } of rows) {
    const ids = bookings.flatMap((number) => imported.get(number) ?? []);
    if (!ids.length || ids.length < bookings.length) continue;
    if (fields.match === "Beilage" && kept.has(sha256) && kept.get(sha256) !== "Beilage") continue;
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
