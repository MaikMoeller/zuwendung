import { createHash, randomUUID } from "node:crypto";
import {
  applicationHints,
  berlinDay,
  characterCount,
  costTotals,
  openPoints,
} from "@zuwendung/foerderung";
import { and, eq } from "drizzle-orm";
import { application, applicationSnapshot } from "../db/application-schema.ts";
import type { Db } from "../db/open.ts";
import { findActor, log } from "../protocol.ts";
import {
  changeLocked,
  copyStatus,
  latestSubmission,
  readDraft,
  submissionStatus,
} from "./draft.ts";
import { fileMetadata } from "./file.ts";
import { composeMail, type Mailer } from "./mail.ts";
import { renderApplication } from "./pdf.ts";

export const hash = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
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
export const sourceHash = (draft: Draft, from: string | null) =>
  hash(JSON.stringify(metadata(draft, from)));

const prepare = async (draft: Draft, from: string | null) => {
  const view = metadata(draft, from);
  const { pdf, unsupported } =
    view.way && view.way.kind !== "portal"
      ? await renderApplication({ ...view, club: view.club ?? "unklar" }, draft.content)
      : { pdf: null, unsupported: [] };
  const pdfInfo = pdf && {
    name: "Antrag.pdf",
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
  };
};

type Preview = Awaited<ReturnType<typeof prepare>>["view"];
type SnapshotPayload = { view: Preview; contents: Record<string, string> };
export const snapshotPayload = (snapshot: { payload: string }) =>
  JSON.parse(snapshot.payload) as SnapshotPayload;
export const readSnapshot = (db: Pick<Db, "select">, akteId: string, snapshotId: string) =>
  db
    .select()
    .from(applicationSnapshot)
    .where(and(eq(applicationSnapshot.id, snapshotId), eq(applicationSnapshot.akteId, akteId)))
    .get();

export const validSnapshot = (
  db: Pick<Db, "select">,
  draft: Draft,
  from: string | null,
  checksum?: string,
) => {
  const snapshot = draft.approvalId && readSnapshot(db, draft.record.id, draft.approvalId);
  return snapshot &&
    (!checksum || snapshot.checksum === checksum) &&
    findActor(db, snapshot.actorId) &&
    snapshot.sourceHash === sourceHash(draft, from)
    ? snapshot
    : null;
};

const snapshotInfo = ({
  id,
  actorId,
  actorName,
  approvedAt,
  checksum,
  messageId,
}: typeof applicationSnapshot.$inferSelect) => ({
  id,
  actorId,
  actorName,
  approvedAt,
  checksum,
  messageId,
});

export const publicDraft = (db: Db, id: string, now: number, from: string | null) => {
  const draft = readDraft(db, id);
  if (!draft) return { error: "not_found" as const };
  const attempt = latestSubmission(db, id);
  const approved = validSnapshot(db, draft, from);
  const attemptedSnapshot = attempt && readSnapshot(db, id, attempt.snapshotId);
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
    submission: attempt
      ? {
          ...attempt,
          status: submissionStatus(attempt, now),
          copyStatus: copyStatus(attempt),
          messageId: attemptedSnapshot?.messageId ?? null,
        }
      : null,
  };
};

export const publicPacket = (snapshot: typeof applicationSnapshot.$inferSelect) => ({
  ...snapshotPayload(snapshot).view,
  approval: snapshotInfo(snapshot),
});

export const portalPacket = (db: Db, id: string) => {
  const draft = readDraft(db, id);
  const snapshot = draft && draft.content.way?.kind === "portal" && validSnapshot(db, draft, null);
  if (!snapshot) return { error: "not_found" as const };
  const { files, ...view } = publicPacket(snapshot);
  return { ...view, files: files.map(({ name, type, size }) => ({ name, type, size })) };
};

const readPacket = (db: Db, id: string, from: string | null) => {
  const attempt = latestSubmission(db, id);
  if (attempt?.status === "sent") return readSnapshot(db, id, attempt.snapshotId) ?? null;
  const draft = readDraft(db, id);
  return draft ? validSnapshot(db, draft, from) : null;
};

export const previewService = (db: Db, now: () => number, mailer?: Mailer) => {
  const from = mailer?.from ?? null;
  const read = async (id: string) => {
    const draft = readDraft(db, id);
    if (!draft) return null;
    return prepare(draft, from);
  };
  return {
    read,
    packet: (id: string) => readPacket(db, id, from),
    approve: async (actorId: string, id: string, checksum: string) => {
      const draft = readDraft(db, id);
      if (!draft) return { error: "not_found" as const };
      const rendered = await prepare(draft, from);
      if (rendered.view.checksum !== checksum) return { error: "stale_preview" as const };
      if (rendered.view.openPoints.length)
        return { error: "open_points" as const, openPoints: rendered.view.openPoints };
      const approvedAt = now();
      const { way } = rendered.view;
      const mail =
        way?.kind === "email" && from && rendered.pdf
          ? await composeMail(way, from, approvedAt, [
              { name: "Antrag.pdf", type: "application/pdf", content: rendered.pdf },
              ...draft.files,
            ])
          : { mime: null, messageId: null };
      const payload: SnapshotPayload = {
        view: rendered.view,
        contents: Object.fromEntries(
          draft.files.map((file) => [file.id, file.content.toString("base64")]),
        ),
      };
      return db.transaction(
        (tx) => {
          const actor = findActor(tx, actorId);
          if (!actor) return { error: "unauthorized" as const };
          const latest = readDraft(tx, id);
          if (!latest || sourceHash(latest, from) !== rendered.sourceHash)
            return { error: "stale_preview" as const };
          if (latest.record.status !== "entwurf" || changeLocked(tx, id))
            return { error: "locked" as const };
          const existing = validSnapshot(tx, latest, from, checksum);
          if (existing) return { approval: snapshotInfo(existing) };
          const snapshot = tx
            .insert(applicationSnapshot)
            .values({
              id: randomUUID(),
              akteId: id,
              actorId,
              actorName: actor.name,
              approvedAt,
              checksum,
              sourceHash: rendered.sourceHash,
              payload: JSON.stringify(payload),
              pdf: rendered.pdf,
              ...mail,
            })
            .returning()
            .get();
          tx.update(application)
            .set({ approvalId: snapshot.id })
            .where(eq(application.akteId, id))
            .run();
          log(tx, actor, approvedAt, "antrag_approved", id);
          return { approval: snapshotInfo(snapshot) };
        },
        { behavior: "immediate" },
      );
    },
    revoke: (actorId: string, id: string, checksum: string) =>
      db.transaction(
        (tx) => {
          const actor = findActor(tx, actorId);
          if (!actor) return { error: "unauthorized" as const };
          const draft = readDraft(tx, id);
          if (!draft) return { error: "not_found" as const };
          if (draft.record.status !== "entwurf" || changeLocked(tx, id))
            return { error: "locked" as const };
          const snapshot = draft.approvalId && readSnapshot(tx, id, draft.approvalId);
          if (!snapshot || snapshot.checksum !== checksum)
            return { error: "approval_required" as const };
          tx.update(application).set({ approvalId: null }).where(eq(application.akteId, id)).run();
          log(tx, actor, now(), "antrag_revoked", id);
          return { approval: null };
        },
        { behavior: "immediate" },
      ),
  };
};
