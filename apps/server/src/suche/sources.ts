import { randomUUID } from "node:crypto";
import {
  afterCheck,
  berlinDay,
  manualCheckDue,
  manualOnly,
  sourceAddress,
  sourceDue,
} from "@zuwendung/foerderung";
import { and, asc, eq, ne, sql } from "drizzle-orm";
import type { z } from "zod";
import { giver } from "../db/catalog-schema.ts";
import type { Db } from "../db/open.ts";
import { treffer } from "../db/schema.ts";
import { source } from "../db/search-schema.ts";
import type { ReadDb, WriteDb } from "../dispatch/subject.ts";
import { write } from "../payments/common.ts";
import { log } from "../protocol.ts";
import type { createSource, sourceReports, updateSource } from "./input.ts";
import { settingOf } from "./setting.ts";

type Source = typeof source.$inferSelect;
/** Every write counts, so a form opened before it cannot undo it unnoticed. */
const nextVersion = sql`${source.version} + 1`;
const findSource = (db: ReadDb, id: string) =>
  db.select().from(source).where(eq(source.id, id)).get();
const atAddress = (db: ReadDb, url: string) =>
  db.select().from(source).where(eq(source.url, url)).get();

/** The page of a programme becomes a source of its giver. A page known already stays as it is. */
export const ensureSource = (db: WriteDb, page: string, giverId: string | null) => {
  const url = sourceAddress(page);
  if (!url) return;
  const known = atAddress(db, url);
  if (!known) {
    const rhythm = manualOnly(url) ? "aus" : "monatlich";
    db.insert(source).values({ id: randomUUID(), url, giverId, rhythm }).run();
  } else if (known.giverId === null && giverId !== null)
    db.update(source).set({ giverId, version: nextVersion }).where(eq(source.id, known.id)).run();
};

/** A programme got another giver, so its page follows unless it belongs to someone else. */
export const moveSource = (
  db: WriteDb,
  page: string,
  { from, to }: { from: string | null; to: string | null },
) => {
  const url = sourceAddress(page);
  if (url && from !== null && from !== to)
    db.update(source)
      .set({ giverId: to, version: nextVersion })
      .where(and(eq(source.url, url), eq(source.giverId, from)))
      .run();
  ensureSource(db, page, to);
};

/** Two givers became one. */
export const moveSources = (db: WriteDb, from: string, to: string) =>
  db
    .update(source)
    .set({ giverId: to, version: nextVersion })
    .where(eq(source.giverId, from))
    .run();

/**
 * One spelling per page. Of two rows for the same page the newest check stays, and so does a date
 * planned after it. An address nobody can open waits for a person.
 */
const cleanAddress = (db: WriteDb, row: Source) => {
  const url = sourceAddress(row.url);
  if (!url) {
    if (row.rhythm !== "aus")
      db.update(source)
        .set({ rhythm: "aus", version: nextVersion })
        .where(eq(source.id, row.id))
        .run();
    return;
  }
  const other = db
    .select()
    .from(source)
    .where(and(eq(source.url, url), ne(source.id, row.id)))
    .get();
  if (other) {
    const [older, newer] =
      (other.checkedOn ?? "") >= (row.checkedOn ?? "") ? [row, other] : [other, row];
    db.delete(source).where(eq(source.id, older.id)).run();
    const planned = older.nextCheckOn;
    if (newer.nextCheckOn === null && planned !== null && planned > (newer.checkedOn ?? ""))
      db.update(source)
        .set({ nextCheckOn: planned, version: nextVersion })
        .where(eq(source.id, newer.id))
        .run();
    if (older.id === row.id) return;
  }
  if (url !== row.url || (manualOnly(url) && row.rhythm !== "aus"))
    db.update(source)
      .set({ url, version: nextVersion, ...(manualOnly(url) && { rhythm: "aus" as const }) })
      .where(eq(source.id, row.id))
      .run();
};

/** Runs at every start: tidies moved addresses and adds the pages of known programmes. */
export const assignMissingSources = (db: Db) =>
  db.transaction(
    (tx) => {
      for (const row of tx.select().from(source).orderBy(asc(source.id)).all())
        if (findSource(tx, row.id)) cleanAddress(tx, row);
      const programs = tx
        .select({ url: treffer.sourceUrl, giverId: treffer.giverId })
        .from(treffer)
        .orderBy(asc(treffer.id))
        .all();
      for (const { url, giverId } of programs) ensureSource(tx, url, giverId);
    },
    { behavior: "immediate" },
  );

/** Sources with the programmes on their page and what is due today, nothing during a pause. */
export const sourceRows = (db: ReadDb, today: string, giverId?: string) => {
  const { paused } = settingOf(db);
  const programs = Map.groupBy(
    db
      .select({
        id: treffer.id,
        name: treffer.name,
        status: treffer.status,
        sourceUrl: treffer.sourceUrl,
      })
      .from(treffer)
      .orderBy(asc(treffer.name), asc(treffer.id))
      .all(),
    ({ sourceUrl }) => sourceAddress(sourceUrl),
  );
  return db
    .select()
    .from(source)
    .where(giverId === undefined ? undefined : eq(source.giverId, giverId))
    .orderBy(asc(source.url))
    .all()
    .map((row) => {
      const attached = (programs.get(row.url) ?? []).map(({ sourceUrl: _, ...entry }) => entry);
      const active =
        !paused && (!attached.length || attached.some(({ status }) => status !== "abgelehnt"));
      return {
        ...row,
        programs: attached,
        due: active && sourceDue(today, row),
        manualDue: active && manualCheckDue(today, row),
        manualOnly: manualOnly(row.url),
      };
    });
};

