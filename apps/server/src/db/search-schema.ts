import { changeGroups, changeStates, rhythms, sourceResults } from "@zuwendung/foerderung";
import { sql } from "drizzle-orm";
import { check, index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { giver } from "./catalog-schema.ts";
import { treffer } from "./schema.ts";

const day = (value: unknown) =>
  sql`(length(${value}) = 10 AND date(${value}, '+0 days') IS ${value})`;

/** A page of a funder that the search looks at again and again. */
export const source = sqliteTable(
  "source",
  {
    id: text().primaryKey().notNull(),
    url: text().notNull().unique(),
    giverId: text("giver_id").references(() => giver.id, { onDelete: "set null" }),
    rhythm: text({ enum: rhythms }).notNull().default("monatlich"),
    checkedOn: text("checked_on"),
    nextCheckOn: text("next_check_on"),
    hash: text(),
    lastResult: text("last_result", { enum: sourceResults }),
    /** Failed checks in a row. */
    failures: integer().notNull().default(0),
    version: integer().notNull().default(1),
  },
  (t) => [
    index("source_giver").on(t.giverId),
    check(
      "source_rhythm",
      sql`${t.rhythm} IN ('woechentlich', 'monatlich', 'vierteljaehrlich', 'aus')`,
    ),
    check(
      "source_result",
      sql`${t.lastResult} IS NULL OR ${t.lastResult} IN ('unveraendert', 'geaendert', 'nicht_pruefbar')`,
    ),
    check("source_checked_on", sql`${t.checkedOn} IS NULL OR ${day(t.checkedOn)}`),
    check("source_next_check_on", sql`${t.nextCheckOn} IS NULL OR ${day(t.nextCheckOn)}`),
    check("source_failures", sql`${t.failures} >= 0`),
  ],
);

/** A difference the search found. Only a person turns it into a value of the programme. */
export const changeProposal = sqliteTable(
  "change_proposal",
  {
    id: text().primaryKey().notNull(),
    trefferId: text("treffer_id")
      .notNull()
      .references(() => treffer.id, { onDelete: "cascade" }),
    group: text("change_group", { enum: changeGroups }).notNull(),
    /** What the proposal is about: a group, one condition or one new wording. One open each. */
    target: text().notNull(),
    /** No foreign key: a removed condition leaves its decided proposals readable. */
    conditionId: text("condition_id"),
    oldValue: text("old_value", { mode: "json" }).$type<Record<string, unknown>>().notNull(),
    newValue: text("new_value", { mode: "json" }).$type<Record<string, unknown>>().notNull(),
    /** Where the new value stands, such as a section or a page number. */
    passage: text().notNull(),
    sourceUrl: text("source_url").notNull(),
    checkedAt: text("checked_at").notNull(),
    state: text({ enum: changeStates }).notNull().default("offen"),
    accessName: text("access_name").notNull(),
    createdAt: integer("created_at").notNull(),
    decidedByName: text("decided_by_name"),
    decidedAt: integer("decided_at"),
    reason: text(),
    /** Moves with every new proof, so a decision counts for what the person has read. */
    version: integer().notNull().default(1),
  },
  (t) => [
    uniqueIndex("change_proposal_open").on(t.trefferId, t.target).where(sql`${t.state} = 'offen'`),
    index("change_proposal_state").on(t.state),
    index("change_proposal_treffer").on(t.trefferId, t.target),
    check(
      "change_proposal_state_known",
      sql`${t.state} IN ('offen', 'angenommen', 'verworfen', 'ersetzt')`,
    ),
    check("change_proposal_json", sql`json_valid(${t.oldValue}) AND json_valid(${t.newValue})`),
    check("change_proposal_checked_at", day(t.checkedAt)),
  ],
);

/** When a part of the search was last finished: export_bund, export_land, export_eu or idee:<id>. */
export const searchPart = sqliteTable(
  "search_part",
  { key: text().primaryKey().notNull(), doneOn: text("done_on").notNull() },
  (t) => [check("search_part_done_on", day(t.doneOn))],
);

export type RunNumbers = Record<string, number>;
export const searchRun = sqliteTable(
  "search_run",
  {
    id: integer().primaryKey({ autoIncrement: true }),
    finishedAt: integer("finished_at").notNull(),
    day: text().notNull(),
    accessName: text("access_name").notNull(),
    parts: text({ mode: "json" }).$type<string[]>().notNull(),
    numbers: text({ mode: "json" }).$type<RunNumbers>().notNull(),
    remark: text().notNull().default(""),
  },
  (t) => [
    check("search_run_day", day(t.day)),
    check("search_run_json", sql`json_valid(${t.parts}) AND json_valid(${t.numbers})`),
  ],
);

export const searchSetting = sqliteTable(
  "search_setting",
  {
    id: integer().primaryKey(),
    paused: integer({ mode: "boolean" }).notNull().default(false),
    /** After a pause the next run is expected from this day on, not from the last run. */
    resumedOn: text("resumed_on"),
    version: integer().notNull().default(1),
  },
  (t) => [check("search_setting_single", sql`${t.id} = 1`)],
);
