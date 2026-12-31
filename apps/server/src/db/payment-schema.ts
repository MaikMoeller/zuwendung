import { type SQLWrapper, sql } from "drizzle-orm";
import {
  blob,
  check,
  foreignKey,
  index,
  integer,
  primaryKey,
  sqliteTable,
  sqliteView,
  text,
  unique,
} from "drizzle-orm/sqlite-core";
import { akte } from "./schema.ts";

const day = (value: SQLWrapper) =>
  sql`length(${value}) = 10 AND date(${value}, '+0 days') IS ${value}`;
const cents = (value: SQLWrapper, min: 0 | 1) =>
  sql`typeof(${value}) = 'integer' AND ${value} BETWEEN ${sql.raw(String(min))} AND 9007199254740991`;

export const paymentRoles = ["ausgabe", "foerderung", "erstattung"] as const;

/** Amounts are positive for every role. Income without a role is never stored, it may name a donor. */
export const payment = sqliteTable(
  "payment",
  {
    id: text().primaryKey().notNull(),
    year: integer().notNull(),
    number: text().notNull(),
    role: text({ enum: paymentRoles }).notNull(),
    date: text().notNull(),
    name: text().notNull(),
    purpose: text().notNull(),
    amountCents: integer("amount_cents").notNull(),
    account: text().notNull(),
    checked: integer({ mode: "boolean" }).notNull(),
    hint: text().notNull().default(""),
    /** Gone from the latest import, but still allocated. */
    missing: integer({ mode: "boolean" }).notNull().default(false),
    noReceiptReason: text("no_receipt_reason"),
    noReceiptBy: text("no_receipt_by"),
    akteId: text("akte_id").references(() => akte.id),
    refundOf: text("refund_of"),
    version: integer().notNull().default(1),
  },
  (t) => [
    unique("payment_number").on(t.year, t.number),
    index("payment_case").on(t.akteId),
    index("payment_refund").on(t.refundOf),
    foreignKey({ columns: [t.refundOf], foreignColumns: [t.id], name: "payment_refund_of" }),
    check(
      "payment_role",
      sql`(${t.role} = 'ausgabe' AND ${t.akteId} IS NULL AND ${t.refundOf} IS NULL)
    OR (${t.role} = 'foerderung' AND ${t.akteId} IS NOT NULL AND ${t.refundOf} IS NULL)
    OR (${t.role} = 'erstattung' AND ${t.akteId} IS NULL AND ${t.refundOf} IS NOT NULL)`,
    ),
    check(
      "payment_date",
      sql`${day(t.date)} AND substr(${t.date}, 1, 4) = printf('%04d', ${t.year})`,
    ),
    check("payment_cents", cents(t.amountCents, 1)),
    check(
      "payment_no_receipt",
      sql`(${t.noReceiptReason} IS NULL) = (${t.noReceiptBy} IS NULL)
    AND (${t.noReceiptReason} IS NULL OR (${t.role} = 'ausgabe' AND length(trim(${t.noReceiptReason})) > 0))`,
    ),
  ],
);

const linkSources = ["liste", "hand"] as const;

export const receipt = sqliteTable(
  "receipt",
  {
    id: text().primaryKey().notNull(),
    sha256: text().notNull().unique(),
    source: text({ enum: linkSources }).notNull(),
    /** Year of the receipt list this entry came from. */
    year: integer(),
    listName: text("list_name"),
    date: text(),
    kind: text(),
    issuer: text(),
    number: text(),
    amountCents: integer("amount_cents"),
    /** "Beilage" alone does not document a payment. */
    match: text(),
    hint: text().notNull().default(""),
    fileName: text("file_name"),
    fileType: text("file_type"),
    content: blob({ mode: "buffer" }),
  },
  (t) => [
    check("receipt_hash", sql`length(${t.sha256}) = 64 AND ${t.sha256} NOT GLOB '*[^0-9a-f]*'`),
    check("receipt_source", sql`${t.source} IN ('liste', 'hand')`),
    check("receipt_date", sql`${t.date} IS NULL OR (${day(t.date)})`),
    check("receipt_cents", sql`${t.amountCents} IS NULL OR typeof(${t.amountCents}) = 'integer'`),
    check(
      "receipt_file",
      sql`(${t.fileName} IS NULL) = (${t.fileType} IS NULL)
    AND (${t.fileType} IS NULL) = (${t.content} IS NULL)
    AND (${t.fileType} IS NULL OR ${t.fileType} IN ('application/pdf', 'image/jpeg', 'image/png'))
    AND (${t.content} IS NULL OR length(${t.content}) BETWEEN 1 AND 10000000)`,
    ),
  ],
);

