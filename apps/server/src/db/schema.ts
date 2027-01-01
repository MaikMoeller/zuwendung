import {
  akteStatuses,
  amountStates,
  deadlineRules,
  deadlineStates,
  earlyStarts,
  kinds,
  trefferStatuses,
} from "@zuwendung/foerderung";
import { type SQLWrapper, sql } from "drizzle-orm";
import { blob, check, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { user } from "./auth-schema.ts";
import { giver, idea } from "./catalog-schema.ts";

export const club = sqliteTable(
  "club",
  {
    id: integer().primaryKey(),
    name: text().notNull(),
  },
  (table) => [check("only_one_club", sql`${table.id} = 1`)],
);

/** Only shown in the app. Applications, reports and e-mails do not contain it. */
export const clubLogo = sqliteTable(
  "club_logo",
  {
    id: integer().primaryKey(),
    content: blob({ mode: "buffer" }).notNull(),
    version: text().notNull(),
  },
  (t) => [
    check("club_logo_single", sql`${t.id} = 1`),
    check("club_logo_size", sql`length(${t.content}) BETWEEN 1 AND 204800`),
  ],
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

export const accessRights = ["suche", "schreiben"] as const;

export const mcpAccess = sqliteTable(
  "mcp_access",
  {
    id: text().primaryKey(),
    name: text().notNull(),
    right: text({ enum: accessRights }).notNull(),
    personId: text("person_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    hash: text().notNull().unique(),
    display: text().notNull(),
    createdAt: integer("created_at").notNull(),
    expiresAt: integer("expires_at").notNull(),
    lastUsedAt: integer("last_used_at"),
  },
  (t) => [check("mcp_access_right", sql`${t.right} IN ('suche', 'schreiben')`)],
);

export type Details = {
  title?: string;
  accessName?: string;
  accessRight?: (typeof accessRights)[number];
  reason?: string;
  trefferId?: string;
  akteId?: string;
  status?: string;
  notesChanged?: boolean;
  fieldsChanged?: boolean;
};

export const protocol = sqliteTable("protokoll", {
  id: text().primaryKey(),
  actor: text().notNull(),
  // Kept in the entry because the user row disappears when a member is removed.
  actorName: text("actor_name").notNull(),
  timestamp: integer().notNull(),
  action: text().notNull(),
  subject: text().notNull(),
  details: text({ mode: "json" }).$type<Details>(),
});

const funding = () => ({
  id: text().primaryKey(),
  name: text().notNull(),
  deadlineState: text("deadline_state", { enum: deadlineStates }).notNull().default("unklar"),
  deadline: text(),
  amountState: text("amount_state", { enum: amountStates }).notNull().default("unklar"),
  amountFromCents: integer("amount_from_cents"),
  amountToCents: integer("amount_to_cents"),
  version: integer().notNull().default(1),
});
const kind = () => text({ enum: kinds });
const calendar = (value: SQLWrapper) =>
  sql`length(${value}) = 10 AND date(${value}, '+0 days') IS ${value}`;
const cents = (value: SQLWrapper) =>
  sql`(${value} IS NULL OR (typeof(${value}) = 'integer' AND ${value} BETWEEN 0 AND 9007199254740991))`;

const fundingChecks = (
  name: string,
  t: {
    kind: SQLWrapper;
    checkedAt: SQLWrapper;
    deadlineState: SQLWrapper;
    deadline: SQLWrapper;
    amountState: SQLWrapper;
    amountFromCents: SQLWrapper;
    amountToCents: SQLWrapper;
    version: SQLWrapper;
  },
) => [
  check(
    `${name}_kind`,
    sql`${t.kind} IN ('Stiftung', 'Lotterie', 'Kommune', 'Land', 'Bund', 'EU', 'Unternehmen', 'Sonstiges')`,
  ),
  check(`${name}_checked_at`, sql`${t.checkedAt} IS NULL OR (${calendar(t.checkedAt)})`),
  check(
    `${name}_deadline`,
    sql`(${t.deadlineState} = 'bekannt' AND ${t.deadline} IS NOT NULL AND ${calendar(t.deadline)})
    OR (${t.deadlineState} IN ('unklar', 'laufend') AND ${t.deadline} IS NULL)`,
  ),
  check(
    `${name}_amount`,
    sql`(${t.amountState} = 'bekannt'
    AND (${t.amountFromCents} IS NOT NULL OR ${t.amountToCents} IS NOT NULL)
    AND ${cents(t.amountFromCents)} AND ${cents(t.amountToCents)}
    AND (${t.amountFromCents} IS NULL OR ${t.amountToCents} IS NULL OR ${t.amountFromCents} <= ${t.amountToCents}))
    OR (${t.amountState} = 'unklar' AND ${t.amountFromCents} IS NULL AND ${t.amountToCents} IS NULL)`,
  ),
  check(
    `${name}_version`,
    sql`typeof(${t.version}) = 'integer' AND ${t.version} BETWEEN 1 AND 9007199254740991`,
  ),
];

export const treffer = sqliteTable(
  "treffer",
  {
    ...funding(),
    giver: text().notNull(),
    kind: kind().notNull(),
    sourceUrl: text("source_url").notNull(),
    checkedAt: text("checked_at").notNull(),
    rationale: text().notNull(),
    status: text({ enum: trefferStatuses }).notNull().default("neu"),
    rejectionReason: text("rejection_reason"),
    giverId: text("giver_id").references(() => giver.id),
    // Key data of the programme, each empty while unclear.
    fundingType: text("funding_type"),
    fundingRate: integer("funding_rate"),
    ownShare: text("own_share"),
    eligibleCosts: text("eligible_costs"),
    earlyStart: text("early_start", { enum: earlyStarts }),
    reportingDuties: text("reporting_duties"),
    effort: integer(),
    /** What kind of deadline it is, on top of its state. */
    deadlineRule: text("deadline_rule", { enum: deadlineRules }),
    deadlineFrom: text("deadline_from"),
    /** A fixed date that somebody has named as such, empty while the kind is unclear. */
    deadlineFixed: integer("deadline_fixed", { mode: "boolean" }),
  },
  (t) => [
    ...fundingChecks("treffer", t),
    check("treffer_status", sql`${t.status} IN ('neu', 'verfolgt', 'abgelehnt')`),
    check(
      "treffer_rejection",
      sql`(${t.status} = 'abgelehnt' AND ${t.rejectionReason} IS NOT NULL
      AND length(trim(${t.rejectionReason})) > 0) OR (${t.status} != 'abgelehnt' AND ${t.rejectionReason} IS NULL)`,
    ),
    check(
      "treffer_funding_rate",
      sql`${t.fundingRate} IS NULL OR (typeof(${t.fundingRate}) = 'integer' AND ${t.fundingRate} BETWEEN 0 AND 100)`,
    ),
    check("treffer_early_start", sql`${t.earlyStart} IS NULL OR ${t.earlyStart} IN ('ja', 'nein')`),
    check(
      "treffer_effort",
      sql`${t.effort} IS NULL OR (typeof(${t.effort}) = 'integer' AND ${t.effort} BETWEEN 1 AND 5)`,
    ),
    check(
      "treffer_deadline_rule",
      sql`${t.deadlineRule} IS NULL
      OR (${t.deadlineRule} IN ('jaehrlich', 'fenster') AND ${t.deadlineState} = 'bekannt')
      OR (${t.deadlineRule} = 'pausiert' AND ${t.deadlineState} = 'unklar')`,
    ),
    check(
      "treffer_deadline_fixed",
      sql`${t.deadlineFixed} IS NULL
      OR (${t.deadlineFixed} = 1 AND ${t.deadlineState} = 'bekannt' AND ${t.deadlineRule} IS NULL)`,
    ),
    check(
      "treffer_deadline_from",
      sql`${t.deadlineFrom} IS NULL OR (${t.deadlineRule} IS 'fenster' AND ${calendar(t.deadlineFrom)}
      AND ${t.deadlineFrom} <= ${t.deadline})`,
    ),
  ],
);

export const akte = sqliteTable(
  "akte",
  {
    ...funding(),
    giver: text(),
    kind: kind(),
    sourceUrl: text("source_url"),
    checkedAt: text("checked_at"),
    rationale: text(),
    trefferId: text("treffer_id").references(() => treffer.id),
    giverId: text("giver_id").references(() => giver.id),
    ideaId: text("idea_id").references(() => idea.id),
    status: text({ enum: akteStatuses }).notNull().default("entwurf"),
    notes: text().notNull().default(""),
    discardReason: text("discard_reason"),
    external: integer({ mode: "boolean" }).notNull().default(false),
  },
  (t) => [
    ...fundingChecks("akte", t),
    check(
      "akte_status",
      sql`${t.status} IN ('entwurf', 'eingereicht', 'bewilligt', 'abgelehnt', 'abgeschlossen', 'verworfen')`,
    ),
    check(
      "akte_discard",
      sql`(${t.status} = 'verworfen' AND ${t.discardReason} IS NOT NULL
      AND length(trim(${t.discardReason})) > 0) OR (${t.status} != 'verworfen' AND ${t.discardReason} IS NULL)`,
    ),
    check(
      "akte_external",
      sql`${t.external} IN (0, 1) AND (${t.external} = 0 OR ${t.trefferId} IS NULL)`,
    ),
  ],
);
