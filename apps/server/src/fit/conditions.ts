import { randomUUID } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import type { z } from "zod";
import { assessment, condition, trefferIdea, trefferPriority } from "../db/fit-schema.ts";
import type { Db } from "../db/open.ts";
import type { ReadDb, WriteDb } from "../dispatch/subject.ts";
import type { Actor } from "../payments/common.ts";
import { log } from "../protocol.ts";
import { countIn, inProgram } from "./common.ts";
import { findIdea } from "./ideas.ts";
import * as input from "./input.ts";
import { profileStateOf } from "./profile.ts";
import { subjectStamp } from "./stamp.ts";

type Condition = typeof condition.$inferSelect;
type State = Condition["state"];
const stateFor = (accessName?: string): State => (accessName ? "vorschlag" : "bestaetigt");
const details = (accessName?: string) => (accessName ? { accessName } : undefined);

const findCondition = (db: ReadDb, trefferId: string, id: string) =>
  db
    .select()
    .from(condition)
    .where(and(eq(condition.id, id), eq(condition.trefferId, trefferId)))
    .get();

export const insertCondition = (
  db: WriteDb,
  actor: Actor,
  timestamp: number,
  trefferId: string,
  fields: z.infer<typeof input.createCondition>,
  accessName?: string,
) => {
  if (countIn(db, condition, trefferId) >= input.limits.conditions)
    return { error: "invalid_input" as const };
  const row = db
    .insert(condition)
    .values({
      ...fields,
      id: randomUUID(),
      trefferId,
      state: stateFor(accessName),
      accessName: accessName ?? null,
    })
    .returning()
    .get();
  log(db, actor, timestamp, "bedingung_created", trefferId, details(accessName));
  return { condition: row };
};

/** New contents raise the version that ratings remember, so they show as changed since. */
export const changeCondition = (
  db: WriteDb,
  actor: Actor,
  timestamp: number,
  row: Condition,
  fields: Pick<Condition, "text" | "source">,
  { state = row.state, accessName }: { state?: State; accessName?: string | undefined } = {},
) => {
  const changes = {
    ...fields,
    state,
    version: row.version + 1,
    contentVersion: row.contentVersion + 1,
  };
  log(db, actor, timestamp, "bedingung_updated", row.trefferId, details(accessName));
  return {
    condition: db.update(condition).set(changes).where(eq(condition.id, row.id)).returning().get(),
  };
};

export const removeCondition = (db: WriteDb, actor: Actor, timestamp: number, row: Condition) => {
  db.delete(condition).where(eq(condition.id, row.id)).run();
  log(db, actor, timestamp, "bedingung_removed", row.trefferId);
  return { ok: true as const };
};

const conditionService = (db: Db, now: () => number) => {
  const change = <T extends object>(
    actorId: string,
    trefferId: string,
    id: string,
    version: number,
    edit: (tx: WriteDb, row: Condition, actor: Actor) => T,
  ) =>
    inProgram(db, actorId, trefferId, (tx, actor) => {
      const row = findCondition(tx, trefferId, id);
      if (!row) return { error: "not_found" as const };
      if (row.version !== version) return { error: "stale_version" as const };
      return edit(tx, row, actor);
    });
  const store = (tx: WriteDb, id: string, changes: Partial<Condition>) =>
    tx.update(condition).set(changes).where(eq(condition.id, id)).returning().get();

  return {
    create: (
      actorId: string,
      trefferId: string,
      fields: z.infer<typeof input.createCondition>,
      accessName?: string,
    ) =>
      inProgram(db, actorId, trefferId, (tx, actor) =>
        insertCondition(tx, actor, now(), trefferId, fields, accessName),
      ),
    update: (
      actorId: string,
      trefferId: string,
      id: string,
      { version, ...fields }: z.infer<typeof input.updateCondition>,
      accessName?: string,
    ) =>
      change(actorId, trefferId, id, version, (tx, row, actor) => {
        // An assistant only ever changes what is still a proposal.
        if (accessName && row.state !== "vorschlag") return { error: "confirmed" as const };
        if (fields.text === row.text && fields.source === row.source) return { condition: row };
        return changeCondition(tx, actor, now(), row, fields, { accessName });
      }),
    confirm: (actorId: string, trefferId: string, id: string, version: number) =>
      change(actorId, trefferId, id, version, (tx, row, actor) => {
        if (row.state === "bestaetigt") return { condition: row };
        log(tx, actor, now(), "bedingung_confirmed", trefferId);
        return { condition: store(tx, id, { state: "bestaetigt", version: version + 1 }) };
      }),
    remove: (actorId: string, trefferId: string, id: string, version: number) =>
      change(actorId, trefferId, id, version, (tx, row, actor) =>
        removeCondition(tx, actor, now(), row),
      ),
  };
};

