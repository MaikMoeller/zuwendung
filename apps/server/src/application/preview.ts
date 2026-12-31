import {
  applicationHints,
  berlinDay,
  characterCount,
  costTotals,
  openPoints,
} from "@zuwendung/foerderung";
import { and, eq, sql } from "drizzle-orm";
import { application, applicationSnapshot, submissions } from "../db/application-schema.ts";
import type { Db } from "../db/open.ts";
import { akte } from "../db/schema.ts";
import { hash, snapshotInfo, snapshotPayload, validSnapshot } from "../dispatch/approval.ts";
import { publicAttempt, watchSending } from "../dispatch/attempts.ts";
import type { ReadDb, Subject } from "../dispatch/subject.ts";
import { log } from "../protocol.ts";
import { latestSubmission, readDraft } from "./draft.ts";
import { fileMetadata } from "./file.ts";
import { renderApplication } from "./pdf.ts";

type Draft = NonNullable<ReturnType<typeof readDraft>>;
const metadata = ({ record, club, content, files, version }: Draft, from: string | null) => ({
  version,
  club,
  name: record.name,
  giver: record.giver,
  deadline: record.deadline,
  ...content,
  from: content.way?.kind === "email" ? from : null,
  files: files.map((file) => ({ ...fileMetadata(file), checksum: hash(file.content) })),
});

const pdfName = "Antrag.pdf";
const prepare = async (draft: Draft, from: string | null) => {
  const view = metadata(draft, from);
  const { pdf, unsupported } =
    view.way && view.way.kind !== "portal"
      ? await renderApplication({ ...view, club: view.club ?? "unklar" }, draft.content)
      : { pdf: null, unsupported: [] };
  const pdfInfo = pdf && {
    name: pdfName,
    type: "application/pdf",
    size: pdf.length,
    checksum: hash(pdf),
  };
  const bytes = view.files.reduce((sum, file) => sum + file.size, pdf?.length ?? 0);
  const points = openPoints(draft.content, { bytes, unsupported });
  const result = {
    ...view,
    pdf: pdfInfo,
    bytes,
    openPoints: points,
    texts: view.texts.map((text) => ({ ...text, characters: characterCount(text.text) })),
    totals: costTotals(view.cost.items),
  };
  return {
    view: { ...result, checksum: hash(JSON.stringify(result)) },
    pdf,
    sourceHash: hash(JSON.stringify(view)),
    files: draft.files,
  };
};

const readSnapshot = (db: ReadDb, akteId: string, snapshotId: string) =>
  db
    .select()
    .from(applicationSnapshot)
    .where(and(eq(applicationSnapshot.id, snapshotId), eq(applicationSnapshot.akteId, akteId)))
    .get();

type View = Awaited<ReturnType<typeof prepare>>["view"];
export const applicationSubject: Subject<Draft, View> = {
  pdfName,
  read: readDraft,
  editable: ({ record }) => record.status === "entwurf",
  sourceHash: (draft, from) => hash(JSON.stringify(metadata(draft, from))),
  prepare: (_db, draft, from) => prepare(draft, from),
  snapshot: readSnapshot,
  addSnapshot: (db, akteId, snapshot) => {
    db.insert(applicationSnapshot)
      .values({ ...snapshot, akteId })
      .run();
    db.update(application)
      .set({ approvalId: snapshot.id })
      .where(eq(application.akteId, akteId))
      .run();
  },
  clearApproval: (db, akteId) => {
    db.update(application).set({ approvalId: null }).where(eq(application.akteId, akteId)).run();
  },
  latest: latestSubmission,
  addAttempt: (db, akteId, attempt) =>
    db
      .insert(submissions)
      .values({ ...attempt, akteId })
      .returning()
      .get(),
  updateAttempt: (db, { id, status }, values) =>
    db
      .update(submissions)
      .set(values)
      .where(and(eq(submissions.id, id), eq(submissions.status, status)))
      .returning()
      .get(),
  recordCopy: (db, id, copyStatus) => {
    db.update(submissions)
      .set({ copyStatus })
      .where(and(eq(submissions.id, id), eq(submissions.copyStatus, "pending")))
      .run();
  },
  sent: (db, actor, id, timestamp) => {
    db.update(akte)
      .set({ status: "eingereicht", version: sql`${akte.version} + 1` })
      .where(eq(akte.id, id))
      .run();
    log(db, actor, timestamp, "akte_status", id, { status: "eingereicht" });
  },
  log: (db, actor, timestamp, event, id, details) =>
    log(db, actor, timestamp, `antrag_${event}`, id, details),
};

export const watchApplications = (db: ReadDb) =>
  watchSending(db.select().from(submissions).where(eq(submissions.status, "sending")).all());

export const publicDraft = (db: Db, id: string, now: number, from: string | null) => {
  const draft = readDraft(db, id);
  if (!draft) return { error: "not_found" as const };
  const attempt = latestSubmission(db, id);
  const approved = validSnapshot(applicationSubject, db, id, draft, from);
  const files = draft.files.map(fileMetadata);
  return {
    ...draft.content,
    version: draft.version,
    status: draft.record.status,
    files,
    texts: draft.content.texts.map((text) => ({ ...text, characters: characterCount(text.text) })),
    totals: costTotals(draft.content.cost.items),
    hints: applicationHints(berlinDay(now), draft.record.deadline, files),
    approval: approved ? snapshotInfo(approved) : null,
    submission:
      attempt && publicAttempt(attempt, readSnapshot(db, id, attempt.snapshotId)?.messageId),
  };
};

export const portalPacket = (db: Db, id: string, hidden = new Set<string>()) => {
  const draft = readDraft(db, id);
  const snapshot =
    draft &&
    draft.content.way?.kind === "portal" &&
    validSnapshot(applicationSubject, db, id, draft, null);
  if (!snapshot) return { error: "not_found" as const };
  const view = snapshotPayload(snapshot).view as View;
  return {
    ...view,
    approval: snapshotInfo(snapshot),
    files: view.files
      .filter((file) => !hidden.has(file.id))
      .map(({ name, type, size }) => ({ name, type, size })),
  };
};
