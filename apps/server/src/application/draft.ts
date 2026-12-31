import { randomUUID } from "node:crypto";
import { type Application, maxApplicationBytes } from "@zuwendung/foerderung";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { z } from "zod";
import { application, applicationFile, submissions } from "../db/application-schema.ts";
import type { Db } from "../db/open.ts";
import { akte, club } from "../db/schema.ts";
import { findActor, log } from "../protocol.ts";
import { fileMetadata, type inspectFile } from "./file.ts";
import type * as input from "./input.ts";

type ReadDb = Pick<Db, "select">;
type WriteDb = Pick<Db, "select" | "insert" | "update" | "delete">;

const initial: Application = {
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
    content: draft?.content ?? initial,
    version: draft?.version ?? 1,
    approvalId: draft?.approvalId ?? null,
  };
};

type Attempt = typeof submissions.$inferSelect;
// A mail this process still has in hand may arrive, so nobody may resolve it yet.
const running = new Set<string>();
export const whileRunning = async <T>(id: string, run: () => Promise<T>) => {
  running.add(id);
  try {
    return await run();
  } finally {
    running.delete(id);
  }
};

// During an update a second instance shares the database and cannot see that map. A delivery ends
// after 40 seconds at the latest (mail.ts), so this long after this process first saw it, nobody
// works on it anymore, whoever started it. The outcome was never recorded and a person decides.
// The wall clock may be corrected at any time, so only the time this process has run counts.
const sendLimitMs = 120_000;
const firstSeen = new Map<string, number>();
export const submissionStatus = ({ id, status }: Attempt) => {
  if (status !== "sending" || running.has(id)) return status;
  const uptime = performance.now();
  const since = firstSeen.get(id) ?? uptime;
  firstSeen.set(id, since);
  return uptime - since > sendLimitMs ? "uncertain" : status;
};
/** Starts the wait for deliveries that an earlier or another instance left open. */
export const watchSending = (db: ReadDb) => {
  const open = db.select().from(submissions).where(eq(submissions.status, "sending")).all();
  for (const attempt of open) submissionStatus(attempt);
};
export const copyStatus = ({ id, copyStatus: status }: Attempt) =>
  status === "pending" && !running.has(id) ? "failed" : status;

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
        if (wasNew) tx.insert(application).values({ akteId: id, content: initial }).run();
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

const textEdits = (write: WriteDraft) => ({
  writeText: (
    actor: string,
    id: string,
    edit: z.infer<typeof input.writeText>,
    accessName?: string,
  ) =>
    write(
      actor,
      id,
      edit.version,
      ({ content }) => {
        const { version: _version, position, textId, ...text } = edit;
        const texts = [...content.texts];
        const index = textId ? texts.findIndex((entry) => entry.id === textId) : -1;
        if (textId && index < 0) return { error: "not_found" };
        if (index >= 0) texts.splice(index, 1);
        if (texts.length >= 100 || (position !== undefined && position > texts.length))
          return { error: "invalid_input" };
        texts.splice(position ?? (index < 0 ? texts.length : index), 0, {
          id: textId ?? randomUUID(),
          ...text,
        });
        return { ...content, texts };
      },
      accessName,
    ),
  removeText: (actor: string, id: string, version: number, textId: string) =>
    write(actor, id, version, ({ content }) => {
      const texts = content.texts.filter((entry) => entry.id !== textId);
      return texts.length === content.texts.length ? { error: "not_found" } : { ...content, texts };
    }),
});

const contentEdits = (write: WriteDraft) => ({
  setWay: (actor: string, id: string, { version, way }: z.infer<typeof input.setWay>) =>
    write(actor, id, version, ({ content }) => ({ ...content, way })),
  writeCover: (
    actor: string,
    id: string,
    { version, ...mail }: z.infer<typeof input.writeCover>,
    accessName?: string,
  ) =>
    write(
      actor,
      id,
      version,
      ({ content }) =>
        content.way?.kind === "email"
          ? { ...content, way: { ...content.way, ...mail } }
          : { error: "invalid_input" },
      accessName,
    ),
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
  askQuestion: (
    actor: string,
    id: string,
    { version, question }: z.infer<typeof input.askQuestion>,
    accessName?: string,
  ) =>
    write(
      actor,
      id,
      version,
      ({ content }) =>
        content.questions.length >= 200
          ? { error: "invalid_input" }
          : {
              ...content,
              questions: [
                ...content.questions,
                { id: randomUUID(), question, status: "offen", answer: "" },
              ],
            },
      accessName,
    ),
  resolveQuestion: (
    actor: string,
    id: string,
    questionId: string,
    { version, ...resolution }: z.infer<typeof input.resolveQuestion>,
  ) =>
    write(actor, id, version, ({ content }) =>
      content.questions.some((entry) => entry.id === questionId)
        ? {
            ...content,
            questions: content.questions.map((entry) =>
              entry.id === questionId ? { ...entry, ...resolution } : entry,
            ),
          }
        : { error: "not_found" },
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
  ) =>
    write(
      actor,
      id,
      version,
      (draft, tx) => {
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
  return { ...textEdits(write), ...contentEdits(write), ...attachmentEdits(write) };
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