/**
 * The condition and what it is rated against: the profile for the club, a linked idea for the
 * project. Any other idea answers like an unknown one.
 */
const subjectOf = (db: ReadDb, trefferId: string, conditionId: string, ideaId: string | null) => {
  const row = findCondition(db, trefferId, conditionId);
  if (!row) return { error: "not_found" as const };
  if ((row.kind === "verein") !== (ideaId === null)) return { error: "invalid_input" as const };
  if (ideaId === null) return { row, subjectVersion: profileStateOf(db).version };
  const linked = db
    .select()
    .from(trefferIdea)
    .where(and(eq(trefferIdea.trefferId, trefferId), eq(trefferIdea.ideaId, ideaId)))
    .get();
  const idea = linked && findIdea(db, ideaId);
  return idea ? { row, subjectVersion: idea.contentVersion } : { error: "not_found" as const };
};

const slot = (conditionId: string, ideaId: string | null, state: State) =>
  and(
    eq(assessment.conditionId, conditionId),
    ideaId === null ? isNull(assessment.ideaId) : eq(assessment.ideaId, ideaId),
    eq(assessment.state, state),
  );

type Assessment = typeof assessment.$inferSelect;
const storeAssessment = (
  db: WriteDb,
  current: Assessment | undefined,
  values: Omit<Assessment, "id" | "version">,
) =>
  current
    ? db
        .update(assessment)
        .set({ ...values, version: current.version + 1 })
        .where(eq(assessment.id, current.id))
        .returning()
        .get()
    : db
        .insert(assessment)
        .values({ ...values, id: randomUUID() })
        .returning()
        .get();

type Assess = z.infer<typeof input.assess>;
/** Assistants name the stamp of what they read instead of a version, see `proposeRating`. */
type Rating = Omit<Assess, "subjectVersion"> & Partial<Pick<Assess, "subjectVersion">>;

/**
 * A person sets the confirmed rating, which settles an open proposal. With an access name it is
 * only ever a proposal beside the confirmed one.
 */
export const storeRating = (
  db: WriteDb,
  actor: Actor,
  timestamp: number,
  trefferId: string,
  conditionId: string,
  { version, ideaId, conditionVersion, subjectVersion, ...fields }: Rating,
  accessName?: string,
) => {
  const subject = subjectOf(db, trefferId, conditionId, ideaId);
  if ("error" in subject) return subject;
  const state = stateFor(accessName);
  const current = db
    .select()
    .from(assessment)
    .where(slot(conditionId, ideaId, state))
    .get();
  if (!accessName && (current?.version ?? null) !== version)
    return { error: "stale_version" as const };
  // Read before somebody changed the contents, so it would rate what nobody has seen.
  if (
    conditionVersion !== subject.row.contentVersion ||
    (subjectVersion !== undefined && subjectVersion !== subject.subjectVersion)
  )
    return { error: "stale_version" as const };
  const row = storeAssessment(db, current, {
    ...fields,
    conditionId,
    conditionKind: subject.row.kind,
    ideaId,
    state,
    conditionVersion: subject.row.contentVersion,
    subjectVersion: subject.subjectVersion,
    // Empty for an idea the search could not see then, so releasing it counts as a change.
    searchStamp: subjectStamp(db, "suche", ideaId) ?? "",
    authorName: actor.name,
    accessName: accessName ?? null,
    assessedAt: timestamp,
  });
  if (!accessName)
    db.delete(assessment)
      .where(slot(conditionId, ideaId, "vorschlag"))
      .run();
  log(db, actor, timestamp, "bewertung_set", trefferId, details(accessName));
  return { assessment: row };
};

