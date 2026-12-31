import { createHash, randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import type { z } from "zod";
import type { inspectFile } from "../application/file.ts";
import type { Db } from "../db/open.ts";
import { payment, receipt, receiptPayment } from "../db/payment-schema.ts";
import { log } from "../protocol.ts";
import { type ReadDb, type Tx, write } from "./common.ts";
import type { uploadLinks } from "./input.ts";

export const receiptTypes = new Set(["application/pdf", "image/jpeg", "image/png"]);
type File = NonNullable<ReturnType<typeof inspectFile>>;

export const sha256 = (bytes: Uint8Array | string) =>
  createHash("sha256").update(bytes).digest("hex");

const fields = {
  id: receipt.id,
  sha256: receipt.sha256,
  listName: receipt.listName,
  date: receipt.date,
  kind: receipt.kind,
  issuer: receipt.issuer,
  number: receipt.number,
  amountCents: receipt.amountCents,
  match: receipt.match,
  hint: receipt.hint,
  name: receipt.fileName,
  type: receipt.fileType,
  size: sql<number | null>`length(${receipt.content})`,
};

export const receiptDetails = (db: ReadDb, id: string) =>
  db
    .select({ ...fields, source: receiptPayment.source })
    .from(receiptPayment)
    .innerJoin(receipt, eq(receipt.id, receiptPayment.receiptId))
    .where(eq(receiptPayment.paymentId, id))
    .orderBy(receipt.date, receipt.id)
    .all();

export const receiptFile = (db: ReadDb, id: string) => {
  const file = db
    .select({ name: receipt.fileName, type: receipt.fileType, content: receipt.content })
    .from(receipt)
    .where(eq(receipt.id, id))
    .get();
  return file?.name && file.type && file.content
    ? { name: file.name, type: file.type, content: file.content }
    : null;
};

const attach = (tx: Tx, receiptId: string, paymentId: string) =>
  tx
    .insert(receiptPayment)
    .values({ receiptId, paymentId, source: "hand" })
    .onConflictDoUpdate({
      target: [receiptPayment.receiptId, receiptPayment.paymentId],
      set: { source: "hand" },
    })
    .run();

const fileValues = (file: File) => ({
  fileName: file.name,
  fileType: file.type,
  content: file.content,
});

export const uploadReceipts = (
  db: Db,
  now: () => number,
  actorId: string,
  files: File[],
  links: z.infer<typeof uploadLinks>,
) => {
  const byHash = new Map(files.map((file) => [sha256(file.content), file]));
  if (links.some((link) => !byHash.has(link.sha256))) return { error: "invalid_input" as const };
  return write(db, actorId, (tx, actor) => {
    for (const id of new Set(links.map((link) => link.paymentId))) {
      if (!tx.select({ id: payment.id }).from(payment).where(eq(payment.id, id)).get())
        return { error: "not_found" as const };
    }
    const uploaded = [];
    const unknown: string[] = [];
    const manual = new Map<string, string[]>();
    for (const link of links) {
      const current = manual.get(link.sha256) ?? [];
      current.push(link.paymentId);
      manual.set(link.sha256, current);
    }
    for (const [hash, file] of byHash) {
      const current = tx.select(fields).from(receipt).where(eq(receipt.sha256, hash)).get();
      const targets = manual.get(hash) ?? [];
      if (!current && !targets.length) {
        unknown.push(hash);
        continue;
      }
      const id = current?.id ?? randomUUID();
      if (!current)
        tx.insert(receipt)
          .values({ id, sha256: hash, source: "hand", ...fileValues(file) })
          .run();
      else if (!current.name)
        tx.update(receipt).set(fileValues(file)).where(eq(receipt.id, id)).run();
      for (const target of new Set(targets)) {
        attach(tx, id, target);
        log(tx, actor, now(), "receipt_linked", target);
      }
      if (!current?.name) log(tx, actor, now(), "receipt_uploaded", id);
      uploaded.push(tx.select(fields).from(receipt).where(eq(receipt.id, id)).get());
    }
    return { receipts: uploaded, unknown };
  });
};

export const editReceiptLink = (
  db: Db,
  now: () => number,
  actorId: string,
  id: string,
  receiptId: string,
  version: number,
  remove: boolean,
) =>
  write(db, actorId, (tx, actor) => {
    const target = tx.select().from(payment).where(eq(payment.id, id)).get();
    const document = tx.select(fields).from(receipt).where(eq(receipt.id, receiptId)).get();
    if (!target || !document) return { error: "not_found" as const };
    if (target.version !== version) return { error: "stale_version" as const };
    if (remove) {
      const deleted = tx
        .delete(receiptPayment)
        .where(and(eq(receiptPayment.receiptId, receiptId), eq(receiptPayment.paymentId, id)))
        .returning({ id: receiptPayment.receiptId })
        .get();
      if (!deleted) return { error: "not_found" as const };
      if (!tx.select().from(receiptPayment).where(eq(receiptPayment.receiptId, receiptId)).get())
        tx.delete(receipt).where(eq(receipt.id, receiptId)).run();
    } else attach(tx, receiptId, id);
    tx.update(payment)
      .set({ version: version + 1 })
      .where(eq(payment.id, id))
      .run();
    log(tx, actor, now(), remove ? "receipt_unlinked" : "receipt_linked", id);
    return { version: version + 1, receipts: receiptDetails(tx, id) };
  });
