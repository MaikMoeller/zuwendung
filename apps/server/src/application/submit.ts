import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import type { z } from "zod";
import { submissions } from "../db/application-schema.ts";
import type { Db } from "../db/open.ts";
import { akte } from "../db/schema.ts";
import { findActor, log } from "../protocol.ts";
import {
  changeLocked,
  latestSubmission,
  readDraft,
  submissionStatus,
  whileRunning,
} from "./draft.ts";
import type * as input from "./input.ts";
import type { Delivery, Mailer } from "./mail.ts";
import { readSnapshot, snapshotPayload, validSnapshot } from "./preview.ts";

type Actor = NonNullable<ReturnType<typeof findActor>>;
type Attempt = typeof submissions.$inferSelect;
const markSubmitted = (
  db: Pick<Db, "update" | "insert">,
  actor: Actor,
  id: string,
  timestamp: number,
) => {
  db.update(akte).set({ status: "eingereicht", version: sqlVersion }).where(eq(akte.id, id)).run();
  log(db, actor, timestamp, "akte_status", id, { status: "eingereicht" });
};
const sqlVersion = sql`${akte.version} + 1`;

export const recoverSubmissions = (db: Db) =>
  db.transaction(
    (tx) => {
      tx.update(submissions)
        .set({ status: "uncertain" })
        .where(eq(submissions.status, "sending"))
        .run();
      tx.update(submissions)
        .set({ copyStatus: "failed" })
        .where(eq(submissions.copyStatus, "pending"))
        .run();
    },
    { behavior: "immediate" },
  );

const approvedWrite =
  (db: Db, from: string | null) =>
  <T>(
    actorId: string,
    id: string,
    checksum: string,
    run: (
      tx: Pick<Db, "insert" | "update">,
      actor: Actor,
      snapshot: NonNullable<ReturnType<typeof validSnapshot>>,
    ) => T,
  ) =>
    db.transaction(
      (tx) => {
        const actor = findActor(tx, actorId);
        if (!actor) return { error: "unauthorized" as const };
        const draft = readDraft(tx, id);
        if (!draft) return { error: "not_found" as const };
        if (draft.record.status !== "entwurf" || changeLocked(tx, id))
          return { error: "locked" as const };
        const snapshot = validSnapshot(tx, draft, from, checksum);
        return snapshot ? run(tx, actor, snapshot) : { error: "approval_required" as const };
      },
      { behavior: "immediate" },
    );

const finish = (db: Db, now: () => number, attempt: Attempt, actor: Actor, status: Delivery) =>
  db.transaction(
    (tx) => {
      const timestamp = now();
      const update =
        status === "sent"
          ? { status, submittedAt: timestamp, copyStatus: "pending" as const }
          : { status };
      const row = tx
        .update(submissions)
        .set(update)
        .where(and(eq(submissions.id, attempt.id), eq(submissions.status, "sending")))
        .returning()
        .get();
      if (!row) return null;
      if (status === "sent") markSubmitted(tx, actor, attempt.akteId, timestamp);
      log(tx, actor, timestamp, "antrag_delivery", attempt.akteId, { status });
      return row;
    },
    { behavior: "immediate" },
  );

// The mail may have arrived even if storing that fails, so the attempt must stay resolvable.
const record = (...[db, now, attempt, actor, status]: Parameters<typeof finish>) => {
  try {
    return finish(db, now, attempt, actor, status);
  } catch {
    return finish(db, now, attempt, actor, "uncertain");
  }
};

const deliver = async (mailer: Mailer, from: string, to: string, raw: Buffer) => {
  try {
    return await mailer.deliver({ from, to }, raw);
  } catch {
    return "uncertain" as const;
  }
};

// The application itself is out and recorded. A copy without a record counts as not confirmed.
const recordCopy = (db: Db, id: string, copyStatus: "sent" | "failed") => {
  try {
    db.update(submissions)
      .set({ copyStatus })
      .where(and(eq(submissions.id, id), eq(submissions.copyStatus, "pending")))
      .run();
    return true;
  } catch {
    return false;
  }
};

