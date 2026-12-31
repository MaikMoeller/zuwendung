import { randomUUID } from "node:crypto";
import {
  aggregator,
  berlinDay,
  type ChangeGroup,
  fittingRule,
  normalize,
} from "@zuwendung/foerderung";
import { and, asc, count, eq, ne } from "drizzle-orm";
import type { z } from "zod";
import { condition } from "../db/fit-schema.ts";
import type { Db } from "../db/open.ts";
import { treffer } from "../db/schema.ts";
import { changeProposal } from "../db/search-schema.ts";
import type { ReadDb, WriteDb } from "../dispatch/subject.ts";
import { findProgram } from "../fit/common.ts";
import { changeCondition, insertCondition, removeCondition } from "../fit/conditions.ts";
import { createCondition } from "../fit/input.ts";
import { casesOf } from "../fit/pursue.ts";
import { type Actor, write } from "../payments/common.ts";
import { log } from "../protocol.ts";
import type { proposeChange } from "./input.ts";

type Program = typeof treffer.$inferSelect;
type Proposal = typeof changeProposal.$inferSelect;
type Request = z.infer<typeof proposeChange>;
type Values = Record<string, unknown>;

/** The columns each group consists of, in the order they are compared and shown. */
const columns = {
  frist: ["deadlineState", "deadline", "deadlineRule", "deadlineFrom", "deadlineFixed"],
  foerderhoehe: ["amountState", "amountFromCents", "amountToCents"],
  foerderart: ["fundingType"],
  foerderquote: ["fundingRate"],
  eigenanteil: ["ownShare"],
  foerderfaehige_kosten: ["eligibleCosts"],
  beginn_vor_bewilligung: ["earlyStart"],
  berichtspflichten: ["reportingDuties"],
} as const satisfies Partial<Record<ChangeGroup, readonly (keyof Program)[]>>;
type Fact = keyof typeof columns;
/**
 * As many as a programme has conditions at most, so nobody has to read an endless list.
 * Figures and dates have one open proposal each, so they never have to wait for conditions.
 */
const maxOpen = 50;
const isFact = (group: ChangeGroup): group is Fact => Object.hasOwn(columns, group);

const pick = (group: Fact, values: Values): Values =>
  Object.fromEntries(
    columns[group].map((key) => [
      key,
      key === "deadlineFixed" ? values[key] === true : (values[key] ?? null),
    ]),
  );
const same = (left: Values, right: Values) => JSON.stringify(left) === JSON.stringify(right);

const conditionOf = (db: ReadDb, trefferId: string, id: string | null) =>
  id === null
    ? undefined
    : db
        .select()
        .from(condition)
        .where(and(eq(condition.id, id), eq(condition.trefferId, trefferId)))
        .get();
const wording = ({ text, source }: { text: string; source: string }) => ({ text, source });

const alreadyListed = (db: ReadDb, trefferId: string, kind: string, text: string) =>
  db
    .select({ kind: condition.kind, text: condition.text })
    .from(condition)
    .where(eq(condition.trefferId, trefferId))
    .all()
    .some((row) => row.kind === kind && normalize(row.text) === normalize(text));

type Draft = Pick<Proposal, "target" | "conditionId" | "oldValue" | "newValue">;
/** Old value from the records, new value from the request, or why there is nothing to propose. */
const draftOf = (db: ReadDb, program: Program, change: Request["change"]) => {
  if (change.group === "bedingung_neu") {
    const { kind, text, source } = change.value;
    if (alreadyListed(db, program.id, kind, text)) return { error: "unchanged" as const };
    const draft: Draft = {
      // Two new conditions are two proposals, the same wording twice is one.
      target: `neu:${kind}:${normalize(text)}`,
      conditionId: null,
      oldValue: {},
      newValue: { kind, text, source },
    };
    return draft;
  }
  if (change.group === "bedingung_geaendert" || change.group === "bedingung_entfallen") {
    const row = conditionOf(db, program.id, change.conditionId);
    if (!row) return { error: "not_found" as const };
    if (row.contentVersion !== change.conditionVersion) return { error: "stale_version" as const };
    const draft: Draft = {
      target: `bedingung:${row.id}`,
      conditionId: row.id,
      oldValue: wording(row),
      newValue: change.group === "bedingung_geaendert" ? wording(change.value) : {},
    };
    return draft;
  }
  const draft: Draft = {
    target: change.group,
    conditionId: null,
    oldValue: pick(change.group, program),
    newValue: pick(change.group, change.value),
  };
  return draft;
};

const openCount = (db: ReadDb, trefferId: string) =>
  db
    .select({ open: count() })
    .from(changeProposal)
    .where(and(eq(changeProposal.trefferId, trefferId), eq(changeProposal.state, "offen")))
    .get()?.open ?? 0;

