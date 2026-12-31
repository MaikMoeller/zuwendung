import { randomUUID } from "node:crypto";
import { fittingRule } from "@zuwendung/foerderung";
import { and, count, eq, isNull } from "drizzle-orm";
import type { z } from "zod";
import { applicationFile } from "../db/application-schema.ts";
import {
  obligationMatch,
  programDocument,
  programObligation,
  trefferIdea,
} from "../db/fit-schema.ts";
import type { Db } from "../db/open.ts";
import { akte, treffer } from "../db/schema.ts";
import type { ReadDb, WriteDb } from "../dispatch/subject.ts";
import type { Actor } from "../payments/common.ts";
import { log } from "../protocol.ts";
import { countIn, inProgram } from "./common.ts";
import { findIdea } from "./ideas.ts";
import * as input from "./input.ts";

const keyDataService =
  (db: Db, now: () => number) =>
  (actorId: string, trefferId: string, { version, ...fields }: z.infer<typeof input.keyData>) =>
    inProgram(db, actorId, trefferId, (tx, actor, program) => {
      if (program.version !== version) return { error: "stale_version" as const };
      const fixed = fields.deadlineFixed ?? false;
      const row = tx
        .update(treffer)
        .set({
          ...fields,
          ...fittingRule({ ...fields, deadlineFixed: fixed }),
          version: version + 1,
        })
        .where(eq(treffer.id, trefferId))
        .returning()
        .get();
      log(tx, actor, now(), "eckdaten_updated", trefferId);
      return { row };
    });

const linkSlot = (trefferId: string, ideaId: string) =>
  and(eq(trefferIdea.trefferId, trefferId), eq(trefferIdea.ideaId, ideaId));

export const linkIdea = (
  db: WriteDb,
  actor: Actor,
  timestamp: number,
  trefferId: string,
  ideaId: string,
) => {
  const idea = findIdea(db, ideaId);
  if (!idea) return { error: "not_found" as const };
  if (db.select().from(trefferIdea).where(linkSlot(trefferId, ideaId)).get())
    return { ok: true as const };
  if (idea.archivedAt !== null) return { error: "locked" as const };
  const total = db
    .select({ total: count() })
    .from(trefferIdea)
    .where(eq(trefferIdea.trefferId, trefferId))
    .get()?.total;
  if ((total ?? 0) >= input.limits.links) return { error: "invalid_input" as const };
  db.insert(trefferIdea).values({ trefferId, ideaId }).run();
  log(db, actor, timestamp, "idee_linked", trefferId);
  return { ok: true as const };
};

const linkService = (db: Db, now: () => number) => ({
  link: (actorId: string, trefferId: string, ideaId: string) =>
    inProgram(db, actorId, trefferId, (tx, actor) => linkIdea(tx, actor, now(), trefferId, ideaId)),
  /** A link that a case rests on stays. */
  unlink: (actorId: string, trefferId: string, ideaId: string) =>
    inProgram(db, actorId, trefferId, (tx, actor) => {
      const used = tx
        .select({ id: akte.id })
        .from(akte)
        .where(and(eq(akte.trefferId, trefferId), eq(akte.ideaId, ideaId)))
        .get();
      if (used) return { error: "locked" as const };
      const removed = tx.delete(trefferIdea).where(linkSlot(trefferId, ideaId)).returning().get();
      if (!removed) return { error: "not_found" as const };
      log(tx, actor, now(), "idee_unlinked", trefferId);
      return { ok: true as const };
    }),
});

/** Only documents of the club, never an attachment of a case. */
const clubFile = (db: ReadDb, fileId: string | null) =>
  fileId === null ||
  Boolean(
    db
      .select({ id: applicationFile.id })
      .from(applicationFile)
      .where(and(eq(applicationFile.id, fileId), isNull(applicationFile.akteId)))
      .get(),
  );

type Document = typeof programDocument.$inferSelect;

