import { randomUUID } from "node:crypto";
import { type akteStatuses, berlinDay, transition } from "@zuwendung/foerderung";
import { asc, eq, inArray, sql } from "drizzle-orm";
import type { z } from "zod";
import { changeLocked } from "./application/draft.ts";
import { application } from "./db/application-schema.ts";
import type { Db } from "./db/open.ts";
import { akte, type Details } from "./db/schema.ts";
import { recordApplicationShift } from "./deadlines/shifts.ts";
import { duplicateMatches } from "./duplicates.ts";
import { ensureGiver } from "./fit/giver-link.ts";
import {
  akteFields,
  type createAkte,
  maxNotesLength,
  type patchAkte,
  type updateAkte,
} from "./funding-input.ts";
import { findActor, historyFor, log } from "./protocol.ts";
import { openObligations } from "./reports/read.ts";
import { dropStaleApprovals } from "./reports/stale.ts";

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
          .values({
            ...input,
            id: randomUUID(),
            external: true,
            giverId: ensureGiver(tx, input.giver),
          })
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
  update: (
    actorId: string,
    id: string,
    { version, notes, ...fields }: z.infer<typeof updateAkte>,
  ) =>
    writeAkte(db, now, actorId, id, version, (current) => {
      if (current.trefferId && (!fields.sourceUrl || !fields.checkedAt))
        return { error: "invalid_input" };
      const notesChanged = notes !== current.notes;
      const fieldsChanged = hasChanges(current, fields);
      return notesChanged || fieldsChanged
        ? { changes: { ...fields, notes }, details: { notesChanged, fieldsChanged } }
        : null;
    }),
  patch: (
    actorId: string,
    accessName: string,
    id: string,
    { version, ...patch }: z.infer<typeof patchAkte>,
  ) =>
    writeAkte(db, now, actorId, id, version, (current) => {
      const fields = Object.fromEntries(
        Object.entries(patch).filter(([, value]) => value !== undefined),
      ) as Partial<Fields>;
      if (!hasChanges(current, fields)) return null;
      if (
        evidenceFields.some((key) => key in fields && fields[key] !== current[key]) &&
        (!fields.sourceUrl || !fields.checkedAt)
      )
        return { error: "evidence_required" };
      const merged = { ...current, ...fields };
      if (
        !akteFields.safeParse(mergedFields(merged)).success ||
        (current.trefferId && (!merged.sourceUrl || !merged.checkedAt))
      )
        return { error: "invalid_input" };
      return { changes: fields, details: { accessName, fieldsChanged: true } };
    }),
  appendNote: (actorId: string, accessName: string, id: string, note: string) =>
    writeAkte(db, now, actorId, id, undefined, (current, timestamp) => {
      const paragraph = `${berlinDay(timestamp)} · ${accessName}\n${note}`;
      const notes = current.notes ? `${current.notes}\n\n${paragraph}` : paragraph;
      if (notes.length > maxNotesLength) return { error: "note_too_long" };
      return { changes: { notes }, details: { accessName, notesChanged: true } };
    }),
  changeStatus: changeStatus(db, now),
});

type Akte = typeof akte.$inferSelect;
type Fields = z.infer<typeof akteFields>;
type Changes = Partial<Fields & { notes: string }>;
type PreparedWrite =
  | { changes: Changes; details: Details }
  | { error: "invalid_input" | "evidence_required" | "note_too_long" }
  | null;

const evidenceFields = [
  "deadlineState",
  "deadline",
  "amountState",
  "amountFromCents",
  "amountToCents",
] as const;

const mergedFields = ({
  name,
  giver,
  kind,
  sourceUrl,
  checkedAt,
  deadlineState,
  deadline,
  amountState,
  amountFromCents,
  amountToCents,
  rationale,
}: Akte): Fields => ({
  name,
  giver,
  kind,
  sourceUrl,
  checkedAt,
  deadlineState,
  deadline,
  amountState,
  amountFromCents,
  amountToCents,
  rationale,
});

const hasChanges = (current: Akte, changes: Changes) =>
  Object.keys(changes).some(
    (key) => changes[key as keyof Changes] !== current[key as keyof Changes],
  );

const writeAkte = (
  db: Db,
  now: () => number,
  actorId: string,
  id: string,
  version: number | undefined,
  prepare: (current: Akte, timestamp: number) => PreparedWrite,
) =>
  db.transaction(
    (tx) => {
      const actor = findActor(tx, actorId);
      if (!actor) return { error: "unauthorized" as const };
      const current = tx.select().from(akte).where(eq(akte.id, id)).get();
      if (!current) return { error: "not_found" as const };
      if (version !== undefined && current.version !== version)
        return { error: "stale_version" as const };
      const timestamp = now();
      const prepared = prepare(current, timestamp);
      if (!prepared) return { row: current };
      if ("error" in prepared) return prepared;
      if (prepared.details.fieldsChanged && changeLocked(tx, id))
        return { error: "locked" as const };
      const previous = tx
        .select({ approvalId: application.approvalId })
        .from(application)
        .where(eq(application.akteId, id))
        .get();
      const row = tx
        .update(akte)
        .set({
          ...prepared.changes,
          // Cleared is not the same as left out: null takes the giver page away as well.
          giverId: ensureGiver(
            tx,
            prepared.changes.giver === undefined ? current.giver : prepared.changes.giver,
          ),
          version: current.version + 1,
        })
        .where(eq(akte.id, id))
        .returning()
        .get();
      recordApplicationShift(tx, current, row);
      log(tx, actor, timestamp, "akte_updated", id, prepared.details);
      const approvalRevoked =
        Boolean(previous?.approvalId) &&
        !tx
          .select({ approvalId: application.approvalId })
          .from(application)
          .where(eq(application.akteId, id))
          .get()?.approvalId;
      const reportRevoked = dropStaleApprovals(tx);
      return { row, ...((approvalRevoked || reportRevoked) && { approvalRevoked: true }) };
    },
    { behavior: "immediate" },
  );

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
        if (changeLocked(tx, id)) return { error: "locked" as const };
        const allowed = status !== "eingereicht";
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
        // Only a hint, closing a case with open obligations is allowed.
        return {
          row,
          ...(status === "abgeschlossen" && { openObligations: openObligations(tx, id) }),
        };
      },
      { behavior: "immediate" },
    );
