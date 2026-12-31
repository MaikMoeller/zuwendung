import type { Application } from "@zuwendung/foerderung";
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
import { akte } from "./schema.ts";

const bytes = (name: string) => blob(name, { mode: "buffer" });

export const applicationSnapshot = sqliteTable(
  "application_snapshot",
  {
    id: text().primaryKey().notNull(),
    akteId: text("akte_id")
      .notNull()
      .references(() => akte.id),
    actorId: text("actor_id").notNull(),
    actorName: text("actor_name").notNull(),
    approvedAt: integer("approved_at").notNull(),
    checksum: text().notNull(),
    sourceHash: text("source_hash").notNull(),
    payload: text().notNull(),
    pdf: bytes("pdf"),
    mime: bytes("mime"),
    messageId: text("message_id"),
  },
  (t) => [
    index("application_snapshot_case").on(t.akteId),
    check(
      "application_snapshot_json",
      sql`json_valid(${t.payload}) AND json_type(${t.payload}) = 'object'`,
    ),
    check(
      "application_snapshot_hash",
      sql`length(${t.checksum}) = 64 AND ${t.checksum} NOT GLOB '*[^0-9a-f]*'
    AND length(${t.sourceHash}) = 64 AND ${t.sourceHash} NOT GLOB '*[^0-9a-f]*'`,
    ),
    check(
      "application_snapshot_mail",
      sql`(${t.mime} IS NULL) = (${t.messageId} IS NULL)
    AND (${t.mime} IS NULL OR ${t.pdf} IS NOT NULL)`,
    ),
  ],
);

export const application = sqliteTable(
  "application",
  {
    akteId: text("akte_id")
      .primaryKey()
      .notNull()
      .references(() => akte.id),
    version: integer().notNull().default(1),
    content: text({ mode: "json" }).$type<Application>().notNull(),
    approvalId: text("approval_id").references(() => applicationSnapshot.id),
  },
  (t) => [
    index("application_approval_id").on(t.approvalId),
    check(
      "application_version",
      sql`typeof(${t.version}) = 'integer' AND ${t.version} BETWEEN 1 AND 9007199254740991`,
    ),
    check("application_json", sql`json_valid(${t.content}) AND json_type(${t.content}) = 'object'`),
  ],
);

export const applicationFile = sqliteTable(
  "application_file",
  {
    id: text().primaryKey().notNull(),
    akteId: text("akte_id").references(() => akte.id),
    name: text().notNull(),
    type: text().notNull(),
    content: bytes("content").notNull(),
    validUntil: text("valid_until"),
  },
  (t) => [
    index("application_file_case").on(t.akteId),
    check(
      "application_file_size",
      sql`typeof(${t.content}) = 'blob' AND length(${t.content}) BETWEEN 1 AND 10000000`,
    ),
    check(
      "application_file_date",
      sql`${t.validUntil} IS NULL OR (length(${t.validUntil}) = 10 AND date(${t.validUntil}, '+0 days') IS ${t.validUntil})`,
    ),
    check(
      "application_file_type",
      sql`${t.type} IN ('application/pdf', 'image/jpeg', 'image/png',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')`,
    ),
  ],
);

export const submissions = sqliteTable(
  "application_submission",
  {
    id: text().primaryKey().notNull(),
    akteId: text("akte_id")
      .notNull()
      .references(() => akte.id),
    snapshotId: text("snapshot_id")
      .notNull()
      .references(() => applicationSnapshot.id),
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
    index("application_submission_case").on(t.akteId),
    uniqueIndex("application_submission_active")
      .on(t.akteId)
      .where(sql`${t.status} IN ('sending', 'uncertain', 'sent')`),
    check("application_submission_way", sql`${t.way} IN ('email', 'portal', 'post')`),
    check(
      "application_submission_status",
      sql`${t.status} IN ('sending', 'failed', 'uncertain', 'sent')
    AND (${t.status} = 'sent') = (${t.submittedAt} IS NOT NULL)
    AND (${t.way} = 'email' OR ${t.status} = 'sent')`,
    ),
    check(
      "application_submission_copy",
      sql`${t.copyStatus} IS NULL OR
    (${t.way} = 'email' AND ${t.status} = 'sent' AND ${t.copyStatus} IN ('pending', 'sent', 'failed'))`,
    ),
  ],
);
