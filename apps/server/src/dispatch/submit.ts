import { randomUUID } from "node:crypto";
import type { z } from "zod";
import type * as input from "../application/input.ts";
import type { Delivery, Mailer } from "../application/mail.ts";
import type { Db } from "../db/open.ts";
import { findActor } from "../protocol.ts";
import { snapshotPayload, validSnapshot } from "./approval.ts";
import { inDelivery, submissionStatus, whileRunning } from "./attempts.ts";
import type { Actor, Attempt, Payload, Snapshot, Subject, WriteDb } from "./subject.ts";

type Approvable = { approvalId: string | null };
type Outbox = Pick<
  Subject<Approvable>,
  "updateAttempt" | "addAttempt" | "recordCopy" | "sent" | "log" | "latest" | "snapshot"
>;

const approvedWrite =
  <Draft extends Approvable, V extends Payload["view"]>(
    subject: Subject<Draft, V>,
    db: Db,
    from: string | null,
  ) =>
  <T>(
    actorId: string,
    id: string,
    checksum: string,
    run: (tx: WriteDb, actor: Actor, snapshot: Snapshot) => T,
  ) =>
    db.transaction(
      (tx) => {
        const actor = findActor(tx, actorId);
        if (!actor) return { error: "unauthorized" as const };
        const draft = subject.read(tx, id);
        if (!draft) return { error: "not_found" as const };
        if (!subject.editable(draft) || inDelivery(subject.latest(tx, id)))
          return { error: "locked" as const };
        const snapshot = validSnapshot(subject, tx, id, draft, from, checksum);
        return snapshot ? run(tx, actor, snapshot) : { error: "approval_required" as const };
      },
      { behavior: "immediate" },
    );
type ApprovedWrite = ReturnType<typeof approvedWrite>;

const newAttempt = (snapshot: Snapshot, actor: Actor, startedAt: number) => ({
  id: randomUUID(),
  snapshotId: snapshot.id,
  actorId: actor.id,
  actorName: actor.name,
  startedAt,
  submittedAt: null,
  reference: null,
  resolvedBy: null,
  copyStatus: null,
});

const finish = (
  outbox: Outbox,
  db: Db,
  now: () => number,
  id: string,
  attempt: Attempt,
  actor: Actor,
  status: Delivery,
) =>
  db.transaction(
    (tx) => {
      const timestamp = now();
      const row = outbox.updateAttempt(
        tx,
        attempt,
        status === "sent" ? { status, submittedAt: timestamp, copyStatus: "pending" } : { status },
      );
      if (!row) return null;
      if (status === "sent") outbox.sent(tx, actor, id, timestamp);
      outbox.log(tx, actor, timestamp, "delivery", id, { status });
      return row;
    },
    { behavior: "immediate" },
  );

// The mail may have arrived even if storing that fails, so the attempt must stay resolvable.
const record = (...[outbox, db, now, id, attempt, actor, status]: Parameters<typeof finish>) => {
  try {
    return finish(outbox, db, now, id, attempt, actor, status);
  } catch {
    return finish(outbox, db, now, id, attempt, actor, "uncertain");
  }
};

const deliver = async (mailer: Mailer, from: string, to: string, raw: Buffer) => {
  try {
    return await mailer.deliver({ from, to }, raw);
  } catch {
    return "uncertain" as const;
  }
};

// The original is out and recorded. A copy without a record counts as not confirmed.
const recordCopy = (outbox: Outbox, db: Db, id: string, copyStatus: "sent" | "failed") => {
  try {
    outbox.recordCopy(db, id, copyStatus);
    return true;
  } catch {
    return false;
  }
};

const sendCopy = async (
  outbox: Outbox,
  db: Db,
  submission: Attempt,
  snapshot: { messageId: string | null },
  from: string | null,
  raw: Buffer | null,
  mailer?: Mailer,
) => {
  if (submission.copyStatus !== "pending")
    return { submission: { ...submission, messageId: snapshot.messageId } };
  const copied =
    from && raw && mailer?.from === from && (await deliver(mailer, from, from, raw)) === "sent";
  const copyStatus = copied ? "sent" : "failed";
  return {
    submission: {
      ...submission,
      messageId: snapshot.messageId,
      copyStatus: recordCopy(outbox, db, submission.id, copyStatus) ? copyStatus : "failed",
    },
  };
};