export const insertDocument = (
  db: WriteDb,
  actor: Actor,
  timestamp: number,
  trefferId: string,
  fields: z.infer<typeof input.createDocument>,
  accessName?: string,
) => {
  if (countIn(db, programDocument, trefferId) >= input.limits.documents)
    return { error: "invalid_input" as const };
  if (!clubFile(db, fields.fileId)) return { error: "not_found" as const };
  const row = db
    .insert(programDocument)
    .values({ ...fields, id: randomUUID(), trefferId })
    .returning()
    .get();
  const details = accessName ? { accessName } : undefined;
  log(db, actor, timestamp, "unterlage_created", trefferId, details);
  return { document: row };
};
const documentService = (db: Db, now: () => number) => {
  const change = <T extends object>(
    actorId: string,
    trefferId: string,
    id: string,
    version: number,
    edit: (tx: WriteDb, row: Document, actor: Actor) => T,
  ) =>
    inProgram(db, actorId, trefferId, (tx, actor) => {
      const row = tx
        .select()
        .from(programDocument)
        .where(and(eq(programDocument.id, id), eq(programDocument.trefferId, trefferId)))
        .get();
      if (!row) return { error: "not_found" as const };
      if (row.version !== version) return { error: "stale_version" as const };
      return edit(tx, row, actor);
    });
  return {
    create: (
      actorId: string,
      trefferId: string,
      fields: z.infer<typeof input.createDocument>,
      accessName?: string,
    ) =>
      inProgram(db, actorId, trefferId, (tx, actor) =>
        insertDocument(tx, actor, now(), trefferId, fields, accessName),
      ),
    update: (
      actorId: string,
      trefferId: string,
      id: string,
      { version, ...fields }: z.infer<typeof input.updateDocument>,
    ) =>
      change(actorId, trefferId, id, version, (tx, _row, actor) => {
        if (!clubFile(tx, fields.fileId)) return { error: "not_found" as const };
        const row = tx
          .update(programDocument)
          .set({ ...fields, version: version + 1 })
          .where(eq(programDocument.id, id))
          .returning()
          .get();
        log(tx, actor, now(), "unterlage_updated", trefferId);
        return { document: row };
      }),
    remove: (actorId: string, trefferId: string, id: string, version: number) =>
      change(actorId, trefferId, id, version, (tx, _row, actor) => {
        tx.delete(programDocument).where(eq(programDocument.id, id)).run();
        log(tx, actor, now(), "unterlage_removed", trefferId);
        return { ok: true as const };
      }),
  };
};

type Duty = typeof programObligation.$inferSelect;

export const insertDuty = (
  db: WriteDb,
  actor: Actor,
  timestamp: number,
  trefferId: string,
  fields: z.infer<typeof input.createDuty>,
  accessName?: string,
) => {
  if (countIn(db, programObligation, trefferId) >= input.limits.duties)
    return { error: "invalid_input" as const };
  const row = db
    .insert(programObligation)
    .values({
      ...fields,
      id: randomUUID(),
      trefferId,
      state: accessName ? "vorschlag" : "bestaetigt",
      accessName: accessName ?? null,
    })
    .returning()
    .get();
  const details = accessName ? { accessName } : undefined;
  log(db, actor, timestamp, "programmpflicht_created", trefferId, details);
  return { obligation: row };
};
const dutyService = (db: Db, now: () => number) => {
  const change = <T extends object>(
    actorId: string,
    trefferId: string,
    id: string,
    version: number,
    edit: (tx: WriteDb, row: Duty, actor: Actor) => T,
  ) =>
    inProgram(db, actorId, trefferId, (tx, actor) => {
      const row = tx
        .select()
        .from(programObligation)
        .where(and(eq(programObligation.id, id), eq(programObligation.trefferId, trefferId)))
        .get();
      if (!row) return { error: "not_found" as const };
      if (row.version !== version) return { error: "stale_version" as const };
      return edit(tx, row, actor);
    });
  const store = (tx: WriteDb, id: string, changes: Partial<Duty>) =>
    tx.update(programObligation).set(changes).where(eq(programObligation.id, id)).returning().get();
  return {
    create: (
      actorId: string,
      trefferId: string,
      fields: z.infer<typeof input.createDuty>,
      accessName?: string,
    ) =>
      inProgram(db, actorId, trefferId, (tx, actor) =>
        insertDuty(tx, actor, now(), trefferId, fields, accessName),
      ),
    update: (
      actorId: string,
      trefferId: string,
      id: string,
      { version, ...fields }: z.infer<typeof input.updateDuty>,
    ) =>
      change(actorId, trefferId, id, version, (tx, _row, actor) => {
        log(tx, actor, now(), "programmpflicht_updated", trefferId);
        return { obligation: store(tx, id, { ...fields, version: version + 1 }) };
      }),
    confirm: (actorId: string, trefferId: string, id: string, version: number) =>
      change(actorId, trefferId, id, version, (tx, row, actor) => {
        if (row.state === "bestaetigt") return { obligation: row };
        log(tx, actor, now(), "programmpflicht_confirmed", trefferId);
        return { obligation: store(tx, id, { state: "bestaetigt", version: version + 1 }) };
      }),
    remove: (actorId: string, trefferId: string, id: string, version: number) =>
      change(actorId, trefferId, id, version, (tx, _row, actor) => {
        // A decision of a case rests on this duty.
        const matched = tx
          .select({ id: obligationMatch.akteId })
          .from(obligationMatch)
          .where(eq(obligationMatch.programObligationId, id))
          .get();
        if (matched) return { error: "locked" as const };
        tx.delete(programObligation).where(eq(programObligation.id, id)).run();
        log(tx, actor, now(), "programmpflicht_removed", trefferId);
        return { ok: true as const };
      }),
  };
};

export const programService = (db: Db, now: () => number) => ({
  keyData: keyDataService(db, now),
  ideas: linkService(db, now),
  documents: documentService(db, now),
  duties: dutyService(db, now),
});
