import { type Booking, parseBookings, parseReceiptList } from "@zuwendung/foerderung";
import {
  allocation,
  payment,
  paymentUsage,
  receipt,
  receiptPayment,
} from "../db/payment-schema.ts";
import { akte } from "../db/schema.ts";
import type { ReadDb } from "./common.ts";
import { sha256 } from "./receipts.ts";

export type ImportFiles = { bookings: Uint8Array; receipts?: Uint8Array };
export type Payment = typeof payment.$inferSelect;
export type PaymentFields = Pick<
  Payment,
  | "date"
  | "role"
  | "amountCents"
  | "name"
  | "purpose"
  | "account"
  | "checked"
  | "hint"
  | "akteId"
  | "refundOf"
>;
export type IncomeLink = Pick<PaymentFields, "akteId" | "refundOf"> & {
  role: Exclude<Payment["role"], "ausgabe">;
};

export const parseImport = (files: ImportFiles) => {
  const bookings = parseBookings(files.bookings);
  if ("error" in bookings) return { ...bookings, file: "bookings" as const };
  const receipts = files.receipts
    ? parseReceiptList(files.receipts, bookings.year, bookings.numbers)
    : null;
  if (receipts && "error" in receipts) return { ...receipts, file: "receipts" as const };
  return { ...bookings, receipts: receipts?.receipts };
};
export type ImportData = Exclude<ReturnType<typeof parseImport>, { error: string }>;

export const readImportState = (db: ReadDb, files: ImportFiles) => {
  const payments = db.select().from(payment).orderBy(payment.id).all();
  const usages = db.select().from(paymentUsage).orderBy(paymentUsage.paymentId).all();
  const allocations = db
    .select({
      id: allocation.id,
      paymentId: allocation.paymentId,
      version: allocation.version,
    })
    .from(allocation)
    .orderBy(allocation.id)
    .all();
  const cases = db.select({ id: akte.id, status: akte.status }).from(akte).orderBy(akte.id).all();
  const links = db
    .select()
    .from(receiptPayment)
    .orderBy(receiptPayment.paymentId, receiptPayment.receiptId)
    .all();
  const receipts = db
    .select({
      id: receipt.id,
      sha256: receipt.sha256,
      year: receipt.year,
      listName: receipt.listName,
      date: receipt.date,
      kind: receipt.kind,
      issuer: receipt.issuer,
      number: receipt.number,
      amountCents: receipt.amountCents,
      match: receipt.match,
      hint: receipt.hint,
      file: receipt.fileName,
      type: receipt.fileType,
    })
    .from(receipt)
    .orderBy(receipt.id)
    .all();
  const checksum = sha256(
    JSON.stringify([
      sha256(files.bookings),
      files.receipts ? sha256(files.receipts) : null,
      payments.map(({ id, version }) => [id, version]),
      usages,
      allocations,
      cases,
      links,
      receipts,
    ]),
  );
  const allocated = new Set(allocations.map((row) => row.paymentId));
  const dependencies = new Set(payments.flatMap((row) => (row.refundOf ? [row.refundOf] : [])));
  for (const row of links) if (row.source === "hand") dependencies.add(row.paymentId);
  return {
    checksum,
    payments,
    usages: new Map(usages.map((row) => [row.paymentId, row])),
    allocated,
    dependencies,
  };
};
export type ImportState = ReturnType<typeof readImportState>;

export const yearPayments = (state: ImportState, year: number) =>
  new Map(state.payments.filter((row) => row.year === year).map((row) => [row.number, row]));

export const isProtected = (state: ImportState, row: Payment) =>
  row.role !== "ausgabe" || state.allocated.has(row.id);

export const keepMissing = (state: ImportState, row: Payment) =>
  isProtected(state, row) || state.dependencies.has(row.id);

export const storedFields = (row: Booking, income?: IncomeLink): PaymentFields => ({
  date: row.date,
  amountCents: Math.abs(row.amountCents),
  role: income?.role ?? "ausgabe",
  // Unstructured income fields may identify donors, including after reclassification.
  name: income ? "" : row.name,
  purpose: income ? "" : row.purpose,
  account: income ? "" : row.account,
  hint: income ? "" : row.hint,
  checked: row.checked,
  akteId: income?.akteId ?? null,
  refundOf: income?.refundOf ?? null,
});

export const currentIncome = (row?: Payment): IncomeLink | undefined =>
  row && row.role !== "ausgabe"
    ? { role: row.role, akteId: row.akteId, refundOf: row.refundOf }
    : undefined;

export const differs = (row: Payment, fields: PaymentFields) =>
  Object.entries(fields).some(([key, value]) => row[key as keyof PaymentFields] !== value);

const previewBlock = (state: ImportState, row: Payment, fields: PaymentFields, income: boolean) => {
  if (income && fields.role === "ausgabe" && keepMissing(state, row))
    return "income_selection_required" as const;
  const expense = state.usages.get(row.id);
  if (
    expense &&
    fields.role === "ausgabe" &&
    expense.paidCents + (fields.amountCents - row.amountCents) <
      Math.max(expense.fundedCents, expense.projectCents)
  )
    return "exceeds_payment" as const;
  const refund = row.refundOf && state.usages.get(row.refundOf);
  if (
    refund &&
    refund.paidCents + (row.amountCents - fields.amountCents) <
      Math.max(refund.fundedCents, refund.projectCents)
  )
    return "exceeds_payment" as const;
  return null;
};

export const previewImport = (data: ImportData, state: ImportState) => {
  const previous = yearPayments(state, data.year);
  const numbers = new Set(data.bookings.map((row) => row.number));
  const rows = data.bookings.map((row) => {
    const current = previous.get(row.number);
    const income = row.amountCents > 0;
    const link = income ? currentIncome(current) : undefined;
    const fields = storedFields(row, link);
    const changed = current && ((income && !link) || differs(current, fields));
    return {
      ...row,
      id: current?.id ?? null,
      role: link ?? null,
      state: current ? (changed ? "changed" : "unchanged") : "new",
      requiresConfirmation: Boolean(changed && current && isProtected(state, current)),
      blocked: current && changed ? previewBlock(state, current, fields, income) : null,
    };
  });
  const missing = [...previous.values()]
    .filter((row) => !numbers.has(row.number))
    .map((row) => ({
      number: row.number,
      id: row.id,
      kept: keepMissing(state, row),
    }));
  return { checksum: state.checksum, year: data.year, skipped: data.skipped, rows, missing };
};