/** A reworded passage alone does not bring a rejected condition back. */
const repeats = (rejected: Proposal, group: ChangeGroup, { oldValue, newValue }: Draft) => {
  if (rejected.group !== group || !same(rejected.oldValue, oldValue)) return false;
  if (isFact(group) || group === "bedingung_entfallen") return same(rejected.newValue, newValue);
  const before = String(rejected.newValue.text ?? "");
  const now = String(newValue.text ?? "");
  return (
    same(rejected.newValue, newValue) ||
    (normalize(before) === normalize(now) && now !== oldValue.text)
  );
};

const store = (
  db: WriteDb,
  timestamp: number,
  accessName: string,
  { trefferId, change, passage, sourceUrl, checkedAt }: Request,
  draft: Draft,
) => {
  const about = and(
    eq(changeProposal.trefferId, trefferId),
    eq(changeProposal.target, draft.target),
  );
  const open = db
    .select()
    .from(changeProposal)
    .where(and(about, eq(changeProposal.state, "offen")))
    .get();
  // An earlier look at the page says nothing about what was found there since.
  if (open && open.checkedAt > checkedAt) return { error: "older_check" as const };
  if (!open && !isFact(change.group) && openCount(db, trefferId) >= maxOpen)
    return { error: "too_many_changes" as const };
  const proof = { passage, sourceUrl, checkedAt, accessName };
  // Found once more with the same result: it stays the same proposal, so no mail repeats it.
  if (
    open?.group === change.group &&
    same(open.oldValue, draft.oldValue) &&
    same(open.newValue, draft.newValue)
  )
    return db
      .update(changeProposal)
      .set({ ...proof, version: open.version + 1 })
      .where(eq(changeProposal.id, open.id))
      .returning()
      .get();
  if (open)
    db.update(changeProposal)
      .set({ state: "ersetzt", decidedAt: timestamp })
      .where(eq(changeProposal.id, open.id))
      .run();
  return db
    .insert(changeProposal)
    .values({
      ...draft,
      ...proof,
      id: randomUUID(),
      trefferId,
      group: change.group,
      createdAt: timestamp,
    })
    .returning()
    .get();
};

/** Why an assistant's proof does not count: a collection of programmes or a day still to come. */
export const proofRefusal = (sourceUrl: string, checkedAt: string, today: string) => {
  if (aggregator(sourceUrl)) return { error: "aggregator_source" as const };
  return checkedAt > today ? { error: "future_check" as const } : null;
};

/** Never touches the programme itself. */
export const proposeChangeOf =
  (db: Db, now: () => number) => (actorId: string, accessName: string, request: Request) =>
    write(db, actorId, (tx, actor) => {
      const timestamp = now();
      const refusal = proofRefusal(request.sourceUrl, request.checkedAt, berlinDay(timestamp));
      if (refusal) return refusal;
      const program = findProgram(tx, request.trefferId);
      if (!program) return { error: "not_found" as const };
      if (program.status === "abgelehnt") return { error: "program_rejected" as const };
      const draft = draftOf(tx, program, request.change);
      if ("error" in draft) return draft;
      if (same(draft.oldValue, draft.newValue)) return { error: "unchanged" as const };
      const rejected = tx
        .select()
        .from(changeProposal)
        .where(
          and(
            eq(changeProposal.trefferId, program.id),
            eq(changeProposal.target, draft.target),
            eq(changeProposal.state, "verworfen"),
          ),
        )
        .all();
      if (rejected.some((row) => repeats(row, request.change.group, draft)))
        return { error: "already_rejected" as const };
      const row = store(tx, timestamp, accessName, request, draft);
      if ("error" in row) return row;
      log(tx, actor, timestamp, "aenderung_proposed", program.id, {
        accessName,
        title: request.change.group,
      });
      return { change: { id: row.id, group: row.group, old: row.oldValue, new: row.newValue } };
    });

/** False as soon as somebody changed what the proposal was compared with. */
const stillValid = (db: ReadDb, program: Program, row: Proposal) => {
  if (isFact(row.group)) return same(pick(row.group, program), row.oldValue);
  if (row.group === "bedingung_neu")
    return !alreadyListed(db, program.id, String(row.newValue.kind), String(row.newValue.text));
  const current = conditionOf(db, program.id, row.conditionId);
  return current !== undefined && same(wording(current), row.oldValue);
};

const applyCondition = (
  db: WriteDb,
  actor: Actor,
  timestamp: number,
  { trefferId, conditionId, group, newValue }: Proposal,
) => {
  if (group === "bedingung_neu")
    return insertCondition(db, actor, timestamp, trefferId, createCondition.parse(newValue));
  const row = conditionOf(db, trefferId, conditionId);
  if (!row) return { error: "stale_version" as const };
  if (group === "bedingung_entfallen") return removeCondition(db, actor, timestamp, row);
  const fields = createCondition.pick({ text: true, source: true }).parse(newValue);
  // The person has seen exactly this wording, so it counts as confirmed.
  return changeCondition(db, actor, timestamp, row, fields, { state: "bestaetigt" });
};

