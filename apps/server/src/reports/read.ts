import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { obligation, reportSnapshot, reportSubmission } from "../db/report-schema.ts";
import type { ReadDb } from "../dispatch/subject.ts";

const order = [sql`${obligation.due} IS NULL`, asc(obligation.due), asc(obligation.id)];

export const obligationsFor = (db: ReadDb, akteId: string) =>
  db
    .select()
    .from(obligation)
    .where(eq(obligation.akteId, akteId))
    .orderBy(...order)
    .all();

/** What is left to do when a case is closed. */
export const openObligations = (db: ReadDb, akteId: string) =>
  db
    .select({ id: obligation.id, title: obligation.title, due: obligation.due })
    .from(obligation)
    .where(and(eq(obligation.akteId, akteId), isNull(obligation.fulfilledAt)))
    .orderBy(...order)
    .all();

export const findObligation = (db: ReadDb, akteId: string, id: string) =>
  db
    .select()
    .from(obligation)
    .where(and(eq(obligation.id, id), eq(obligation.akteId, akteId)))
    .get();

export const latestReport = (db: ReadDb, id: string) =>
  db
    .select()
    .from(reportSubmission)
    .where(eq(reportSubmission.obligationId, id))
    .orderBy(desc(sql`rowid`))
    .get() ?? null;

export const readReportSnapshot = (db: ReadDb, id: string, snapshotId: string) =>
  db
    .select()
    .from(reportSnapshot)
    .where(and(eq(reportSnapshot.id, snapshotId), eq(reportSnapshot.obligationId, id)))
    .get();

export const wasApproved = (db: ReadDb, id: string) =>
  Boolean(
    db
      .select({ id: reportSnapshot.id })
      .from(reportSnapshot)
      .where(eq(reportSnapshot.obligationId, id))
      .get(),
  );
