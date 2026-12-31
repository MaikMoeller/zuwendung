import {
  conditionKinds,
  matchDecisions,
  obligationKinds,
  priorities,
  profileFields,
  proposalStates,
  ratings,
} from "@zuwendung/foerderung";
import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { applicationFile } from "./application-schema.ts";
import { idea } from "./catalog-schema.ts";
import { obligation } from "./report-schema.ts";
import { akte, treffer } from "./schema.ts";

export const profileField = sqliteTable(
  "profile_field",
  {
    field: text({ enum: profileFields }).primaryKey().notNull(),
    text: text().notNull().default(""),
    released: integer({ mode: "boolean" }).notNull().default(false),
    version: integer().notNull().default(1),
  },
  (t) => [
    // An empty field is unclear and cannot be released.
    check("profile_field_release", sql`${t.released} = 0 OR length(trim(${t.text})) > 0`),
  ],
);

export const profileState = sqliteTable(
  "profile_state",
  {
    id: integer().primaryKey(),
    /** The version of the profile as a whole, which club ratings remember. */
    version: integer().notNull().default(1),
    /** Resolved but not yet registered purposes. Never released and used nowhere. */
    pendingPurposes: text("pending_purposes").notNull().default(""),
    pendingVersion: integer("pending_version").notNull().default(1),
    purposesRegisteredOn: text("purposes_registered_on"),
  },
  (t) => [check("profile_state_single", sql`${t.id} = 1`)],
);

/** Club documents that prove the charitable status. */
export const charityProof = sqliteTable("charity_proof", {
  fileId: text("file_id")
    .primaryKey()
    .notNull()
    .references(() => applicationFile.id, { onDelete: "cascade" }),
});

export const trefferIdea = sqliteTable(
  "treffer_idea",
  {
    trefferId: text("treffer_id")
      .notNull()
      .references(() => treffer.id),
    ideaId: text("idea_id")
      .notNull()
      .references(() => idea.id),
  },
  (t) => [primaryKey({ columns: [t.trefferId, t.ideaId] })],
);

export const condition = sqliteTable(
  "condition",
  {
    id: text().primaryKey().notNull(),
    trefferId: text("treffer_id")
      .notNull()
      .references(() => treffer.id),
    kind: text({ enum: conditionKinds }).notNull(),
    text: text().notNull(),
    source: text().notNull(),
    state: text({ enum: proposalStates }).notNull(),
    accessName: text("access_name"),
    version: integer().notNull().default(1),
    contentVersion: integer("content_version").notNull().default(1),
  },
  (t) => [
    index("condition_treffer").on(t.trefferId),
    uniqueIndex("condition_id_kind").on(t.id, t.kind),
    check("condition_kind", sql`${t.kind} IN ('verein', 'projekt')`),
    check("condition_state", sql`${t.state} IN ('vorschlag', 'bestaetigt')`),
    check("condition_source", sql`length(trim(${t.source})) > 0`),
  ],
);

export const assessment = sqliteTable(
  "assessment",
  {
    id: text().primaryKey().notNull(),
    conditionId: text("condition_id").notNull(),
    conditionKind: text("condition_kind", { enum: conditionKinds }).notNull(),
    ideaId: text("idea_id").references(() => idea.id),
    rating: text({ enum: ratings }).notNull(),
    reason: text().notNull(),
    state: text({ enum: proposalStates }).notNull(),
    conditionVersion: integer("condition_version").notNull(),
    subjectVersion: integer("subject_version").notNull(),
    /** What the search could see of club or idea then. Empty for ratings before package 8. */
    searchStamp: text("search_stamp"),
    authorName: text("author_name").notNull(),
    accessName: text("access_name"),
    assessedAt: integer("assessed_at").notNull(),
    version: integer().notNull().default(1),
  },
  (t) => [
    foreignKey({
      columns: [t.conditionId, t.conditionKind],
      foreignColumns: [condition.id, condition.kind],
    }).onDelete("cascade"),
    uniqueIndex("assessment_club").on(t.conditionId, t.state).where(sql`${t.ideaId} IS NULL`),
    uniqueIndex("assessment_idea")
      .on(t.conditionId, t.ideaId, t.state)
      .where(sql`${t.ideaId} IS NOT NULL`),
    check("assessment_subject", sql`(${t.conditionKind} = 'verein') = (${t.ideaId} IS NULL)`),
    check("assessment_rating", sql`${t.rating} IN ('erfuellt', 'unklar', 'nicht_erfuellt')`),
    check("assessment_state", sql`${t.state} IN ('vorschlag', 'bestaetigt')`),
  ],
);

