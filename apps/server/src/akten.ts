import { randomUUID } from "node:crypto";
import { type akteStatuses, transition } from "@zuwendung/foerderung";
import { asc, eq, inArray, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Db } from "./db/open.ts";
import { akte } from "./db/schema.ts";
import { duplicateMatches } from "./duplicates.ts";
import type { createAkte, updateAkte } from "./funding-input.ts";
import { findActor, historyFor, log } from "./protocol.ts";

export type AkteStatus = (typeof akteStatuses)[number];
const active = ["entwurf", "eingereicht", "bewilligt"] as const;

export const aktenService = (db: Db, now: () => number) => ({
  list: (status: AkteStatus | "active" | "all") =>
    db
      .select()
      .from(akte)
      .where(
        status === "active"
          ? inArray(akte.status, active)
          : status === "all"
            ? undefined
            : eq(akte.status, status),
      )
      .orderBy(sql`${akte.deadline} IS NULL`, asc(akte.deadline), asc(akte.name), asc(akte.id))
      .all(),
  get: (id: string) => {
    const row = db.select().from(akte).where(eq(akte.id, id)).get();
    if (!row) return null;
    return { row, history: historyFor(db, id) };
  },
  create: (actorId: string, { confirmDuplicate, ...input }: z.infer<typeof createAkte>) =>
    db.transaction(
      (tx) => {
        const actor = findActor(tx, actorId);
        if (!actor) return { error: "unauthorized" as const };
        const matches = confirmDuplicate ? [] : duplicateMatches(tx, input);
        if (matches.length) return { error: "duplicate" as const, matches };
        const row = tx
          .insert(akte)
          .values({ ...input, id: randomUUID(), external: true })
          .returning()
          .get();
        log(tx, actor, now(), "akte_created", row.id, {
          status: row.status,
          ...(input.notes && { notesChanged: true }),
        });
        return { row };
      },
      { behavior: "immediate" },
    ),
  update: (actorId: string, id: string, { version, ...input }: z.infer<typeof updateAkte>) =>
    db.transaction(
      (tx) => {
        const actor = findActor(tx, actorId);
        if (!actor) return { error: "unauthorized" as const };
        const current = tx.select().from(akte).where(eq(akte.id, id)).get();
        if (!current) return { error: "not_found" as const };
        if (current.version !== version) return { error: "stale_version" as const };
        if (current.trefferId && (!input.sourceUrl || !input.checkedAt))
          return { error: "invalid_input" as const };
        const { notes, ...fields } = input;
        const notesChanged = notes !== current.notes;
        const fieldsChanged = Object.keys(fields).some(
          (key) => fields[key as keyof typeof fields] !== current[key as keyof typeof fields],
        );
        if (!notesChanged && !fieldsChanged) return { row: current };
        const row = tx
          .update(akte)
          .set({ ...input, version: version + 1 })
          .where(eq(akte.id, id))
          .returning()
          .get();
        log(tx, actor, now(), "akte_updated", id, { notesChanged, fieldsChanged });
        return { row };
      },
      { behavior: "immediate" },
    ),
  changeStatus: changeStatus(db, now),
});

const changeStatus =
  (db: Db, now: () => number) =>
  (actorId: string, id: string, version: number, status: AkteStatus, reason?: string) =>
    db.transaction(
      (tx) => {
        const actor = findActor(tx, actorId);
        if (!actor) return { error: "unauthorized" as const };
        const current = tx.select().from(akte).where(eq(akte.id, id)).get();
        if (!current) return { error: "not_found" as const };
        if (current.version !== version) return { error: "stale_version" as const };
        const allowed =
          status === "entwurf" ||
          status === "verworfen" ||
          (current.external && status !== "eingereicht");
        if (
          !allowed ||
          !transition("Akte", current.status, status).ok ||
          (status === "verworfen" && !reason?.trim())
        )
          return { error: "invalid_transition" as const };
        const row = tx
          .update(akte)
          .set({
            status,
            version: version + 1,
            discardReason: status === "verworfen" ? (reason ?? null) : null,
          })
          .where(eq(akte.id, id))
          .returning()
          .get();
        const previousReason = status === "entwurf" ? current.discardReason : reason;
        log(tx, actor, now(), "akte_status", id, {
          status,
          ...(previousReason && { reason: previousReason }),
        });
        return { row };
      },
      { behavior: "immediate" },
    );
