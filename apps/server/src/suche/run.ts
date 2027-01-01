import { berlinDay, partDue, type Rhythm, runOverdue } from "@zuwendung/foerderung";
import { desc } from "drizzle-orm";
import type { z } from "zod";
import type { Db } from "../db/open.ts";
import { searchPart, searchRun, searchSetting } from "../db/search-schema.ts";
import type { ReadDb, WriteDb } from "../dispatch/subject.ts";
import { releasedIdeas } from "../fit/ideas.ts";
import { proposeRating } from "../fit/intake.ts";
import type { Right } from "../fit/stamp.ts";
import { write } from "../payments/common.ts";
import { log } from "../protocol.ts";
import type * as input from "./input.ts";
import { limits } from "./input.ts";
import { openPairs } from "./pairs.ts";
import { settingOf } from "./setting.ts";
import { sourceRows, storeChecks } from "./sources.ts";

const exportParts = [
  { key: "export_bund", rhythm: "woechentlich" },
  { key: "export_land", rhythm: "monatlich" },
  { key: "export_eu", rhythm: "monatlich" },
] as const satisfies { key: string; rhythm: Rhythm }[];

const lastRun = (db: ReadDb) =>
  db.select().from(searchRun).orderBy(desc(searchRun.id)).limit(1).get();

/** The id of the last run when the next one is missing. A pause ends the waiting. */
export const missingSince = (db: ReadDb, today: string) => {
  const run = lastRun(db);
  const { paused, resumedOn } = settingOf(db);
  if (!run || paused) return null;
  const since = resumedOn !== null && resumedOn > run.day ? resumedOn : run.day;
  return runOverdue(today, since) ? { runId: run.id, day: run.day, since } : null;
};

/** The exports and one web search per released idea. A new idea was never searched for. */
const dueParts = (db: ReadDb, today: string) => {
  const done = new Map(
    db
      .select()
      .from(searchPart)
      .all()
      .map(({ key, doneOn }) => [key, doneOn]),
  );
  const ideas = releasedIdeas(db).map(({ id }) => ({
    key: `idee:${id}`,
    rhythm: "monatlich" as const,
    ideaId: id,
  }));
  return [...exportParts.map((part) => ({ ...part, ideaId: null })), ...ideas]
    .map((part) => ({ ...part, lastDone: done.get(part.key) ?? null }))
    .filter(({ rhythm, lastDone }) => partDue(today, lastDone, rhythm));
};

/**
 * What is due today. Ratings follow the right of the access, so it can answer every pair it reads.
 * Long lists come in portions, the totals say so.
 */
export const readOrder = (db: ReadDb, today: string, right: Right) => {
  const { paused } = settingOf(db);
  const sources = paused ? [] : sourceRows(db, today).filter(({ due }) => due);
  const ratings = paused ? [] : openPairs(db, right);
  return {
    today,
    paused,
    parts: paused ? [] : dueParts(db, today),
    sources: sources.slice(0, limits.batch).map(({ id, url, hash, checkedOn, programs }) => ({
      id,
      url,
      hash,
      checkedOn,
      programs: programs.filter(({ status }) => status !== "abgelehnt"),
    })),
    sourcesTotal: sources.length,
    ratings: ratings.slice(0, limits.batch),
    ratingsTotal: ratings.length,
  };
};

const finish = (db: WriteDb, today: string, parts: readonly string[]) => {
  const due = new Set(dueParts(db, today).map(({ key }) => key));
  if (new Set(parts).size !== parts.length) return { error: "invalid_input" as const };
  if (parts.some((key) => !due.has(key))) return { error: "not_due" as const };
  for (const key of parts)
    db.insert(searchPart)
      .values({ key, doneOn: today })
      .onConflictDoUpdate({ target: searchPart.key, set: { doneOn: today } })
      .run();
  return { ok: true as const };
};

export type Access = { personId: string; name: string; right: Right };

/** What an assistant may write during a run. None of it changes a programme. */
export const runService = (db: Db, now: () => number) => ({
  checks: ({ personId }: Access, data: z.infer<typeof input.sourceReports>) =>
    write(db, personId, (tx) =>
      settingOf(tx).paused
        ? { error: "search_paused" as const }
        : storeChecks(tx, berlinDay(now()), data),
    ),
  rate: (
    { personId, name, right }: Access,
    { trefferId, conditionId, ...values }: z.infer<typeof input.proposeRating>,
  ) =>
    write(db, personId, (tx, actor) => {
      if (settingOf(tx).paused) return { error: "search_paused" as const };
      // Hidden, unknown and already rated pairs answer alike.
      const open = openPairs(tx, right).some(
        (pair) =>
          pair.trefferId === trefferId &&
          pair.conditionId === conditionId &&
          (pair.idea?.id ?? null) === values.ideaId,
      );
      if (!open) return { error: "not_due" as const };
      const proposer = { right, accessName: name };
      const result = proposeRating(tx, actor, now(), trefferId, conditionId, values, proposer);
      return "error" in result ? result : { saved: 1 };
    }),
  report: ({ personId, name, right }: Access, data: z.infer<typeof input.reportRun>) =>
    write(db, personId, (tx) => {
      if (settingOf(tx).paused) return { error: "search_paused" as const };
      const timestamp = now();
      const day = berlinDay(timestamp);
      const finished = finish(tx, day, data.parts);
      if ("error" in finished) return finished;
      tx.insert(searchRun)
        .values({ ...data, day, finishedAt: timestamp, accessName: name })
        .run();
      const { parts, sourcesTotal, ratingsTotal } = readOrder(tx, day, right);
      return { stillDue: { parts: parts.length, sources: sourcesTotal, ratings: ratingsTotal } };
    }),
});

export const pauseService =
  (db: Db, now: () => number) =>
  (actorId: string, { version, paused }: z.infer<typeof input.setPause>) =>
    write(db, actorId, (tx, actor) => {
      const current = settingOf(tx);
      if (current.version !== version) return { error: "stale_version" as const };
      if (current.paused === paused) return { paused, version };
      const timestamp = now();
      const next = {
        paused,
        resumedOn: paused ? current.resumedOn : berlinDay(timestamp),
        version: version + 1,
      };
      tx.insert(searchSetting)
        .values({ id: 1, ...next })
        .onConflictDoUpdate({ target: searchSetting.id, set: next })
        .run();
      log(tx, actor, timestamp, paused ? "suche_paused" : "suche_resumed", "suche");
      return { paused, version: next.version };
    });

export const recentRuns = (db: ReadDb) =>
  db
    .select({
      id: searchRun.id,
      finishedAt: searchRun.finishedAt,
      accessName: searchRun.accessName,
      parts: searchRun.parts,
      numbers: searchRun.numbers,
      remark: searchRun.remark,
    })
    .from(searchRun)
    .orderBy(desc(searchRun.id))
    .limit(20)
    .all();
