import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { Db } from "../db/open.ts";
import { payment } from "../db/payment-schema.ts";
import { log } from "../protocol.ts";
import { eligibleCase, paymentFailure, type Tx, write } from "./common.ts";
import { dropOrphanedReceipts, replaceReceiptList } from "./import-receipts.ts";
import {
  currentIncome,
  differs,
  type ImportData,
  type ImportFiles,
  type ImportState,
  type IncomeLink,
  isProtected,
  keepMissing,
  type Payment,
  type PaymentFields,
  parseImport,
  previewImport,
  readImportState,
  storedFields,
  yearPayments,
} from "./import-state.ts";
import type { ImportSelection } from "./input.ts";

type Change = { id: string; number: string; fields: PaymentFields; previous?: Payment };

const selectIncome = (
  tx: Tx,
  input: ImportSelection,
  data: ImportData,
  state: ImportState,
  ids: ReadonlyMap<string, string>,
) => {
  const links = new Map<string, IncomeLink>();
  const bookings = new Map(data.bookings.map((row) => [row.number, row]));
  const payments = new Map(state.payments.map((row) => [row.id, row]));
  for (const option of input.income) {
    if ((bookings.get(option.number)?.amountCents ?? 0) <= 0 || links.has(option.number))
      return { error: "invalid_selection" as const };
    if (option.role === "foerderung") {
      const current = eligibleCase(tx, option.akteId);
      if ("error" in current) return current;
      links.set(option.number, { role: option.role, akteId: option.akteId, refundOf: null });
    } else {
      const refundOf = "paymentId" in option ? option.paymentId : ids.get(option.expenseNumber);
      const old = refundOf && payments.get(refundOf);
      const expenseNumber =
        "expenseNumber" in option ? option.expenseNumber : old ? old.number : "";
      const inFile = !old || old.year === data.year;
      const incoming = inFile ? bookings.get(expenseNumber) : undefined;
      // The target may be a new expense in the same file.
      const expense = old ? old.role === "ausgabe" : Boolean(incoming && incoming.amountCents < 0);
      if (
        !refundOf ||
        !expense ||
        (incoming && incoming.amountCents > 0) ||
        refundOf === ids.get(option.number)
      )
        return { error: "expense_required" as const };
      links.set(option.number, { role: option.role, akteId: null, refundOf });
    }
  }
  return { links };
};

const changeOrder = ({ previous, fields }: Change) => {
  if (
    previous?.refundOf &&
    fields.refundOf === previous.refundOf &&
    fields.amountCents < previous.amountCents
  )
    return 0;
  return fields.role === "ausgabe" ? 1 : 2;
};

const saveChange = (tx: Tx, change: Change, year: number) => {
  const { previous, id, fields, number } = change;
  if (!previous) {
    tx.insert(payment)
      .values({ ...fields, id, year, number })
      .run();
    return null;
  }
  try {
    tx.update(payment)
      .set({
        ...fields,
        missing: false,
        version: previous.version + 1,
        noReceiptReason: fields.role === "ausgabe" ? previous.noReceiptReason : null,
        noReceiptBy: fields.role === "ausgabe" ? previous.noReceiptBy : null,
      })
      .where(eq(payment.id, id))
      .run();
    return null;
  } catch (error) {
    const failure = paymentFailure(error);
    if (!failure) throw error;
    return failure.error;
  }
};

const missingPayment = (
  tx: Tx,
  state: ImportState,
  row: Payment,
  newRefunds: ReadonlySet<string>,
) => {
  if (!keepMissing(state, row) && !newRefunds.has(row.id))
    tx.delete(payment).where(eq(payment.id, row.id)).run();
  else if (!row.missing)
    tx.update(payment)
      .set({ missing: true, version: row.version + 1 })
      .where(eq(payment.id, row.id))
      .run();
};

const reconcile = (tx: Tx, data: ImportData, state: ImportState, input: ImportSelection) => {
  const previous = yearPayments(state, data.year);
  const ids = new Map(
    data.bookings.map((row) => [row.number, previous.get(row.number)?.id ?? randomUUID()]),
  );
  const selected = selectIncome(tx, input, data, state, ids);
  if ("error" in selected) return selected;
  const confirmed = new Set(input.confirmed);
  if (
    confirmed.size !== input.confirmed.length ||
    [...confirmed].some((nr) => !previous.has(nr) || !ids.has(nr))
  )
    return { error: "invalid_selection" as const };
  const imported = new Map<string, string>();
  const newRefunds = new Set(
    [...selected.links.values()].flatMap((record) => (record.refundOf ? [record.refundOf] : [])),
  );
  const blocked: { number: string; reason: string }[] = [];
  const changes: Change[] = [];
  for (const booking of data.bookings) {
    const { number } = booking;
    const id = ids.get(number);
    if (!id) continue;
    const row = previous.get(number);
    previous.delete(number);
    const income = booking.amountCents > 0;
    const link = income ? (selected.links.get(number) ?? currentIncome(row)) : undefined;
    if (income && !link) {
      if (row) missingPayment(tx, state, row, newRefunds);
      if (row && keepMissing(state, row))
        blocked.push({ number, reason: "income_selection_required" });
      continue;
    }
    const fields = storedFields(booking, link);
    if (row && !differs(row, fields) && !row.missing) {
      imported.set(number, id);
      continue;
    }
    if (row && differs(row, fields) && isProtected(state, row) && !confirmed.has(number)) {
      blocked.push({ number, reason: "confirmation_required" });
      if ((row.role === "ausgabe") !== income) imported.set(number, id);
      continue;
    }
    changes.push({ id, number, fields, ...(row ? { previous: row } : {}) });
  }
  for (const row of previous.values()) missingPayment(tx, state, row, newRefunds);
  for (const change of changes.sort((a, b) => changeOrder(a) - changeOrder(b))) {
    const failure = saveChange(tx, change, data.year);
    if (failure) {
      blocked.push({ number: change.number, reason: failure });
      if (change.previous?.role === change.fields.role) imported.set(change.number, change.id);
    } else imported.set(change.number, change.id);
  }
  if (data.receipts) {
    // Shared receipt metadata can identify a party from any associated booking.
    const accepted = data.receipts.filter(
      ({ bookings }) => bookings.length && bookings.every((number) => imported.has(number)),
    );
    replaceReceiptList(tx, data.year, accepted, imported);
  }
  dropOrphanedReceipts(tx);
  return { year: data.year, skipped: data.skipped, blocked, imported: imported.size };
};

export const imports = (db: Db, now: () => number) => ({
  preview: (files: ImportFiles) => {
    const parsed = parseImport(files);
    return "error" in parsed
      ? parsed
      : db.transaction((tx) => previewImport(parsed, readImportState(tx, files)));
  },
  take: (actor: string, files: ImportFiles, input: ImportSelection) =>
    write(db, actor, (tx, member) => {
      const state = readImportState(tx, files);
      if (input.checksum !== state.checksum) return { error: "stale_preview" as const };
      const parsed = parseImport(files);
      if ("error" in parsed) return parsed;
      const result = reconcile(tx, parsed, state, input);
      if (!("error" in result)) log(tx, member, now(), "payments_imported", String(parsed.year));
      return result;
    }),
});
