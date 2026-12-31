import { berlinDay, fitCounts } from "@zuwendung/foerderung";
import { and, asc, eq } from "drizzle-orm";
import type { z } from "zod";
import { obligationMatch, programObligation } from "../db/fit-schema.ts";
import type { Db } from "../db/open.ts";
import { akte } from "../db/schema.ts";
import type { ReadDb, WriteDb } from "../dispatch/subject.ts";
import { type Actor, eligibleCase, write } from "../payments/common.ts";
import { log } from "../protocol.ts";
import { insertObligation } from "../reports/obligations.ts";
import { findIdea } from "./ideas.ts";
import type { adoptDuty, discardDuty } from "./input.ts";
import { documentsOf, ratedConditions, readFit } from "./read.ts";

type Duty = typeof programObligation.$inferSelect;
type Adoption = z.infer<typeof adoptDuty>;
type Discarding = z.infer<typeof discardDuty>;
type Fields = Omit<Adoption, "version">;

const programOf = (db: ReadDb, akteId: string) =>
  db.select({ id: akte.trefferId }).from(akte).where(eq(akte.id, akteId)).get()?.id ?? null;

const matchSlot = (akteId: string, dutyId: string) =>
  and(eq(obligationMatch.akteId, akteId), eq(obligationMatch.programObligationId, dutyId));

const findMatch = (db: ReadDb, akteId: string, dutyId: string) =>
  db.select().from(obligationMatch).where(matchSlot(akteId, dutyId)).get();

/** Older decisions carry no version, nobody can tell whether their duty changed since. */
const shownMatch = (db: ReadDb, akteId: string, duty: Duty) => {
  const match = findMatch(db, akteId, duty.id);
  if (!match) return null;
  return { ...match, changedSince: match.dutyVersion !== null && duty.version > match.dutyVersion };
};

/** All expected duties of the programme with the decision of this case, proposals included. */
const list = (db: ReadDb, akteId: string) => {
  const eligible = eligibleCase(db, akteId);
  if ("error" in eligible) return eligible;
  const trefferId = programOf(db, akteId);
  const duties = trefferId
    ? db
        .select()
        .from(programObligation)
        .where(eq(programObligation.trefferId, trefferId))
        .orderBy(asc(programObligation.title), asc(programObligation.id))
        .all()
    : [];
  return {
    rows: duties.map((duty) => ({ ...duty, match: shownMatch(db, akteId, duty) })),
  };
};

/** One open, confirmed duty of the programme this case belongs to, unchanged since it was read. */
const openDuty = (db: ReadDb, akteId: string, dutyId: string, version: number) => {
  const eligible = eligibleCase(db, akteId);
  if ("error" in eligible) return eligible;
  const trefferId = programOf(db, akteId);
  const duty =
    trefferId &&
    db
      .select()
      .from(programObligation)
      .where(and(eq(programObligation.id, dutyId), eq(programObligation.trefferId, trefferId)))
      .get();
  if (!duty) return { error: "not_found" as const };
  if (duty.state !== "bestaetigt") return { error: "locked" as const };
  if (findMatch(db, akteId, dutyId)) return { error: "duplicate" as const };
  return duty.version === version ? { duty } : { error: "stale_version" as const };
};

/** The date and the source come from the notice and do not count as a change. */
const changed = (duty: Duty, fields: Fields) =>
  duty.kind !== fields.kind ||
  duty.title !== fields.title ||
  duty.requirements !== fields.requirements ||
  duty.includeReceipts !== fields.includeReceipts;

const store = (db: WriteDb, values: typeof obligationMatch.$inferInsert) =>
  db.insert(obligationMatch).values(values).returning().get();

const logged = (
  db: WriteDb,
  actor: Actor,
  timestamp: number,
  action: string,
  akteId: string,
  details: { title: string; reason?: string },
) => log(db, actor, timestamp, action, akteId, details);

const decisions = (db: Db, now: () => number) => ({
  adopt: (actorId: string, akteId: string, dutyId: string, { version, ...fields }: Adoption) =>
    write(db, actorId, (tx, actor) => {
      const open = openDuty(tx, akteId, dutyId, version);
      if ("error" in open) return open;
      const timestamp = now();
      const obligation = insertObligation(tx, actor, timestamp, akteId, fields);
      const match = store(tx, {
        akteId,
        programObligationId: dutyId,
        decision: changed(open.duty, fields) ? "geaendert" : "uebernommen",
        reason: null,
        obligationId: obligation.id,
        decidedBy: actor.name,
        decidedAt: timestamp,
        dutyVersion: version,
      });
      return { obligation, match };
    }),
  discard: (actorId: string, akteId: string, dutyId: string, { version, reason }: Discarding) =>
    write(db, actorId, (tx, actor) => {
      const open = openDuty(tx, akteId, dutyId, version);
      if ("error" in open) return open;
      const timestamp = now();
      const match = store(tx, {
        akteId,
        programObligationId: dutyId,
        decision: "verworfen",
        reason,
        obligationId: null,
        decidedBy: actor.name,
        decidedAt: timestamp,
        dutyVersion: version,
      });
      const details = { title: open.duty.title, reason };
      logged(tx, actor, timestamp, "programmpflicht_verworfen", akteId, details);
      return { match };
    }),
  /** Only a discarded duty opens again. An adopted one does so when its obligation is deleted. */
  reopen: (actorId: string, akteId: string, dutyId: string) =>
    write(db, actorId, (tx, actor) => {
      const eligible = eligibleCase(tx, akteId);
      if ("error" in eligible) return eligible;
      const match = findMatch(tx, akteId, dutyId);
      if (!match) return { error: "not_found" as const };
      if (match.decision !== "verworfen") return { error: "locked" as const };
      tx.delete(obligationMatch).where(matchSlot(akteId, dutyId)).run();
      const duty = tx
        .select({ title: programObligation.title })
        .from(programObligation)
        .where(eq(programObligation.id, dutyId))
        .get();
      const details = { title: duty?.title ?? "" };
      logged(tx, actor, now(), "programmpflicht_reopened", akteId, details);
      return { ok: true as const };
    }),
});

export const matchingService = (db: Db, now: () => number) => ({
  list: (akteId: string) => list(db, akteId),
  ...decisions(db, now),
});

/** Idea, conditions for that idea and documents against the deadline of this case. */
export const readCaseFit = (db: ReadDb, akteId: string, timestamp: number) => {
  const record = db.select().from(akte).where(eq(akte.id, akteId)).get();
  if (!record) return null;
  const today = berlinDay(timestamp);
  const fit = record.trefferId ? readFit(db, record.trefferId, timestamp) : null;
  const idea = record.ideaId ? findIdea(db, record.ideaId) : undefined;
  const empty = { today, trefferId: record.trefferId, idea: idea ?? null };
  if (!record.trefferId || !fit) return { ...empty, counts: null, conditions: [], documents: [] };
  const { conditions, assessments } = ratedConditions(db, record.trefferId);
  const {
    excludedIds: _x,
    unclearIds: _u,
    ...counts
  } = fitCounts(conditions, assessments, record.ideaId);
  return {
    ...empty,
    counts,
    conditions: fit.conditions.map((row) => ({
      ...row,
      assessments: row.assessments.filter(
        (entry) => entry.ideaId === (row.kind === "verein" ? null : record.ideaId),
      ),
    })),
    documents: documentsOf(db, record.trefferId, today, record.deadline),
  };
};