const assessmentService = (db: Db, now: () => number) => ({
  assess: (
    actorId: string,
    trefferId: string,
    conditionId: string,
    fields: Rating,
    accessName?: string,
  ) =>
    inProgram(db, actorId, trefferId, (tx, actor) =>
      storeRating(tx, actor, now(), trefferId, conditionId, fields, accessName),
    ),
  /** Keeps the versions of the proposal, so a later change still shows. */
  confirm: (
    actorId: string,
    trefferId: string,
    conditionId: string,
    { ideaId, id, version }: z.infer<typeof input.confirmAssessment>,
  ) =>
    inProgram(db, actorId, trefferId, (tx, actor) => {
      const subject = subjectOf(tx, trefferId, conditionId, ideaId);
      if ("error" in subject) return subject;
      const proposal = tx
        .select()
        .from(assessment)
        .where(slot(conditionId, ideaId, "vorschlag"))
        .get();
      if (!proposal) return { error: "not_found" as const };
      if (proposal.id !== id || proposal.version !== version)
        return { error: "stale_version" as const };
      const current = tx
        .select()
        .from(assessment)
        .where(slot(conditionId, ideaId, "bestaetigt"))
        .get();
      const { id: _id, version: _version, ...values } = proposal;
      tx.delete(assessment).where(eq(assessment.id, proposal.id)).run();
      const row = storeAssessment(tx, current, {
        ...values,
        state: "bestaetigt",
        authorName: actor.name,
        assessedAt: now(),
      });
      log(tx, actor, now(), "bewertung_confirmed", trefferId);
      return { assessment: row };
    }),
});

type Priority = typeof trefferPriority.$inferSelect;
const prioritySlot = (trefferId: string, state: State) =>
  and(eq(trefferPriority.trefferId, trefferId), eq(trefferPriority.state, state));

const storePriority = (db: WriteDb, row: Priority) => {
  db.insert(trefferPriority)
    .values(row)
    .onConflictDoUpdate({ target: [trefferPriority.trefferId, trefferPriority.state], set: row })
    .run();
  return row;
};

const priorityService = (db: Db, now: () => number) => ({
  set: (
    actorId: string,
    trefferId: string,
    { version, ...fields }: z.infer<typeof input.priority>,
    accessName?: string,
  ) =>
    inProgram(db, actorId, trefferId, (tx, actor) => {
      const state = stateFor(accessName);
      const current = tx.select().from(trefferPriority).where(prioritySlot(trefferId, state)).get();
      if (!accessName && (current?.version ?? null) !== version)
        return { error: "stale_version" as const };
      const row = storePriority(tx, {
        ...fields,
        trefferId,
        state,
        id: current?.id ?? randomUUID(),
        authorName: actor.name,
        accessName: accessName ?? null,
        setAt: now(),
        version: (current?.version ?? 0) + 1,
      });
      if (!accessName) tx.delete(trefferPriority).where(prioritySlot(trefferId, "vorschlag")).run();
      log(tx, actor, now(), "prioritaet_set", trefferId, details(accessName));
      return { priority: row };
    }),
  confirm: (
    actorId: string,
    trefferId: string,
    { id, version }: z.infer<typeof input.confirmPriority>,
  ) =>
    inProgram(db, actorId, trefferId, (tx, actor) => {
      const read = (state: State) =>
        tx.select().from(trefferPriority).where(prioritySlot(trefferId, state)).get();
      const proposal = read("vorschlag");
      if (!proposal) return { error: "not_found" as const };
      if (proposal.id !== id || proposal.version !== version)
        return { error: "stale_version" as const };
      const current = read("bestaetigt");
      const row = storePriority(tx, {
        ...proposal,
        id: current?.id ?? randomUUID(),
        state: "bestaetigt",
        authorName: actor.name,
        setAt: now(),
        version: (current?.version ?? 0) + 1,
      });
      tx.delete(trefferPriority).where(prioritySlot(trefferId, "vorschlag")).run();
      log(tx, actor, now(), "prioritaet_confirmed", trefferId);
      return { priority: row };
    }),
});

export const fitService = (db: Db, now: () => number) => ({
  conditions: conditionService(db, now),
  assessments: assessmentService(db, now),
  priorities: priorityService(db, now),
});
