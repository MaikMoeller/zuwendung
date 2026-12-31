import { randomUUID } from "node:crypto";
import { type Application, maxApplicationBytes } from "@zuwendung/foerderung";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { z } from "zod";
import { application, applicationFile, submissions } from "../db/application-schema.ts";
import type { Db } from "../db/open.ts";
import { akte, club } from "../db/schema.ts";
import { contentEdits } from "../dispatch/content.ts";
import type { ReadDb, WriteDb } from "../dispatch/subject.ts";
import { findActor, log } from "../protocol.ts";
import { fileMetadata, type inspectFile } from "./file.ts";
import type * as input from "./input.ts";

export const initialApplication: Application = {
  way: null,
  texts: [],
  cost: { waived: false, items: [] },
  questions: [],
};
export const changeLocked = (db: ReadDb, akteId: string) =>
  Boolean(
    db
      .select({ id: submissions.id })
      .from(submissions)
      .where(
        and(eq(submissions.akteId, akteId), inArray(submissions.status, ["sending", "uncertain"])),
      )
      .get(),
  );

export const readDraft = (db: ReadDb, id: string) => {
  const record = db.select().from(akte).where(eq(akte.id, id)).get();
  if (!record) return null;
  const draft = db.select().from(application).where(eq(application.akteId, id)).get();
  const identity = db.select({ name: club.name }).from(club).where(eq(club.id, 1)).get();
  const files = db
    .select()
    .from(applicationFile)
    .where(eq(applicationFile.akteId, id))
    .orderBy(applicationFile.id)
    .all();
  return {
    record,
    club: identity?.name ?? null,
    files,
    content: draft?.content ?? initialApplication,
    version: draft?.version ?? 1,
    approvalId: draft?.approvalId ?? null,
  };
};

export const latestSubmission = (db: ReadDb, id: string) =>
  db.select().from(submissions).where(eq(submissions.akteId, id)).orderBy(desc(sql`rowid`)).get() ??
  null;

type Draft = NonNullable<ReturnType<typeof readDraft>>;
type Failure = { error: "not_found" | "invalid_input" | "attachments_too_large" };
type Write = (draft: Draft, tx: WriteDb) => Application | Failure;
type File = NonNullable<ReturnType<typeof inspectFile>>;

const writeDraft =
  (db: Db, now: () => number) =>
  (actorId: string, id: string, version: number, prepare: Write, accessName?: string) =>
    db.transaction(
      (tx) => {
        const actor = findActor(tx, actorId);
        if (!actor) return { error: "unauthorized" as const };
        const current = readDraft(tx, id);
        if (!current) return { error: "not_found" as const };
        if (current.version !== version) return { error: "stale_version" as const };
        if (current.record.status !== "entwurf" || changeLocked(tx, id))
          return { error: "locked" as const };

        // File triggers update the version. Do not initialize a row for an invalid edit.
        const wasNew = !tx
          .select({ id: application.akteId })
          .from(application)
          .where(eq(application.akteId, id))
          .get();
        if (wasNew)
          tx.insert(application).values({ akteId: id, content: initialApplication }).run();
        const next = prepare(current, tx);
        if ("error" in next) {
          if (wasNew) tx.delete(application).where(eq(application.akteId, id)).run();
          return next;
        }
        if (JSON.stringify(next) !== JSON.stringify(current.content))
          tx.update(application).set({ content: next }).where(eq(application.akteId, id)).run();

        const updated = tx.select().from(application).where(eq(application.akteId, id)).get();
        const updatedVersion = updated?.version ?? version;
        if (updatedVersion !== version)
          log(tx, actor, now(), "antrag_updated", id, {
            fieldsChanged: true,
            ...(accessName && { accessName }),
          });
        return {
          version: updatedVersion,
          approvalRevoked: current.approvalId !== null && !updated?.approvalId,
        };
      },
      { behavior: "immediate" },
    );

type WriteDraft = ReturnType<typeof writeDraft>;

