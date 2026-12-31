import { asc, eq } from "drizzle-orm";
import { condition, programObligation } from "../db/fit-schema.ts";
import type { Db } from "../db/open.ts";
import type { treffer } from "../db/schema.ts";

/**
 * What assistants see of a programme. Built field by field, so that a new column stays internal:
 * no identifiers of funders or files, no ratings, priorities, ideas or cases.
 */
export const leadView = (db: Db, row: typeof treffer.$inferSelect) => ({
  id: row.id,
  version: row.version,
  status: row.status,
  rejectionReason: row.rejectionReason,
  name: row.name,
  giver: row.giver,
  kind: row.kind,
  sourceUrl: row.sourceUrl,
  checkedAt: row.checkedAt,
  rationale: row.rationale,
  deadlineState: row.deadlineState,
  deadline: row.deadline,
  deadlineRule: row.deadlineRule,
  deadlineFrom: row.deadlineFrom,
  deadlineFixed: row.deadlineFixed,
  amountState: row.amountState,
  amountFromCents: row.amountFromCents,
  amountToCents: row.amountToCents,
  fundingType: row.fundingType,
  fundingRate: row.fundingRate,
  ownShare: row.ownShare,
  eligibleCosts: row.eligibleCosts,
  earlyStart: row.earlyStart,
  reportingDuties: row.reportingDuties,
  effort: row.effort,
  conditions: db
    .select({
      id: condition.id,
      contentVersion: condition.contentVersion,
      kind: condition.kind,
      text: condition.text,
      source: condition.source,
      state: condition.state,
    })
    .from(condition)
    .where(eq(condition.trefferId, row.id))
    .orderBy(asc(condition.kind), asc(condition.id))
    .all(),
  duties: db
    .select({
      kind: programObligation.kind,
      title: programObligation.title,
      timing: programObligation.timing,
      source: programObligation.source,
      requirements: programObligation.requirements,
      includeReceipts: programObligation.includeReceipts,
      state: programObligation.state,
    })
    .from(programObligation)
    .where(eq(programObligation.trefferId, row.id))
    .orderBy(asc(programObligation.title), asc(programObligation.id))
    .all(),
});
