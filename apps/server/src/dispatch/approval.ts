import { createHash, randomUUID } from "node:crypto";
import { composeMail, type Mailer } from "../application/mail.ts";
import type { Db } from "../db/open.ts";
import { findActor } from "../protocol.ts";
import { inDelivery } from "./attempts.ts";
import type { Payload, Prepared, ReadDb, Snapshot, Subject } from "./subject.ts";

export const hash = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");

export const snapshotInfo = ({
  id,
  actorId,
  actorName,
  approvedAt,
  checksum,
  messageId,
}: Snapshot) => ({
  id,
  actorId,
  actorName,
  approvedAt,
  checksum,
  messageId,
});

export const snapshotPayload = (snapshot: { payload: string }) =>
  JSON.parse(snapshot.payload) as Payload;

type Approvable = { approvalId: string | null };

/** The approved version, as long as nothing in it changed and the approving person still exists. */
export const validSnapshot = <Draft extends Approvable, V extends Payload["view"]>(
  subject: Subject<Draft, V>,
  db: ReadDb,
  id: string,
  draft: Draft,
  from: string | null,
  checksum?: string,
) => {
  const snapshot = draft.approvalId && subject.snapshot(db, id, draft.approvalId);
  return snapshot &&
    (!checksum || snapshot.checksum === checksum) &&
    findActor(db, snapshot.actorId) &&
    snapshot.sourceHash === subject.sourceHash(draft, from)
    ? snapshot
    : null;
};

/** Once sent, or while nobody knows whether it arrived, that version counts, whatever changes. */
export const handedOver = <Draft extends Approvable, V extends Payload["view"]>(
  subject: Subject<Draft, V>,
  db: ReadDb,
  id: string,
) => {
  const attempt = subject.latest(db, id);
  return attempt?.status === "sent" || inDelivery(attempt)
    ? (subject.snapshot(db, id, attempt?.snapshotId ?? "") ?? null)
    : null;
};

const mailFor = async (
  { view, pdf, files }: Prepared,
  pdfName: string,
  from: string | null,
  approvedAt: number,
) =>
  view.way?.kind === "email" && from && pdf
    ? composeMail(view.way, from, approvedAt, [
        { name: pdfName, type: "application/pdf", content: pdf },
        ...files,
      ])
    : { mime: null, messageId: null };

const store = <Draft extends Approvable, V extends Payload["view"]>(
  subject: Subject<Draft, V>,
  db: Db,
  from: string | null,
  actorId: string,
  id: string,
  snapshot: Omit<Snapshot, "id" | "actorId" | "actorName">,
) =>
  db.transaction(
    (tx) => {
      const actor = findActor(tx, actorId);
      if (!actor) return { error: "unauthorized" as const };
      const latest = subject.read(tx, id);
      if (!latest || subject.sourceHash(latest, from) !== snapshot.sourceHash)
        return { error: "stale_preview" as const };
      if (!subject.editable(latest) || inDelivery(subject.latest(tx, id)))
        return { error: "locked" as const };
      const existing = validSnapshot(subject, tx, id, latest, from, snapshot.checksum);
      if (existing) return { approval: snapshotInfo(existing) };
      const created = { ...snapshot, id: randomUUID(), actorId, actorName: actor.name };
      subject.addSnapshot(tx, id, created);
      subject.log(tx, actor, snapshot.approvedAt, "approved", id);
      return { approval: snapshotInfo(created) };
    },
    { behavior: "immediate" },
  );

export const approvalService = <Draft extends Approvable, V extends Payload["view"]>(
  subject: Subject<Draft, V>,
  db: Db,
  now: () => number,
  mailer?: Mailer,
) => {
  const from = mailer?.from ?? null;
  return {
    read: async (id: string) => {
      const draft = subject.read(db, id);
      return draft && subject.prepare(db, draft, from);
    },
    /** What was handed over, otherwise what is approved right now. */
    packet: (id: string) => {
      const snapshot = handedOver(subject, db, id);
      if (snapshot) return snapshot;
      const draft = subject.read(db, id);
      return draft && validSnapshot(subject, db, id, draft, from);
    },
    approve: async (actorId: string, id: string, checksum: string) => {
      const draft = subject.read(db, id);
      if (!draft) return { error: "not_found" as const };
      const rendered = await subject.prepare(db, draft, from);
      if (rendered.view.checksum !== checksum) return { error: "stale_preview" as const };
      if (rendered.view.openPoints.length)
        return { error: "open_points" as const, openPoints: rendered.view.openPoints };
      // The preview shows the stored checksum, so the bytes that go out have to match it.
      if (
        rendered.view.files.some(
          ({ checksum }, index) => hash(rendered.files[index]?.content ?? "") !== checksum,
        )
      )
        throw new Error("Stored file does not match its checksum");
      const approvedAt = now();
      const contents = rendered.view.files.map((file, index) => [
        file.id,
        rendered.files[index]?.content.toString("base64") ?? "",
      ]);
      const payload: Payload = { view: rendered.view, contents: Object.fromEntries(contents) };
      return store(subject, db, from, actorId, id, {
        approvedAt,
        checksum,
        sourceHash: rendered.sourceHash,
        payload: JSON.stringify(payload),
        pdf: rendered.pdf,
        ...(await mailFor(rendered, subject.pdfName, from, approvedAt)),
      });
    },
    revoke: (actorId: string, id: string, checksum: string) =>
      db.transaction(
        (tx) => {
          const actor = findActor(tx, actorId);
          if (!actor) return { error: "unauthorized" as const };
          const draft = subject.read(tx, id);
          if (!draft) return { error: "not_found" as const };
          if (!subject.editable(draft) || inDelivery(subject.latest(tx, id)))
            return { error: "locked" as const };
          const snapshot = draft.approvalId && subject.snapshot(tx, id, draft.approvalId);
          if (!snapshot || snapshot.checksum !== checksum)
            return { error: "approval_required" as const };
          subject.clearApproval(tx, id);
          subject.log(tx, actor, now(), "revoked", id);
          return { approval: null };
        },
        { behavior: "immediate" },
      ),
  };
};
