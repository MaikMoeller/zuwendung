import { characterCount, reportHints, reportOpenPoints } from "@zuwendung/foerderung";
import { and, eq, inArray } from "drizzle-orm";
import type { Db } from "../db/open.ts";
import { receipt } from "../db/payment-schema.ts";
import { obligation, report, reportSnapshot, reportSubmission } from "../db/report-schema.ts";
import { handedOver, hash, snapshotInfo, validSnapshot } from "../dispatch/approval.ts";
import { publicAttempt, watchSending } from "../dispatch/attempts.ts";
import type { ReadDb, Subject } from "../dispatch/subject.ts";
import { log } from "../protocol.ts";
import { fulfilBySending } from "./obligations.ts";
import { renderReport } from "./pdf.ts";
import { latestReport, obligationsFor, readReportSnapshot } from "./read.ts";
import { type ReportDraft, readReport, reportHash, reportMetadata } from "./source.ts";

const pdfName = "Bericht.pdf";

const receiptFiles = (db: ReadDb, files: { id: string; name: string; type: string }[]) => {
  const rows = files.length
    ? db
        .select({ id: receipt.id, content: receipt.content })
        .from(receipt)
        .where(
          inArray(
            receipt.id,
            files.map(({ id }) => id),
          ),
        )
        .all()
    : [];
  const contents = new Map(rows.map(({ id, content }) => [id, content]));
  return files.map(({ id, name, type }) => ({
    name,
    type,
    content: contents.get(id) ?? Buffer.alloc(0),
  }));
};

const openPointsOf = (draft: ReportDraft, document: { bytes: number; unsupported: string[] }) =>
  reportOpenPoints(
    { ...draft.contained, kind: draft.obligation.kind, content: draft.content },
    document,
  );
const hintsOf = ({ contained: { notice, figures }, checks }: ReportDraft) =>
  reportHints({ from: notice.periodFrom, to: notice.periodTo }, figures, checks);

const render = async (draft: ReportDraft, from: string | null) => {
  const view = reportMetadata(draft, from);
  const { pdf, unsupported } = await renderReport(view);
  const bytes = view.files.reduce((sum, file) => sum + file.size, pdf?.length ?? 0);
  return { view, pdf, bytes, openPoints: openPointsOf(draft, { bytes, unsupported }) };
};

const prepare = async (db: ReadDb, draft: ReportDraft, from: string | null) => {
  const { view, pdf, bytes, openPoints } = await render(draft, from);
  const result = {
    ...view,
    pdf: pdf && { name: pdfName, type: "application/pdf", size: pdf.length, checksum: hash(pdf) },
    bytes,
    openPoints,
    texts: view.texts.map((text) => ({ ...text, characters: characterCount(text.text) })),
  };
  return {
    // Hints are not part of what is approved, so they stay out of the checksum.
    view: { ...result, checksum: hash(JSON.stringify(result)), hints: hintsOf(draft) },
    pdf,
    sourceHash: hash(JSON.stringify(view)),
    files: receiptFiles(db, view.files),
  };
};
type View = Awaited<ReturnType<typeof prepare>>["view"];

const caseOf = (db: ReadDb, id: string) =>
  db
    .select({ akteId: obligation.akteId, title: obligation.title })
    .from(obligation)
    .where(eq(obligation.id, id))
    .get();

export const reportSubject: Subject<ReportDraft, View> = {
  pdfName,
  read: readReport,
  editable: ({ obligation }) => obligation.fulfilledAt === null,
  sourceHash: reportHash,
  prepare,
  snapshot: readReportSnapshot,
  addSnapshot: (db, obligationId, { pdf, ...snapshot }) => {
    if (!pdf) throw new Error("Missing report PDF");
    db.insert(reportSnapshot)
      .values({ ...snapshot, pdf, obligationId })
      .run();
    db.update(report)
      .set({ approvalId: snapshot.id })
      .where(eq(report.obligationId, obligationId))
      .run();
  },
  clearApproval: (db, obligationId) => {
    db.update(report).set({ approvalId: null }).where(eq(report.obligationId, obligationId)).run();
  },
  latest: latestReport,
  addAttempt: (db, obligationId, attempt) =>
    db
      .insert(reportSubmission)
      .values({ ...attempt, obligationId })
      .returning()
      .get(),
  updateAttempt: (db, { id, status }, values) =>
    db
      .update(reportSubmission)
      .set(values)
      .where(and(eq(reportSubmission.id, id), eq(reportSubmission.status, status)))
      .returning()
      .get(),
  recordCopy: (db, id, copyStatus) => {
    db.update(reportSubmission)
      .set({ copyStatus })
      .where(and(eq(reportSubmission.id, id), eq(reportSubmission.copyStatus, "pending")))
      .run();
  },
  sent: fulfilBySending,
  log: (db, actor, timestamp, event, id, details) => {
    const row = caseOf(db, id);
    if (row)
      log(db, actor, timestamp, `bericht_${event}`, row.akteId, { title: row.title, ...details });
  },
};

export const watchReports = (db: ReadDb) =>
  watchSending(
    db.select().from(reportSubmission).where(eq(reportSubmission.status, "sending")).all(),
  );

const stateOf = (db: ReadDb, draft: ReportDraft, from: string | null) => {
  const { id } = draft.obligation;
  const attempt = latestReport(db, id);
  const approved =
    handedOver(reportSubject, db, id) ?? validSnapshot(reportSubject, db, id, draft, from);
  return {
    approval: approved ? snapshotInfo(approved) : null,
    submission:
      attempt && publicAttempt(attempt, readReportSnapshot(db, id, attempt.snapshotId)?.messageId),
  };
};

/** The report as people and assistants work on it. */
const workingCopy = async (draft: ReportDraft, from: string | null) => {
  const { view, bytes, openPoints } = await render(draft, from);
  const { fulfilled: _fulfilled, ...duty } = view.obligation;
  return {
    ...view,
    obligation: { ...duty, fulfilledAt: draft.obligation.fulfilledAt },
    explanations: draft.content.explanations,
    texts: view.texts.map((text) => ({ ...text, characters: characterCount(text.text) })),
    bytes,
    openPoints,
    hints: hintsOf(draft),
  };
};

/** What was handed over, even if payments or the notice changed since. */
const handedOverCopy = (draft: ReportDraft, snapshot: { payload: string }) => {
  const { view } = JSON.parse(snapshot.payload) as { view: View };
  const { pdf: _pdf, checksum: _checksum, ...copy } = view;
  const { fulfilled: _fulfilled, ...duty } = copy.obligation;
  return { ...copy, obligation: { ...duty, fulfilledAt: draft.obligation.fulfilledAt } };
};

export const publicReport = async (db: Db, id: string, from: string | null = null) => {
  const draft = readReport(db, id);
  if (!draft) return { error: "not_found" as const };
  const snapshot = handedOver(reportSubject, db, id);
  const copy = snapshot ? handedOverCopy(draft, snapshot) : await workingCopy(draft, from);
  return { ...copy, ...stateOf(db, draft, from) };
};

/** Obligations of a case with the state of their reports. */
export const publicObligations = (db: Db, akteId: string, from: string | null) =>
  obligationsFor(db, akteId).flatMap((row) => {
    const draft = readReport(db, row.id);
    if (!draft) return [];
    const { approval, submission } = stateOf(db, draft, from);
    return [
      {
        ...row,
        report: {
          approved: approval !== null,
          submission: submission && {
            status: submission.status,
            way: submission.way,
            submittedAt: submission.submittedAt,
          },
        },
      },
    ];
  });
