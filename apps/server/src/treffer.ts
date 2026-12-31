import { randomUUID } from "node:crypto";
import { fittingRule, transition, type trefferStatuses } from "@zuwendung/foerderung";
import { asc, eq, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Db } from "./db/open.ts";
import { akte, treffer } from "./db/schema.ts";
import type { WriteDb } from "./dispatch/subject.ts";
import { duplicateMatches } from "./duplicates.ts";
import { ensureGiver } from "./fit/giver-link.ts";
import type { createTreffer, updateTreffer } from "./funding-input.ts";
import { findActor, historyFor, log } from "./protocol.ts";

export type TrefferStatus = (typeof trefferStatuses)[number];

export const trefferService = (db: Db, now: () => number) => ({
  list: (status: TrefferStatus | "all") =>
    db
      .select()
      .from(treffer)
      .where(status === "all" ? undefined : eq(treffer.status, status))
      .orderBy(
        sql`${treffer.deadline} IS NULL`,
        asc(treffer.deadline),
        asc(treffer.name),
        asc(treffer.id),
      )
      .all(),
  get: (id: string) => {
    const row = db.select().from(treffer).where(eq(treffer.id, id)).get();
    if (!row) return null;
    const linked = db.select({ id: akte.id }).from(akte).where(eq(akte.trefferId, id)).get();
    return { row, akteId: linked?.id, history: historyFor(db, id) };
  },
  create: (
    actorId: string,
    { confirmDuplicate, ...input }: z.infer<typeof createTreffer>,
    accessName?: string,
  ) =>
    db.transaction(
      (tx) => {
        const actor = findActor(tx, actorId);
        if (!actor) return { error: "unauthorized" as const };
        const matches = confirmDuplicate ? [] : duplicateMatches(tx, input);
        if (matches.length) return { error: "duplicate" as const, matches };
        const row = tx
          .insert(treffer)
          .values({ ...input, id: randomUUID(), giverId: ensureGiver(tx, input.giver) })
          .returning()
          .get();
        log(tx, actor, now(), "treffer_created", row.id, accessName ? { accessName } : undefined);
        return { row };
      },
      { behavior: "immediate" },
    ),
  update: (actorId: string, id: string, { version, ...input }: z.infer<typeof updateTreffer>) =>
    db.transaction(
      (tx) => {
        const actor = findActor(tx, actorId);
        if (!actor) return { error: "unauthorized" as const };
        const current = tx.select().from(treffer).where(eq(treffer.id, id)).get();
        if (!current) return { error: "not_found" as const };
        if (current.version !== version) return { error: "stale_version" as const };
        if (current.status !== "neu") return { error: "invalid_transition" as const };
        const row = tx
          .update(treffer)
          .set({
            ...input,
            giverId: ensureGiver(tx, input.giver),
            // A rule that no longer fits the new date is dropped, not carried over.
            ...fittingRule({ ...current, ...input }),
            version: version + 1,
          })
          .where(eq(treffer.id, id))
          .returning()
          .get();
        log(tx, actor, now(), "treffer_updated", id);
        return { row };
      },
      { behavior: "immediate" },
    ),
  changeStatus: changeStatus(db, now),
});

const changeStatus =
  (db: Db, now: () => number) =>
  (actorId: string, id: string, version: number, status: TrefferStatus, reason?: string) =>
    db.transaction(
      (tx) => {
        const actor = findActor(tx, actorId);
        if (!actor) return { error: "unauthorized" as const };
        const current = tx.select().from(treffer).where(eq(treffer.id, id)).get();
        if (!current) return { error: "not_found" as const };
        if (current.version !== version) return { error: "stale_version" as const };
        if (
          !transition("Treffer", current.status, status).ok ||
          (status === "abgelehnt" && !reason?.trim())
        )
          return { error: "invalid_transition" as const };
        const timestamp = now();
        const linked = status === "verfolgt" ? createLinked(tx, current) : undefined;
        const row = tx
          .update(treffer)
          .set({
            status,
            version: version + 1,
            rejectionReason: status === "abgelehnt" ? (reason ?? null) : null,
          })
          .where(eq(treffer.id, id))
          .returning()
          .get();
        const previousReason = status === "neu" ? current.rejectionReason : reason;
        log(tx, actor, timestamp, "treffer_status", id, {
          status,
          ...(previousReason && { reason: previousReason }),
          ...(linked && { akteId: linked.id }),
        });
        if (linked) log(tx, actor, timestamp, "akte_followed", linked.id, { trefferId: id });
        return { row, akteId: linked?.id };
      },
      { behavior: "immediate" },
    );

const createLinked = (db: WriteDb, lead: typeof treffer.$inferSelect) =>
  db
    .insert(akte)
    .values({
      id: randomUUID(),
      trefferId: lead.id,
      name: lead.name,
      giver: lead.giver,
      giverId: ensureGiver(db, lead.giver),
      kind: lead.kind,
      sourceUrl: lead.sourceUrl,
      checkedAt: lead.checkedAt,
      rationale: lead.rationale,
      deadlineState: lead.deadlineState,
      deadline: lead.deadline,
      amountState: lead.amountState,
      amountFromCents: lead.amountFromCents,
      amountToCents: lead.amountToCents,
    })
    .returning({ id: akte.id })
    .get();
