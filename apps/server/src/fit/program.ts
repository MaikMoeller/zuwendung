import { randomUUID } from "node:crypto";
import { fittingRule } from "@zuwendung/foerderung";
import { and, count, eq, isNull } from "drizzle-orm";
import type { z } from "zod";
import { applicationFile } from "../db/application-schema.ts";
import { programDocument, programObligation, trefferIdea } from "../db/fit-schema.ts";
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
      const row = tx
        .update(treffer)
        .set({ ...fields, ...fittingRule(fields), version: version + 1 })
        .where(eq(treffer.id, trefferId))
        .returning()
        .get();
      log(tx, actor, now(), "eckdaten_updated", trefferId);
      return { row };
    });

const linkSlot = (trefferId: string, ideaId: string) =>
  and(eq(trefferIdea.trefferId, trefferId), eq(trefferIdea.ideaId, ideaId));

const linkService = (db: Db, now: () => number) => ({
  link: (actorId: string, trefferId: string, ideaId: string) =>
    inProgram(db, actorId, trefferId, (tx, actor) => {
      const idea = findIdea(tx, ideaId);
      if (!idea) return { error: "not_found" as const };
      if (tx.select().from(trefferIdea).where(linkSlot(trefferId, ideaId)).get())
        return { ok: true as const };
      if (idea.archivedAt !== null) return { error: "locked" as const };
      const total = tx
        .select({ total: count() })
        .from(trefferIdea)
        .where(eq(trefferIdea.trefferId, trefferId))
        .get()?.total;
      if ((total ?? 0) >= input.limits.links) return { error: "invalid_input" as const };
      tx.insert(trefferIdea).values({ trefferId, ideaId }).run();
      log(tx, actor, now(), "idee_linked", trefferId);
      return { ok: true as const };
    }),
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
      inProgram(db, actorId, trefferId, (tx, actor) => {
        if (countIn(tx, programDocument, trefferId) >= input.limits.documents)
          return { error: "invalid_input" as const };
        if (!clubFile(tx, fields.fileId)) return { error: "not_found" as const };
        const row = tx
          .insert(programDocument)
          .values({ ...fields, id: randomUUID(), trefferId })
          .returning()
          .get();
        log(
          tx,
          actor,
          now(),
          "unterlage_created",
          trefferId,
          accessName ? { accessName } : undefined,
        );
        return { document: row };
      }),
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
      inProgram(db, actorId, trefferId, (tx, actor) => {
        if (countIn(tx, programObligation, trefferId) >= input.limits.duties)
          return { error: "invalid_input" as const };
        const row = tx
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
        log(
          tx,
          actor,
          now(),
          "programmpflicht_created",
          trefferId,
          accessName ? { accessName } : undefined,
        );
        return { obligation: row };
      }),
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