export const trefferPriority = sqliteTable(
  "treffer_priority",
  {
    // A table of its own, so that the search never receives it with a programme.
    trefferId: text("treffer_id")
      .notNull()
      .references(() => treffer.id),
    state: text({ enum: proposalStates }).notNull(),
    priority: text({ enum: priorities }).notNull(),
    reason: text().notNull(),
    authorName: text("author_name").notNull(),
    accessName: text("access_name"),
    setAt: integer("set_at").notNull(),
    version: integer().notNull().default(1),
    /** A new proposal starts at version 1 again, so confirming names the row as well. */
    id: text().notNull().default(""),
  },
  (t) => [
    primaryKey({ columns: [t.trefferId, t.state] }),
    check("treffer_priority_value", sql`${t.priority} IN ('hoch', 'mittel', 'niedrig')`),
    check("treffer_priority_state", sql`${t.state} IN ('vorschlag', 'bestaetigt')`),
  ],
);

export const programDocument = sqliteTable(
  "program_document",
  {
    id: text().primaryKey().notNull(),
    trefferId: text("treffer_id")
      .notNull()
      .references(() => treffer.id),
    name: text().notNull(),
    source: text().notNull(),
    fileId: text("file_id").references(() => applicationFile.id, { onDelete: "set null" }),
    version: integer().notNull().default(1),
  },
  (t) => [index("program_document_treffer").on(t.trefferId)],
);

export const programObligation = sqliteTable(
  "program_obligation",
  {
    id: text().primaryKey().notNull(),
    trefferId: text("treffer_id")
      .notNull()
      .references(() => treffer.id),
    kind: text({ enum: obligationKinds }).notNull(),
    title: text().notNull(),
    /** Words such as "three months after the project ends", it creates no deadline. */
    timing: text().notNull(),
    source: text().notNull(),
    requirements: text().notNull().default(""),
    includeReceipts: integer("include_receipts", { mode: "boolean" }).notNull().default(false),
    state: text({ enum: proposalStates }).notNull(),
    accessName: text("access_name"),
    version: integer().notNull().default(1),
  },
  (t) => [
    index("program_obligation_treffer").on(t.trefferId),
    check(
      "program_obligation_kind",
      sql`${t.kind} IN ('zwischenbericht', 'abschlussbericht', 'verwendungsnachweis', 'sonstiges')`,
    ),
    check("program_obligation_state", sql`${t.state} IN ('vorschlag', 'bestaetigt')`),
  ],
);

/** How an expected obligation was settled with the grant notice of one case. */
export const obligationMatch = sqliteTable(
  "obligation_match",
  {
    akteId: text("akte_id")
      .notNull()
      .references(() => akte.id),
    programObligationId: text("program_obligation_id")
      .notNull()
      .references(() => programObligation.id, { onDelete: "cascade" }),
    decision: text({ enum: matchDecisions }).notNull(),
    reason: text(),
    /** Deleting the obligation removes the match, so it is open again. */
    obligationId: text("obligation_id").references(() => obligation.id, { onDelete: "cascade" }),
    decidedBy: text("decided_by").notNull(),
    decidedAt: integer("decided_at").notNull(),
    /** Version of the expected duty the decision rests on, empty for older decisions. */
    dutyVersion: integer("duty_version"),
  },
  (t) => [
    primaryKey({ columns: [t.akteId, t.programObligationId] }),
    check(
      "obligation_match_decision",
      sql`${t.decision} IN ('uebernommen', 'geaendert', 'verworfen')
    AND (${t.decision} = 'verworfen') = (${t.obligationId} IS NULL)
    AND (${t.decision} != 'verworfen' OR length(trim(coalesce(${t.reason}, ''))) > 0)`,
    ),
  ],
);