export const receiptPayment = sqliteTable(
  "receipt_payment",
  {
    receiptId: text("receipt_id")
      .notNull()
      .references(() => receipt.id, { onDelete: "cascade" }),
    paymentId: text("payment_id")
      .notNull()
      .references(() => payment.id, { onDelete: "cascade" }),
    /** A new import replaces only links that came from the receipt list. */
    source: text({ enum: linkSources }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.receiptId, t.paymentId] }),
    index("receipt_payment_payment").on(t.paymentId),
    check("receipt_payment_source", sql`${t.source} IN ('liste', 'hand')`),
  ],
);

export const grantPlan = sqliteTable("grant_plan", {
  akteId: text("akte_id")
    .primaryKey()
    .notNull()
    .references(() => akte.id),
  version: integer().notNull(),
});

export const grantPlanItem = sqliteTable(
  "grant_plan_item",
  {
    id: text().primaryKey().notNull(),
    akteId: text("akte_id")
      .notNull()
      .references(() => akte.id),
    position: integer().notNull(),
    label: text().notNull(),
    plannedCents: integer("planned_cents").notNull(),
  },
  (t) => [
    unique("grant_plan_item_case").on(t.id, t.akteId),
    index("grant_plan_item_order").on(t.akteId, t.position),
    check("grant_plan_item_cents", cents(t.plannedCents, 0)),
  ],
);

export const allocationStates = ["vorschlag", "bestaetigt"] as const;

export const allocation = sqliteTable(
  "allocation",
  {
    id: text().primaryKey().notNull(),
    paymentId: text("payment_id")
      .notNull()
      .references(() => payment.id),
    akteId: text("akte_id").notNull(),
    itemId: text("item_id").notNull(),
    projectCents: integer("project_cents").notNull(),
    fundedCents: integer("funded_cents").notNull(),
    state: text({ enum: allocationStates }).notNull(),
    note: text().notNull().default(""),
    createdBy: text("created_by").notNull(),
    accessName: text("access_name"),
    version: integer().notNull().default(1),
  },
  (t) => [
    index("allocation_payment").on(t.paymentId),
    index("allocation_case").on(t.akteId),
    // The position belongs to the same case as the allocation.
    foreignKey({
      columns: [t.itemId, t.akteId],
      foreignColumns: [grantPlanItem.id, grantPlanItem.akteId],
      name: "allocation_item",
    }),
    check("allocation_state", sql`${t.state} IN ('vorschlag', 'bestaetigt')`),
    check(
      "allocation_cents",
      sql`${cents(t.projectCents, 1)} AND ${cents(t.fundedCents, 0)} AND ${t.fundedCents} <= ${t.projectCents}`,
    ),
  ],
);

/** Confirmed use of each expense. Triggers in migration 0006 keep both sums at or below paid. */
export const paymentUsage = sqliteView("payment_usage", {
  paymentId: text("payment_id").notNull(),
  paidCents: integer("paid_cents").notNull(),
  fundedCents: integer("funded_cents").notNull(),
  /** Highest confirmed project amount of a single case. */
  projectCents: integer("project_cents").notNull(),
}).existing();