const sendMail =
  (outbox: Outbox, db: Db, now: () => number, withApproval: ApprovedWrite, mailer?: Mailer) =>
  async (actorId: string, id: string, checksum: string) => {
    if (!mailer) return { error: "mail_disabled" as const };
    const prepared = withApproval(actorId, id, checksum, (tx, actor, snapshot) => {
      const { way, from } = snapshotPayload(snapshot).view;
      if (way?.kind !== "email" || !snapshot.mime || !snapshot.messageId || !from)
        return { error: "approval_required" as const };
      const attempt = outbox.addAttempt(tx, id, {
        ...newAttempt(snapshot, actor, now()),
        status: "sending",
        way: "email",
      });
      outbox.log(tx, actor, attempt.startedAt, "sending", id);
      const { mime: raw, messageId } = snapshot;
      return { attempt, actor, from, to: way.recipient, raw, messageId };
    });
    if ("error" in prepared) return prepared;
    const { attempt, actor, from, to, raw, messageId } = prepared;
    return whileRunning(attempt.id, async () => {
      const status = await deliver(mailer, from, to, raw);
      const submission = record(outbox, db, now, id, attempt, actor, status);
      if (!submission) return { error: "locked" as const };
      return sendCopy(outbox, db, submission, { messageId }, from, raw, mailer);
    });
  };

const resolveMail =
  <Draft extends Approvable, V extends Payload["view"]>(
    subject: Subject<Draft, V>,
    db: Db,
    now: () => number,
    mailer?: Mailer,
  ) =>
  async (
    actorId: string,
    id: string,
    { attemptId, arrived }: z.infer<typeof input.resolveSubmission>,
  ) => {
    const resolved = db.transaction(
      (tx) => {
        const actor = findActor(tx, actorId);
        if (!actor) return { error: "unauthorized" as const };
        const draft = subject.read(tx, id);
        if (!draft) return { error: "not_found" as const };
        const attempt = subject.latest(tx, id);
        const timestamp = now();
        if (
          !subject.editable(draft) ||
          attempt?.id !== attemptId ||
          submissionStatus(attempt) !== "uncertain"
        )
          return { error: "locked" as const };
        const status = arrived ? "sent" : "failed";
        const submission = subject.updateAttempt(tx, attempt, {
          status,
          resolvedBy: actorId,
          submittedAt: arrived ? timestamp : null,
          copyStatus: arrived ? "pending" : null,
        });
        if (!submission) return { error: "locked" as const };
        if (arrived) subject.sent(tx, actor, id, timestamp);
        subject.log(tx, actor, timestamp, "delivery_resolved", id, { status });
        return { submission };
      },
      { behavior: "immediate" },
    );
    if ("error" in resolved) return resolved;
    const { submission } = resolved;
    const snapshot = subject.snapshot(db, id, submission.snapshotId);
    return whileRunning(submission.id, () =>
      sendCopy(
        subject,
        db,
        submission,
        { messageId: snapshot?.messageId ?? null },
        snapshot ? snapshotPayload(snapshot).view.from : null,
        snapshot?.mime ?? null,
        mailer,
      ),
    );
  };

const recordSubmission =
  (outbox: Outbox, now: () => number, withApproval: ApprovedWrite) =>
  (
    actorId: string,
    id: string,
    { checksum, submittedAt, reference }: z.infer<typeof input.submitPackage>,
  ) =>
    withApproval(actorId, id, checksum, (tx, actor, snapshot) => {
      const { way } = snapshotPayload(snapshot).view;
      const timestamp = now();
      if (!way || way.kind === "email" || submittedAt > timestamp)
        return { error: "invalid_input" as const };
      const submission = outbox.addAttempt(tx, id, {
        ...newAttempt(snapshot, actor, timestamp),
        way: way.kind,
        status: "sent",
        submittedAt,
        reference: reference ?? null,
      });
      outbox.sent(tx, actor, id, timestamp);
      return { submission };
    });

export const submissionService = <Draft extends Approvable, V extends Payload["view"]>(
  subject: Subject<Draft, V>,
  db: Db,
  now: () => number,
  mailer?: Mailer,
) => {
  const withApproval = approvedWrite(subject, db, mailer?.from ?? null);
  return {
    send: sendMail(subject, db, now, withApproval, mailer),
    resolve: resolveMail(subject, db, now, mailer),
    submit: recordSubmission(subject, now, withApproval),
  };
};
