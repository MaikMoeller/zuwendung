import { akteStatuses, trefferStatuses } from "@zuwendung/foerderung";
import { sql } from "drizzle-orm";
import { check, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { user } from "./auth-schema.ts";

export const club = sqliteTable(
  "club",
  {
    id: integer().primaryKey(),
    name: text().notNull(),
  },
  (table) => [check("only_one_club", sql`${table.id} = 1`)],
);

export const invitation = sqliteTable("invitation", {
  hash: text().primaryKey(),
  // Removing a member also removes their invitations, so nobody can return with a link they kept.
  createdBy: text("created_by")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  expiresAt: integer("expires_at").notNull(),
  usedAt: integer("used_at"),
});

export const protocol = sqliteTable("protokoll", {
  id: text().primaryKey(),
  actor: text().notNull(),
  // Kept in the entry because the user row disappears when a member is removed.
  actorName: text("actor_name").notNull(),
  timestamp: integer().notNull(),
  action: text().notNull(),
  subject: text().notNull(),
});

export const treffer = sqliteTable(
  "treffer",
  {
    id: text().primaryKey(),
    name: text().notNull(),
    giver: text().notNull(),
    kind: text().notNull(),
    sourceUrl: text("source_url").notNull(),
    checkedAt: integer("checked_at").notNull(),
    deadlineState: text("deadline_state", { enum: ["unklar", "bekannt", "laufend"] })
      .notNull()
      .default("unklar"),
    deadline: text(),
    amountState: text("amount_state", { enum: ["unklar", "bekannt"] })
      .notNull()
      .default("unklar"),
    amountCents: integer("amount_cents"),
    rationale: text().notNull(),
    status: text({ enum: trefferStatuses }).notNull().default("neu"),
    rejectionReason: text("rejection_reason"),
  },
  (table) => [
    check(
      "treffer_deadline",
      sql`(${table.deadlineState} = 'bekannt' AND ${table.deadline} IS NOT NULL
    AND date(${table.deadline}) IS ${table.deadline})
    OR (${table.deadlineState} IN ('unklar', 'laufend') AND ${table.deadline} IS NULL)`,
    ),
    check(
      "treffer_amount",
      sql`(${table.amountState} = 'bekannt' AND typeof(${table.amountCents}) = 'integer'
    AND ${table.amountCents} BETWEEN 0 AND 9007199254740991)
    OR (${table.amountState} = 'unklar' AND ${table.amountCents} IS NULL)`,
    ),
    check("treffer_status", sql`${table.status} IN ('neu', 'verfolgt', 'abgelehnt')`),
    check(
      "treffer_rejection",
      sql`(${table.status} = 'abgelehnt' AND ${table.rejectionReason} IS NOT NULL
    AND length(trim(${table.rejectionReason})) > 0) OR (${table.status} != 'abgelehnt' AND ${table.rejectionReason} IS NULL)`,
    ),
  ],
);

export const akte = sqliteTable(
  "akte",
  {
    id: text().primaryKey(),
    name: text().notNull(),
    trefferId: text("treffer_id")
      .references(() => treffer.id)
      .unique(),
    status: text({ enum: akteStatuses }).notNull().default("entwurf"),
  },
  (table) => [
    check(
      "akte_status",
      sql`${table.status} IN ('entwurf', 'eingereicht', 'bewilligt', 'abgelehnt', 'abgeschlossen')`,
    ),
  ],
);
