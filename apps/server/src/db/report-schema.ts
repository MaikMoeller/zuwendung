import type { ReportContent } from "@zuwendung/foerderung";
import { obligationKinds } from "@zuwendung/foerderung";
import { sql } from "drizzle-orm";
import {
  blob,
  check,
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { deadlineEntry } from "./deadline-schema.ts";
import { akte } from "./schema.ts";

const bytes = (name: string) => blob(name, { mode: "buffer" });

export const obligation = sqliteTable(
  "obligation",
  {
    id: text().primaryKey().notNull(),
    akteId: text("akte_id")
      .notNull()
      .references(() => akte.id),
    kind: text({ enum: obligationKinds }).notNull(),
    title: text().notNull(),
    due: text(),
    source: text().notNull().default(""),
    requirements: text().notNull().default(""),
    includeReceipts: integer("include_receipts", { mode: "boolean" }).notNull().default(false),
    /** The deadline that reminds of this obligation. It exists exactly while a date is known. */
    entryId: text("entry_id")
      .unique()
      .references(() => deadlineEntry.id),
    fulfilledAt: integer("fulfilled_at"),
    fulfilledBy: text("fulfilled_by"),
    /** Set when a person marked it as fulfilled without a report from this app. */
    fulfilledNote: text("fulfilled_note"),
    version: integer().notNull().default(1),
  },
  (t) => [
    index("obligation_case").on(t.akteId),
    check(
      "obligation_kind",
      sql`${t.kind} IN ('zwischenbericht', 'abschlussbericht', 'verwendungsnachweis', 'sonstiges')`,
    ),
    check(
      "obligation_due",
      sql`${t.due} IS NULL OR (length(${t.due}) = 10 AND date(${t.due}, '+0 days') IS ${t.due})`,
    ),
    check("obligation_entry", sql`(${t.due} IS NULL) = (${t.entryId} IS NULL)`),
    check(
      "obligation_fulfilled",
      sql`(${t.fulfilledAt} IS NULL) = (${t.fulfilledBy} IS NULL)
    AND (${t.fulfilledNote} IS NULL OR ${t.fulfilledAt} IS NOT NULL)`,
    ),
  ],
);

export const reportSnapshot = sqliteTable(
  "report_snapshot",
  {
    id: text().primaryKey().notNull(),
    obligationId: text("obligation_id")
      .notNull()
      .references(() => obligation.id),
    actorId: text("actor_id").notNull(),
    actorName: text("actor_name").notNull(),
    approvedAt: integer("approved_at").notNull(),
    checksum: text().notNull(),
    sourceHash: text("source_hash").notNull(),
    payload: text().notNull(),
    pdf: bytes("pdf").notNull(),
    mime: bytes("mime"),
    messageId: text("message_id"),
  },
  (t) => [
    index("report_snapshot_obligation").on(t.obligationId),
    check(
      "report_snapshot_json",
      sql`json_valid(${t.payload}) AND json_type(${t.payload}) = 'object'`,
    ),
    check(
      "report_snapshot_hash",
      sql`length(${t.checksum}) = 64 AND ${t.checksum} NOT GLOB '*[^0-9a-f]*'
    AND length(${t.sourceHash}) = 64 AND ${t.sourceHash} NOT GLOB '*[^0-9a-f]*'`,
    ),
    check("report_snapshot_mail", sql`(${t.mime} IS NULL) = (${t.messageId} IS NULL)`),
  ],
);

export const report = sqliteTable(
  "report",
  {
    obligationId: text("obligation_id")
      .primaryKey()
      .notNull()
      .references(() => obligation.id),
    version: integer().notNull().default(1),
    content: text({ mode: "json" }).$type<ReportContent>().notNull(),
    approvalId: text("approval_id").references(() => reportSnapshot.id),
  },
  (t) => [
    index("report_approval_id").on(t.approvalId),
    check("report_json", sql`json_valid(${t.content}) AND json_type(${t.content}) = 'object'`),
  ],
);

export const reportSubmission = sqliteTable(
  "report_submission",
  {
    id: text().primaryKey().notNull(),
    obligationId: text("obligation_id")
      .notNull()
      .references(() => obligation.id),
    snapshotId: text("snapshot_id")
      .notNull()
      .references(() => reportSnapshot.id),
    way: text({ enum: ["email", "portal", "post"] }).notNull(),
    status: text({ enum: ["sending", "failed", "uncertain", "sent"] }).notNull(),
    actorId: text("actor_id").notNull(),
    actorName: text("actor_name").notNull(),
    startedAt: integer("started_at").notNull(),
    submittedAt: integer("submitted_at"),
    reference: text(),
    resolvedBy: text("resolved_by"),
    copyStatus: text("copy_status", { enum: ["pending", "sent", "failed"] }),
  },
  (t) => [
    index("report_submission_obligation").on(t.obligationId),
    uniqueIndex("report_submission_active")
      .on(t.obligationId)
      .where(sql`${t.status} IN ('sending', 'uncertain', 'sent')`),
    check("report_submission_way", sql`${t.way} IN ('email', 'portal', 'post')`),
    check(
      "report_submission_status",
      sql`${t.status} IN ('sending', 'failed', 'uncertain', 'sent')
    AND (${t.status} = 'sent') = (${t.submittedAt} IS NOT NULL)
    AND (${t.way} = 'email' OR ${t.status} = 'sent')`,
    ),
    check(
      "report_submission_copy",
      sql`${t.copyStatus} IS NULL OR
    (${t.way} = 'email' AND ${t.status} = 'sent' AND ${t.copyStatus} IN ('pending', 'sent', 'failed'))`,
    ),
  ],
);
