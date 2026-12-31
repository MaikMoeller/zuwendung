import type { OpenPoint, ReportOpenPoint, Way } from "@zuwendung/foerderung";
import type { applicationSnapshot, submissions } from "../db/application-schema.ts";
import type { Db } from "../db/open.ts";
import type { Details } from "../db/schema.ts";
import type { findActor } from "../protocol.ts";

export type ReadDb = Pick<Db, "select">;
export type WriteDb = Pick<Db, "select" | "insert" | "update" | "delete">;
export type Actor = NonNullable<ReturnType<typeof findActor>>;

/** Applications and reports keep approved versions and attempts in tables of the same shape. */
export type Snapshot = Omit<typeof applicationSnapshot.$inferSelect, "akteId">;
export type Attempt = Omit<typeof submissions.$inferSelect, "akteId">;

export type Attachment = { name: string; type: string; content: Buffer };
type View = {
  way: Way | null;
  from: string | null;
  checksum: string;
  openPoints: (OpenPoint | ReportOpenPoint)[];
  files: { id: string; name: string; type: string; checksum: string }[];
};
export type Payload<V extends View = View> = { view: V; contents: Record<string, string> };
export type Prepared<V extends View = View> = {
  view: V;
  pdf: Buffer | null;
  sourceHash: string;
  /** Everything besides the PDF, in the order of view.files. */
  files: Attachment[];
};

type Event = "approved" | "revoked" | "sending" | "delivery" | "delivery_resolved";

/** What the shared approval and dispatch need to know about an application or a report. */
export type Subject<Draft extends { approvalId: string | null }, V extends View = View> = {
  pdfName: string;
  read: (db: ReadDb, id: string) => Draft | null;
  /** False once it was handed in or its case or obligation is closed. */
  editable: (draft: Draft) => boolean;
  sourceHash: (draft: Draft, from: string | null) => string;
  prepare: (db: ReadDb, draft: Draft, from: string | null) => Promise<Prepared<V>>;
  snapshot: (db: ReadDb, id: string, snapshotId: string) => Snapshot | undefined;
  addSnapshot: (db: WriteDb, id: string, snapshot: Snapshot) => void;
  clearApproval: (db: WriteDb, id: string) => void;
  latest: (db: ReadDb, id: string) => Attempt | null;
  addAttempt: (db: WriteDb, id: string, attempt: Attempt) => Attempt;
  /** Changes the attempt only while it still has the expected status. */
  updateAttempt: (
    db: WriteDb,
    attempt: Pick<Attempt, "id" | "status">,
    values: Partial<Attempt>,
  ) => Attempt | undefined;
  recordCopy: (db: WriteDb, attemptId: string, status: "sent" | "failed") => void;
  /** Runs in the transaction that records the submission. */
  sent: (db: WriteDb, actor: Actor, id: string, timestamp: number) => void;
  log: (
    db: WriteDb,
    actor: Actor,
    timestamp: number,
    event: Event,
    id: string,
    details?: Details,
  ) => void;
};
