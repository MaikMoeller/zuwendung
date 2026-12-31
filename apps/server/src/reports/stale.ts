import { and, eq, isNotNull, notExists, sql } from "drizzle-orm";
import { report, reportSnapshot, reportSubmission } from "../db/report-schema.ts";
import type { WriteDb } from "../dispatch/subject.ts";
import { readReport, reportHash } from "./source.ts";

/**
 * Clears every approval whose report changed. Runs in the transaction of the change, so that
 * changing something back never revives an approval. What was sent stays as it is.
 */
export const dropStaleApprovals = (db: WriteDb) => {
  const approved = db
    .select({
      id: report.obligationId,
      sourceHash: reportSnapshot.sourceHash,
      from: sql<string | null>`json_extract(${reportSnapshot.payload}, '$.view.from')`,
    })
    .from(report)
    .innerJoin(reportSnapshot, eq(reportSnapshot.id, report.approvalId))
    .where(
      and(
        isNotNull(report.approvalId),
        notExists(
          db
            .select({ id: reportSubmission.id })
            .from(reportSubmission)
            .where(
              and(
                eq(reportSubmission.obligationId, report.obligationId),
                eq(reportSubmission.status, "sent"),
              ),
            ),
        ),
      ),
    )
    .all();
  const stale = approved.filter(({ id, sourceHash, from }) => {
    const draft = readReport(db, id);
    return !draft || reportHash(draft, from) !== sourceHash;
  });
  for (const { id } of stale)
    db.update(report).set({ approvalId: null }).where(eq(report.obligationId, id)).run();
  return stale.length > 0;
};

/** Tells whoever caused it that an approval lapsed. */
export const withRevocation = <T extends object>(
  db: WriteDb,
  result: T,
): T | (T & { approvalRevoked: true }) =>
  dropStaleApprovals(db) && !("error" in result) ? { ...result, approvalRevoked: true } : result;