const factValues = ({ group, newValue }: Proposal): Partial<Program> =>
  group === "frist"
    ? { ...newValue, ...fittingRule(newValue as Parameters<typeof fittingRule>[0]) }
    : newValue;

const openProposal = (db: ReadDb, id: string, version: number) => {
  const row = db.select().from(changeProposal).where(eq(changeProposal.id, id)).get();
  if (!row) return { error: "not_found" as const };
  // Decided by somebody else, replaced by a newer one or with another proof than the person read.
  return row.state === "offen" && row.version === version
    ? { row }
    : { error: "stale_version" as const };
};

const decide = (
  db: WriteDb,
  actor: Actor,
  timestamp: number,
  row: Proposal,
  decision: { state: "angenommen" | "verworfen"; reason?: string | undefined },
) => {
  db.update(changeProposal)
    .set({ ...decision, decidedByName: actor.name, decidedAt: timestamp })
    .where(eq(changeProposal.id, row.id))
    .run();
  const action = decision.state === "angenommen" ? "aenderung_accepted" : "aenderung_rejected";
  log(db, actor, timestamp, action, row.trefferId, {
    title: row.group,
    ...(decision.reason && { reason: decision.reason }),
  });
};

/** Running cases keep their deadline, these ones now differ from the programme. */
const otherDeadlines = (db: ReadDb, trefferId: string, group: ChangeGroup, value: Values) =>
  group === "frist"
    ? casesOf(db, trefferId, true)
        .filter(
          (row) => row.deadlineState !== value.deadlineState || row.deadline !== value.deadline,
        )
        .map(({ ideaId: _, ...row }) => row)
    : [];

export const changeService = (db: Db, now: () => number) => ({
  accept: (actorId: string, id: string, version: number) =>
    write(db, actorId, (tx, actor) => {
      const found = openProposal(tx, id, version);
      if ("error" in found) return found;
      const { row } = found;
      const program = findProgram(tx, row.trefferId);
      if (!program) return { error: "not_found" as const };
      if (program.status === "abgelehnt") return { error: "invalid_transition" as const };
      if (!stillValid(tx, program, row)) return { error: "stale_version" as const };
      const timestamp = now();
      if (!isFact(row.group)) {
        const applied = applyCondition(tx, actor, timestamp, row);
        if ("error" in applied) return applied;
      }
      const updated = tx
        .update(treffer)
        .set({
          ...(isFact(row.group) && factValues(row)),
          ...(row.checkedAt > program.checkedAt && { checkedAt: row.checkedAt }),
          version: program.version + 1,
        })
        .where(eq(treffer.id, program.id))
        .returning()
        .get();
      decide(tx, actor, timestamp, row, { state: "angenommen" });
      return { row: updated, cases: otherDeadlines(tx, program.id, row.group, row.newValue) };
    }),
  reject: (actorId: string, id: string, version: number, reason?: string) =>
    write(db, actorId, (tx, actor) => {
      const found = openProposal(tx, id, version);
      if ("error" in found) return found;
      decide(tx, actor, now(), found.row, { state: "verworfen", reason });
      return { ok: true as const };
    }),
});

/** Everything a person decides about. A rejected programme hides its proposals. */
export const openChanges = (db: ReadDb, trefferId?: string) =>
  db
    .select({ change: changeProposal, program: treffer })
    .from(changeProposal)
    .innerJoin(treffer, eq(treffer.id, changeProposal.trefferId))
    .where(
      and(
        eq(changeProposal.state, "offen"),
        ne(treffer.status, "abgelehnt"),
        trefferId === undefined ? undefined : eq(treffer.id, trefferId),
      ),
    )
    .orderBy(asc(treffer.name), asc(changeProposal.createdAt), asc(changeProposal.id))
    .all()
    .map(({ change, program }) => ({
      id: change.id,
      version: change.version,
      trefferId: program.id,
      trefferName: program.name,
      group: change.group,
      conditionId: change.conditionId,
      /** Null for facts and once the condition is gone. */
      conditionKind:
        change.newValue.kind ?? conditionOf(db, program.id, change.conditionId)?.kind ?? null,
      old: change.oldValue,
      new: change.newValue,
      passage: change.passage,
      sourceUrl: change.sourceUrl,
      checkedAt: change.checkedAt,
      accessName: change.accessName,
      createdAt: change.createdAt,
      /** The programme changed since, so accepting answers with stale_version. */
      outdated: !stillValid(db, program, change),
      cases: otherDeadlines(db, program.id, change.group, change.newValue),
    }));