const sendCopy = async (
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
      copyStatus: recordCopy(db, submission.id, copyStatus) ? copyStatus : "failed",
    },
  };
};

const sendMail =
  (db: Db, now: () => number, withApproval: ReturnType<typeof approvedWrite>, mailer?: Mailer) =>
  async (actorId: string, id: string, checksum: string) => {
    if (!mailer) return { error: "mail_disabled" as const };
    const prepared = withApproval(actorId, id, checksum, (tx, actor, snapshot) => {
      const { way, from } = snapshotPayload(snapshot).view;
      if (way?.kind !== "email" || !snapshot.mime || !snapshot.messageId || !from)
        return { error: "approval_required" as const };
      const attempt = tx
        .insert(submissions)
        .values({
          id: randomUUID(),
          akteId: id,
          snapshotId: snapshot.id,
          status: "sending",
          way: "email",
          actorId,
          actorName: actor.name,
          startedAt: now(),
        })
        .returning()
        .get();
      log(tx, actor, attempt.startedAt, "antrag_sending", id);
      return {
        attempt,
        actor,
        from,
        to: way.recipient,
        raw: snapshot.mime,
        messageId: snapshot.messageId,
      };
    });
    if ("error" in prepared) return prepared;
    const { attempt, actor, from, to, raw, messageId } = prepared;
    return whileRunning(attempt.id, async () => {
      const status = await deliver(mailer, from, to, raw);
      const submission = record(db, now, attempt, actor, status);
      if (!submission) return { error: "locked" as const };
      return sendCopy(db, submission, { messageId }, from, raw, mailer);
    });
  };

const resolveMail =
  (db: Db, now: () => number, mailer?: Mailer) =>
  async (
    actorId: string,
    id: string,
    { attemptId, arrived }: z.infer<typeof input.resolveSubmission>,
  ) => {
    const resolved = db.transaction(
      (tx) => {
        const actor = findActor(tx, actorId);
        if (!actor) return { error: "unauthorized" as const };
        const draft = readDraft(tx, id);
        if (!draft) return { error: "not_found" as const };
        const attempt = latestSubmission(tx, id);
        const timestamp = now();
        if (
          draft.record.status !== "entwurf" ||
          attempt?.id !== attemptId ||
          submissionStatus(attempt, timestamp) !== "uncertain"
        )
          return { error: "locked" as const };
        const status = arrived ? "sent" : "failed";
        const submission = tx
          .update(submissions)
          .set({
            status,
            resolvedBy: actorId,
            submittedAt: arrived ? timestamp : null,
            copyStatus: arrived ? "pending" : null,
          })
          .where(eq(submissions.id, attemptId))
          .returning()
          .get();
        if (arrived) markSubmitted(tx, actor, id, timestamp);
        log(tx, actor, timestamp, "antrag_delivery_resolved", id, { status });
        return { submission };
      },
      { behavior: "immediate" },
    );
    if ("error" in resolved) return resolved;
    const { submission } = resolved;
    const snapshot = readSnapshot(db, id, submission.snapshotId);
    return whileRunning(submission.id, () =>
      sendCopy(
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
  (now: () => number, withApproval: ReturnType<typeof approvedWrite>) =>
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
      const submission = tx
        .insert(submissions)
        .values({
          id: randomUUID(),
          akteId: id,
          snapshotId: snapshot.id,
          way: way.kind,
          status: "sent",
          startedAt: timestamp,
          submittedAt,
          reference: reference ?? null,
          actorId,
          actorName: actor.name,
        })
        .returning()
        .get();
      markSubmitted(tx, actor, id, timestamp);
      return { submission };
    });

export const submissionService = (db: Db, now: () => number, mailer?: Mailer) => {
  const withApproval = approvedWrite(db, mailer?.from ?? null);
  return {
    send: sendMail(db, now, withApproval, mailer),
    resolve: resolveMail(db, now, mailer),
    submit: recordSubmission(now, withApproval),
  };
};