const addFile = (
  draft: Draft,
  tx: WriteDb,
  file: Pick<typeof applicationFile.$inferSelect, "name" | "type" | "content">,
  validUntil: string | null,
) => {
  const total = draft.files.reduce((sum, item) => sum + item.content.length, file.content.length);
  if (total > maxApplicationBytes) return { error: "attachments_too_large" as const };
  tx.insert(applicationFile)
    .values({ ...file, id: randomUUID(), akteId: draft.record.id, validUntil })
    .run();
  return draft.content;
};

const costEdits = (write: WriteDraft) => ({
  writeCosts: (
    actor: string,
    id: string,
    { version, items }: z.infer<typeof input.writeCosts>,
    accessName?: string,
  ) =>
    write(
      actor,
      id,
      version,
      ({ content }) => ({
        ...content,
        cost: { waived: items.length ? false : content.cost.waived, items },
      }),
      accessName,
    ),
  waiveCosts: (actor: string, id: string, { version, waived }: z.infer<typeof input.waiveCosts>) =>
    write(actor, id, version, ({ content }) =>
      waived && content.cost.items.length
        ? { error: "invalid_input" }
        : { ...content, cost: { ...content.cost, waived } },
    ),
});

const attachmentEdits = (write: WriteDraft) => ({
  upload: (actor: string, id: string, version: number, file: File) =>
    write(actor, id, version, (draft, tx) => addFile(draft, tx, file, null)),
  selectDocument: (
    actor: string,
    id: string,
    { version, documentId }: z.infer<typeof input.selectDocument>,
    accessName?: string,
    /** Documents that do not exist for whoever asks. */
    hidden?: (tx: ReadDb) => Set<string>,
  ) =>
    write(
      actor,
      id,
      version,
      (draft, tx) => {
        if (hidden?.(tx).has(documentId)) return { error: "not_found" };
        const document = tx
          .select()
          .from(applicationFile)
          .where(and(eq(applicationFile.id, documentId), isNull(applicationFile.akteId)))
          .get();
        return document
          ? addFile(draft, tx, document, document.validUntil)
          : { error: "not_found" };
      },
      accessName,
    ),
  removeFile: (actor: string, id: string, version: number, fileId: string) =>
    write(actor, id, version, (draft, tx) => {
      const file = draft.files.find((entry) => entry.id === fileId);
      if (!file) return { error: "not_found" };
      tx.delete(applicationFile).where(eq(applicationFile.id, file.id)).run();
      return draft.content;
    }),
});

export const draftService = (db: Db, now: () => number) => {
  const write = writeDraft(db, now);
  const edits = contentEdits((actor, id, version, edit, accessName) =>
    write(actor, id, version, ({ content }) => edit(content), accessName),
  );
  return { ...edits, ...costEdits(write), ...attachmentEdits(write) };
};

export const documents = (db: Db) => ({
  list: () =>
    db
      .select({
        id: applicationFile.id,
        name: applicationFile.name,
        type: applicationFile.type,
        size: sql<number>`length(${applicationFile.content})`,
        validUntil: applicationFile.validUntil,
      })
      .from(applicationFile)
      .where(isNull(applicationFile.akteId))
      .orderBy(applicationFile.name, applicationFile.id)
      .all(),
  get: (id: string) =>
    db
      .select()
      .from(applicationFile)
      .where(and(eq(applicationFile.id, id), isNull(applicationFile.akteId)))
      .get(),
  upload: (file: File, validUntil: string | null) => {
    const row = { ...file, id: randomUUID(), validUntil };
    db.insert(applicationFile).values(row).run();
    return { file: fileMetadata(row) };
  },
  update: (id: string, validUntil: string | null) => {
    const result = db
      .update(applicationFile)
      .set({ validUntil })
      .where(and(eq(applicationFile.id, id), isNull(applicationFile.akteId)))
      .returning()
      .get();
    return result ? { file: fileMetadata(result) } : { error: "not_found" as const };
  },
  remove: (id: string) =>
    db
      .delete(applicationFile)
      .where(and(eq(applicationFile.id, id), isNull(applicationFile.akteId)))
      .returning({ id: applicationFile.id })
      .get()
      ? { ok: true }
      : { error: "not_found" as const },
});
