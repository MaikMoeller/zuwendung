import { sql } from "drizzle-orm";
import { check, index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

/** Givers and ideas. Programmes and cases point here, so this file imports no other schema. */
export type GiverSource = { url: string; checkedOn: string | null; nextCheckOn: string | null };
export type GiverPerson = { name: string; role: string; email: string; phone: string };
export type GiverContact = { date: string; who: string; what: string };

export const giver = sqliteTable(
  "giver",
  {
    id: text().primaryKey().notNull(),
    name: text().notNull(),
    focus: text().notNull().default(""),
    region: text().notNull().default(""),
    sources: text({ mode: "json" }).$type<GiverSource[]>().notNull().default([]),
    persons: text({ mode: "json" }).$type<GiverPerson[]>().notNull().default([]),
    contacts: text({ mode: "json" }).$type<GiverContact[]>().notNull().default([]),
    version: integer().notNull().default(1),
  },
  (t) => [
    check(
      "giver_json",
      sql`json_valid(${t.sources}) AND json_valid(${t.persons}) AND json_valid(${t.contacts})`,
    ),
  ],
);

/** Every spelling of a giver, also its name, each leading to exactly one giver. */
export const giverAlias = sqliteTable(
  "giver_alias",
  {
    key: text().primaryKey().notNull(),
    giverId: text("giver_id")
      .notNull()
      .references(() => giver.id, { onDelete: "cascade" }),
    name: text().notNull(),
  },
  (t) => [index("giver_alias_giver").on(t.giverId)],
);

export const idea = sqliteTable(
  "idea",
  {
    id: text().primaryKey().notNull(),
    title: text().notNull(),
    problem: text().notNull().default(""),
    goal: text().notNull().default(""),
    audience: text().notNull().default(""),
    measures: text().notNull().default(""),
    location: text().notNull().default(""),
    period: text().notNull().default(""),
    purposes: text().notNull().default(""),
    totalCostCents: integer("total_cost_cents"),
    fundingNeedCents: integer("funding_need_cents"),
    /** Which fields the search may read. Everything starts internal. */
    released: text({ mode: "json" }).$type<Record<string, boolean>>().notNull().default({}),
    version: integer().notNull().default(1),
    /** Rises only when a text or an amount changes, not on release or archive. */
    contentVersion: integer("content_version").notNull().default(1),
    archivedAt: integer("archived_at"),
  },
  (t) => [
    check("idea_title", sql`length(trim(${t.title})) > 0`),
    check("idea_released", sql`json_valid(${t.released})`),
    check(
      "idea_cents",
      sql`(${t.totalCostCents} IS NULL OR (typeof(${t.totalCostCents}) = 'integer' AND ${t.totalCostCents} >= 0))
    AND (${t.fundingNeedCents} IS NULL OR (typeof(${t.fundingNeedCents}) = 'integer' AND ${t.fundingNeedCents} >= 0))`,
    ),
  ],
);
