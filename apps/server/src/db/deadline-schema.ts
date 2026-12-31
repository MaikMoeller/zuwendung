import { entryKinds } from "@zuwendung/foerderung";
import { sql } from "drizzle-orm";
import { blob, check, index, integer, sqliteTable, text, unique } from "drizzle-orm/sqlite-core";
import { user } from "./auth-schema.ts";
import { akte } from "./schema.ts";

const person = () => text("assignee_id").references(() => user.id, { onDelete: "set null" });
const caseId = () =>
  text("akte_id")
    .notNull()
    .references(() => akte.id, { onDelete: "cascade" });

export const caseAssignee = sqliteTable("case_assignee", {
  akteId: caseId().primaryKey(),
  assigneeId: person(),
});

export const deadlineEntry = sqliteTable(
  "deadline_entry",
  {
    id: text().primaryKey(),
    akteId: caseId(),
    kind: text({ enum: entryKinds }).notNull(),
    title: text().notNull(),
    due: text(),
    note: text().notNull(),
    assigneeId: person(),
    doneAt: integer("done_at"),
    doneBy: text("done_by"),
    version: integer().notNull().default(1),
  },
  (t) => [
    index("deadline_entry_case").on(t.akteId),
    check("deadline_entry_kind", sql`${t.kind} IN ('frist', 'aufgabe')`),
    check(
      "deadline_entry_due",
      sql`(${t.kind} = 'aufgabe' AND ${t.due} IS NULL) OR
    (length(${t.due}) = 10 AND date(${t.due}, '+0 days') IS ${t.due} AND ${t.due} IS NOT NULL)`,
    ),
    check("deadline_entry_done", sql`(${t.doneAt} IS NULL) = (${t.doneBy} IS NULL)`),
  ],
);

export const grantNotice = sqliteTable(
  "grant_notice",
  {
    akteId: caseId().primaryKey(),
    version: integer().notNull(),
    grantedCents: integer("granted_cents"),
    date: text(),
    reference: text(),
    periodFrom: text("period_from"),
    periodTo: text("period_to"),
    fileName: text("file_name"),
    fileType: text("file_type"),
    fileContent: blob("file_content", { mode: "buffer" }),
  },
  (t) => [
    check("grant_notice_period", sql`${t.periodFrom} <= ${t.periodTo}`),
    check(
      "grant_notice_cents",
      sql`${t.grantedCents} IS NULL OR
    (typeof(${t.grantedCents}) = 'integer' AND ${t.grantedCents} BETWEEN 0 AND 9007199254740991)`,
    ),
    check(
      "grant_notice_file",
      sql`(${t.fileName} IS NULL) = (${t.fileType} IS NULL)
    AND (${t.fileType} IS NULL) = (${t.fileContent} IS NULL)
    AND length(${t.fileContent}) BETWEEN 1 AND 10000000`,
    ),
  ],
);

const mailKind = ["morgen", "woche"] as const;
export const reminderRun = sqliteTable(
  "reminder_run",
  {
    kind: text({ enum: mailKind }).notNull(),
    period: text().notNull(),
  },
  (t) => [unique().on(t.kind, t.period)],
);

export const reminderMail = sqliteTable(
  "reminder_mail",
  {
    id: text().primaryKey(),
    kind: text({ enum: mailKind }).notNull(),
    period: text().notNull(),
    status: text({
      enum: ["pending", "sending", "sent", "failed", "uncertain", "confirmed"],
    }).notNull(),
    subject: text().notNull(),
    body: text().notNull(),
    createdAt: integer("created_at").notNull(),
    retryAt: integer("retry_at").notNull(),
    sentAt: integer("sent_at"),
  },
  (t) => [index("reminder_mail_outbox").on(t.status, t.retryAt)],
);

export const reminderMark = sqliteTable(
  "reminder_mark",
  {
    key: text().primaryKey(),
    mailId: text("mail_id")
      .notNull()
      .references(() => reminderMail.id, { onDelete: "cascade" }),
  },
  (t) => [index("reminder_mark_mail").on(t.mailId)],
);

export const deadlineShift = sqliteTable(
  "deadline_shift",
  {
    id: integer().primaryKey({ autoIncrement: true }),
    key: text().notNull(),
    akteId: caseId(),
    kind: text({ enum: [...entryKinds, "antragsfrist"] }).notNull(),
    title: text(),
    oldDue: text("old_due"),
    newDue: text("new_due"),
    assigneeId: person(),
    mailId: text("mail_id").references(() => reminderMail.id, { onDelete: "set null" }),
    suppressed: integer({ mode: "boolean" }).notNull().default(false),
  },
  (t) => [index("deadline_shift_key").on(t.key), index("deadline_shift_mail").on(t.mailId)],
);

export const calendarState = sqliteTable(
  "calendar_state",
  {
    id: integer().primaryKey(),
    target: text().notNull(),
    retryAt: integer("retry_at").notNull().default(0),
    failures: integer().notNull().default(0),
    owner: text(),
    leaseUntil: integer("lease_until").notNull().default(0),
  },
  (t) => [check("only_one_calendar", sql`${t.id} = 1`)],
);

export const calendarEvent = sqliteTable("calendar_event", {
  uid: text().primaryKey(),
  fingerprint: text(),
});