/** For the giver page: a date somebody planned has passed. */
export const overdueSource = (
  row: { due: boolean; manualDue: boolean; nextCheckOn: string | null },
  today: string,
) => (row.due || row.manualDue) && row.nextCheckOn !== null && row.nextCheckOn < today;

const validAddress = (db: ReadDb, page: string, giverId: string | null) => {
  const url = sourceAddress(page);
  if (!url) return { error: "invalid_input" as const };
  if (
    giverId !== null &&
    !db.select({ id: giver.id }).from(giver).where(eq(giver.id, giverId)).get()
  )
    return { error: "not_found" as const };
  return { url };
};

const createOf =
  (db: Db, now: () => number) => (actorId: string, data: z.infer<typeof createSource>) =>
    write(db, actorId, (tx, actor) => {
      const valid = validAddress(tx, data.url, data.giverId);
      if ("error" in valid) return valid;
      if (manualOnly(valid.url) && data.rhythm !== "aus")
        return { error: "manual_source" as const };
      if (atAddress(tx, valid.url)) return { error: "duplicate" as const };
      const row = tx
        .insert(source)
        .values({ ...data, url: valid.url, id: randomUUID() })
        .returning()
        .get();
      log(tx, actor, now(), "quelle_created", data.giverId ?? row.id, { title: row.url });
      return { source: row };
    });

const inUse = (db: ReadDb, address: string) =>
  db
    .select({ url: treffer.sourceUrl })
    .from(treffer)
    .all()
    .some(({ url }) => sourceAddress(url) === address);

const updateOf =
  (db: Db, now: () => number) =>
  (actorId: string, id: string, { version, ...data }: z.infer<typeof updateSource>) =>
    write(db, actorId, (tx, actor) => {
      const current = findSource(tx, id);
      if (!current) return { error: "not_found" as const };
      if (current.version !== version) return { error: "stale_version" as const };
      const timestamp = now();
      const valid = validAddress(tx, data.url, data.giverId);
      if ("error" in valid) return valid;
      if (data.checkedOn !== null && data.checkedOn > berlinDay(timestamp))
        return { error: "invalid_input" as const };
      if (manualOnly(valid.url) && data.rhythm !== "aus")
        return { error: "manual_source" as const };
      const other = atAddress(tx, valid.url);
      if (other && other.id !== id) return { error: "duplicate" as const };
      const moved = valid.url !== current.url;
      // The page of a programme is a source as long as the programme names it.
      if (moved && inUse(tx, current.url)) return { error: "source_in_use" as const };
      const checkedAnew = data.checkedOn !== current.checkedOn;
      // A new rhythm counts from the last check, the date of the old one would delay it.
      // The retry after a failed check belongs to no rhythm and stays.
      const plannedAnew =
        (current.failures === 0 || checkedAnew) &&
        data.rhythm !== current.rhythm &&
        data.rhythm !== "aus" &&
        data.nextCheckOn === current.nextCheckOn;
      const row = tx
        .update(source)
        .set({
          ...data,
          url: valid.url,
          ...(plannedAnew && { nextCheckOn: null }),
          // Another page has never been read, so nothing known about the old one applies.
          // The new id keeps a late report about the old page away from it.
          ...(moved && {
            id: randomUUID(),
            checkedOn: null,
            hash: null,
            lastResult: null,
            failures: 0,
          }),
          ...(checkedAnew && { failures: 0 }),
          version: version + 1,
        })
        .where(eq(source.id, id))
        .returning()
        .get();
      log(tx, actor, timestamp, "quelle_updated", row.giverId ?? id, { title: row.url });
      return { source: row };
    });

const removeOf = (db: Db, now: () => number) => (actorId: string, id: string, version: number) =>
  write(db, actorId, (tx, actor) => {
    const current = findSource(tx, id);
    if (!current) return { error: "not_found" as const };
    if (current.version !== version) return { error: "stale_version" as const };
    // It would come back at the next start. Rhythm "aus" is the way to stop its checks.
    if (inUse(tx, current.url)) return { error: "source_in_use" as const };
    tx.delete(source).where(eq(source.id, id)).run();
    log(tx, actor, now(), "quelle_removed", current.giverId ?? id, { title: current.url });
    return { ok: true as const };
  });

export const sourceService = (db: Db, now: () => number) => ({
  create: createOf(db, now),
  update: updateOf(db, now),
  remove: removeOf(db, now),
});

/** Results for due sources, all or none. Unknown and not due answer alike. */
export const storeChecks = (
  db: WriteDb,
  today: string,
  { sources }: z.infer<typeof sourceReports>,
) => {
  const due = new Map(
    sourceRows(db, today).flatMap((row) => (row.due ? [[row.id, row] as const] : [])),
  );
  if (new Set(sources.map(({ id }) => id)).size !== sources.length)
    return { error: "invalid_input" as const };
  if (sources.some(({ id }) => !due.has(id))) return { error: "not_due" as const };
  for (const { id, ...check } of sources) {
    const row = due.get(id);
    if (row)
      db.update(source)
        .set({
          ...afterCheck(today, row, check),
          lastResult: check.result,
          version: row.version + 1,
        })
        .where(eq(source.id, id))
        .run();
  }
  return { saved: sources.length };
};
