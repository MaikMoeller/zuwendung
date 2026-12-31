import { and, eq } from "drizzle-orm";
import type { z } from "zod";
import { condition } from "../db/fit-schema.ts";
import type { Db } from "../db/open.ts";
import { treffer } from "../db/schema.ts";
import type { WriteDb } from "../dispatch/subject.ts";
import type { Actor } from "../payments/common.ts";
import { findActor } from "../protocol.ts";
import { insertLead } from "../treffer.ts";
import { insertCondition, storeRating } from "./conditions.ts";
import { findIdea, releasedIdeas } from "./ideas.ts";
import type { createLead, rating } from "./intake-input.ts";
import { insertDocument, insertDuty, linkIdea } from "./program.ts";

/** The search sees an idea with a released field, the writing right every idea in use. */
export type Right = "suche" | "schreiben";

const visible = (db: WriteDb, right: Right, ideaId: string) => {
  if (right === "suche") return releasedIdeas(db).some((entry) => entry.id === ideaId);
  const idea = findIdea(db, ideaId);
  return idea !== undefined && idea.archivedAt === null;
};

export type Proposer = { right: Right; accessName: string };

/** A rating proposal. It links its idea, one the access cannot see answers like an unknown one. */
export const proposeRating = (
  db: WriteDb,
  actor: Actor,
  timestamp: number,
  trefferId: string,
  conditionId: string,
  values: z.infer<typeof rating>,
  { right, accessName }: Proposer,
) => {
  if (values.ideaId !== null) {
    if (!visible(db, right, values.ideaId)) return { error: "not_found" as const };
    // Checked before linking, because a refused rating must not leave the idea behind.
    const rated = db
      .select({ kind: condition.kind })
      .from(condition)
      .where(and(eq(condition.id, conditionId), eq(condition.trefferId, trefferId)))
      .get();
    if (!rated) return { error: "not_found" as const };
    if (rated.kind !== "projekt") return { error: "invalid_input" as const };
    const linked = linkIdea(db, actor, timestamp, trefferId, values.ideaId);
    if ("error" in linked) return linked;
  }
  const fields = { ...values, version: null };
  return storeRating(db, actor, timestamp, trefferId, conditionId, fields, accessName);
};

type Lead = z.infer<typeof createLead>;
type Failure = { error: "not_found" | "invalid_input" | "locked" | "stale_version" };
/** Carries a failure out of the transaction, so that nothing of the request stays. */
const abort = (result: Failure) => Object.assign(new Error("intake aborted"), { result });
const isAbort = (error: unknown): error is ReturnType<typeof abort> =>
  error instanceof Error && error.message === "intake aborted" && "result" in error;
const must = <T extends object>(result: T) => {
  if ("error" in result && result.error) throw abort(result as Failure);
  return result as Exclude<T, { error: string }>;
};

const addParts = (
  db: WriteDb,
  actor: Actor,
  timestamp: number,
  trefferId: string,
  { conditions = [], documents = [], duties = [] }: Lead,
  proposer: Proposer,
) => {
  const { accessName } = proposer;
  for (const { assessments = [], ...fields } of conditions) {
    const { condition } = must(
      insertCondition(db, actor, timestamp, trefferId, fields, accessName),
    );
    for (const values of assessments) {
      if ((fields.kind === "verein") !== (values.ideaId === null))
        throw abort({ error: "invalid_input" });
      must(proposeRating(db, actor, timestamp, trefferId, condition.id, values, proposer));
    }
  }
  for (const document of documents)
    must(
      insertDocument(db, actor, timestamp, trefferId, { ...document, fileId: null }, accessName),
    );
  for (const duty of duties) must(insertDuty(db, actor, timestamp, trefferId, duty, accessName));
};

/** All or nothing: the programme and every part of it in one transaction. */
export const intake =
  (db: Db, now: () => number) => (actorId: string, input: Lead, proposer: Proposer) => {
    const { conditions, documents, duties, ...fields } = input;
    const {
      fundingType,
      fundingRate,
      ownShare,
      eligibleCosts,
      earlyStart,
      reportingDuties,
      effort,
      deadlineRule,
      deadlineFrom,
      deadlineFixed,
      ...lead
    } = fields;
    const keyData = {
      fundingType,
      fundingRate,
      ownShare,
      eligibleCosts,
      earlyStart,
      reportingDuties,
      effort,
      deadlineRule,
      deadlineFrom,
      deadlineFixed: deadlineFixed || undefined,
    };
    try {
      return db.transaction(
        (tx) => {
          const actor = findActor(tx, actorId);
          if (!actor) return { error: "unauthorized" as const };
          const timestamp = now();
          const created = insertLead(tx, actor, timestamp, lead, proposer.accessName);
          if ("error" in created) return created;
          const { id } = created.row;
          if (Object.values(keyData).some((value) => value !== undefined))
            tx.update(treffer).set(keyData).where(eq(treffer.id, id)).run();
          addParts(tx, actor, timestamp, id, input, proposer);
          return { row: tx.select().from(treffer).where(eq(treffer.id, id)).get() ?? created.row };
        },
        { behavior: "immediate" },
      );
    } catch (error) {
      if (isAbort(error)) return error.result;
      throw error;
    }
  };
