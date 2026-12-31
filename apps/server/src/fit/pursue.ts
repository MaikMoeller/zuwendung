import { randomUUID } from "node:crypto";
import { type Application, fitCounts, transition } from "@zuwendung/foerderung";
import { and, asc, eq, notInArray } from "drizzle-orm";
import type { z } from "zod";
import { initialApplication } from "../application/draft.ts";
import { application } from "../db/application-schema.ts";
import { trefferIdea } from "../db/fit-schema.ts";
import type { Db } from "../db/open.ts";
import { akte, treffer } from "../db/schema.ts";
import { addQuestion } from "../dispatch/content.ts";
import type { ReadDb, WriteDb } from "../dispatch/subject.ts";
import { write } from "../payments/common.ts";
import { log } from "../protocol.ts";
import { findProgram } from "./common.ts";
import { ensureGiver } from "./giver-link.ts";
import { findIdea } from "./ideas.ts";
import type * as input from "./input.ts";
import { ratedConditions } from "./read.ts";

type Lead = typeof treffer.$inferSelect;
type Request = z.infer<typeof input.pursue>;
/** A case in one of these states no longer runs. */
const closed = ["verworfen", "abgelehnt", "abgeschlossen"] as const;
/** The same bound as for every other question in an application. */
const questionLength = 1000;

export const casesOf = (db: ReadDb, trefferId: string, running = false) =>
  db
    .select({
      id: akte.id,
      name: akte.name,
      status: akte.status,
      ideaId: akte.ideaId,
      deadlineState: akte.deadlineState,
      deadline: akte.deadline,
    })
    .from(akte)
    .where(
      and(
        eq(akte.trefferId, trefferId),
        running ? notInArray(akte.status, [...closed]) : undefined,
      ),
    )
    .orderBy(asc(akte.name), asc(akte.id))
    .all();

/** The idea has to be linked to the programme and still in use. */
const ideaRefusal = (db: ReadDb, trefferId: string, ideaId: string) => {
  const linked = db
    .select()
    .from(trefferIdea)
    .where(and(eq(trefferIdea.trefferId, trefferId), eq(trefferIdea.ideaId, ideaId)))
    .get();
  const idea = linked && findIdea(db, ideaId);
  if (!idea) return { error: "not_found" as const };
  return idea.archivedAt === null ? null : { error: "locked" as const };
};

type Condition = ReturnType<typeof ratedConditions>["conditions"][number];

/** What rules the club or the idea out, and what nobody has settled yet. Proposals are unsettled. */
const openConditions = (db: ReadDb, trefferId: string, ideaId: string | null) => {
  const { conditions, assessments } = ratedConditions(db, trefferId);
  const { excludedIds, unclearIds } = fitCounts(conditions, assessments, ideaId);
  return {
    excluded: conditions.filter((row) => excludedIds.includes(row.id)),
    unclear: [
      ...conditions.filter((row) => unclearIds.includes(row.id)),
      // fitCounts counts proposed conditions apart, here they are simply not settled.
      ...conditions.filter((row) => row.state === "vorschlag"),
    ],
  };
};

/** Shortens the condition, never the request, so that the source stays readable. */
const questionText = (lead: string, { text, source }: Condition) => {
  const tail = ` (Fundstelle: ${source})`;
  const head = `${lead}: ${text}`.slice(0, questionLength - tail.length).toWellFormed();
  return `${head}${tail}`.trim();
};

const askQuestions = (db: WriteDb, akteId: string, questions: string[]) => {
  if (!questions.length) return;
  const content = questions.reduce<Application>((current, question) => {
    const next = addQuestion(question)(current);
    return "error" in next ? current : next;
  }, initialApplication);
  db.insert(application).values({ akteId, content }).run();
};

const insertCase = (db: WriteDb, lead: Lead, request: Request) =>
  db
    .insert(akte)
    .values({
      id: randomUUID(),
      trefferId: lead.id,
      ideaId: request.ideaId,
      name: lead.name,
      giver: lead.giver,
      giverId: ensureGiver(db, lead.giver),
      kind: lead.kind,
      sourceUrl: lead.sourceUrl,
      checkedAt: lead.checkedAt,
      rationale: lead.rationale,
      deadlineState: request.deadlineState,
      deadline: request.deadline,
      amountState: lead.amountState,
      amountFromCents: lead.amountFromCents,
      amountToCents: lead.amountToCents,
    })
    .returning({ id: akte.id })
    .get();

/** Every check before anything is written. */
const check = (db: ReadDb, trefferId: string, request: Request) => {
  const lead = findProgram(db, trefferId);
  if (!lead) return { error: "not_found" as const };
  if (lead.version !== request.version) return { error: "stale_version" as const };
  if (lead.status !== "verfolgt" && !transition("Treffer", lead.status, "verfolgt").ok)
    return { error: "invalid_transition" as const };
  if (request.ideaId !== null) {
    const refused = ideaRefusal(db, trefferId, request.ideaId);
    if (refused) return refused;
  }
  const running = casesOf(db, trefferId, true);
  if (running.length && !request.confirmRunning)
    return { error: "running_case" as const, akten: running };
  const open = openConditions(db, trefferId, request.ideaId);
  if (open.excluded.length && !request.reason)
    return {
      error: "exclusion" as const,
      conditions: open.excluded.map(({ id, kind, text, source }) => ({ id, kind, text, source })),
    };
  return { lead, open };
};

/** The only way from a programme to a case. */
export const pursueService =
  (db: Db, now: () => number) => (actorId: string, trefferId: string, request: Request) =>
    write(db, actorId, (tx, actor) => {
      const checked = check(tx, trefferId, request);
      if ("error" in checked) return checked;
      const { lead, open } = checked;
      const timestamp = now();
      const created = insertCase(tx, lead, request);
      askQuestions(tx, created.id, [
        ...open.excluded.map((row) => questionText("Ausschlussgrund klären", row)),
        ...open.unclear.map((row) => questionText("Ungeklärte Bedingung klären", row)),
      ]);
      const row = tx
        .update(treffer)
        .set({ status: "verfolgt", version: lead.version + 1 })
        .where(eq(treffer.id, trefferId))
        .returning()
        .get();
      const why = request.reason ? { reason: request.reason } : {};
      log(tx, actor, timestamp, "treffer_status", trefferId, {
        status: "verfolgt",
        akteId: created.id,
        ...why,
      });
      log(tx, actor, timestamp, "akte_followed", created.id, { trefferId, ...why });
      return { row, akteId: created.id };
    });
