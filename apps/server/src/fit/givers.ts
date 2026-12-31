import { berlinDay, normalize } from "@zuwendung/foerderung";
import { and, asc, eq, inArray, ne } from "drizzle-orm";
import type { z } from "zod";
import { giver, giverAlias } from "../db/catalog-schema.ts";
import { grantNotice } from "../db/deadline-schema.ts";
import type { Db } from "../db/open.ts";
import { akte, treffer } from "../db/schema.ts";
import { source } from "../db/search-schema.ts";
import type { ReadDb, WriteDb } from "../dispatch/subject.ts";
import { canReadNotice } from "../notice/service.ts";
import { write } from "../payments/common.ts";
import { historyFor, log } from "../protocol.ts";
import { openObligations } from "../reports/read.ts";
import { overdueSource, sourceRows } from "../suche/sources.ts";
import { limits, type mergeGivers, updateGiver } from "./input.ts";

type Giver = typeof giver.$inferSelect;
const findGiver = (db: ReadDb, id: string) => db.select().from(giver).where(eq(giver.id, id)).get();

const aliasesOf = (db: ReadDb, id: string) =>
  db
    .select()
    .from(giverAlias)
    .where(eq(giverAlias.giverId, id))
    .orderBy(asc(giverAlias.name))
    .all();

/** Programmes, cases, money and duties come from the records and are not stored again. */
const records = (db: ReadDb, id: string) => {
  const programs = db
    .select({ id: treffer.id, name: treffer.name, status: treffer.status })
    .from(treffer)
    .where(eq(treffer.giverId, id))
    .orderBy(asc(treffer.name), asc(treffer.id))
    .all();
  const akten = db
    .select({ id: akte.id, name: akte.name, status: akte.status })
    .from(akte)
    .where(eq(akte.giverId, id))
    .orderBy(asc(akte.name), asc(akte.id))
    .all();
  const granted = akten.filter(({ status }) => canReadNotice(status));
  const notices = granted.length
    ? db
        .select({ cents: grantNotice.grantedCents })
        .from(grantNotice)
        .where(
          inArray(
            grantNotice.akteId,
            granted.map((row) => row.id),
          ),
        )
        .all()
    : [];
  const known = notices.flatMap(({ cents }) => (cents === null ? [] : [cents]));
  return {
    programs,
    akten,
    grantedCents: known.reduce((sum, cents) => sum + cents, 0),
    /** Grants whose amount nobody entered, the sum above leaves them out. */
    grantsUnknown: granted.length - known.length,
    openObligations: akten.flatMap((row) =>
      openObligations(db, row.id).map((duty) => ({ ...duty, akteId: row.id })),
    ),
  };
};

/** Null when a spelling already leads to another giver. */
const addSpellings = (db: WriteDb, id: string, names: string[]) => {
  for (const name of names) {
    const key = normalize(name);
    const known = db.select().from(giverAlias).where(eq(giverAlias.key, key)).get();
    if (known && known.giverId !== id) return null;
  }
  for (const name of names) {
    const row = { key: normalize(name), giverId: id, name };
    db.insert(giverAlias)
      .values(row)
      .onConflictDoUpdate({ target: giverAlias.key, set: { name } })
      .run();
  }
  return true;
};

const updateOf =
  (db: Db, now: () => number) => (actorId: string, id: string, data: z.infer<typeof updateGiver>) =>
    write(db, actorId, (tx, actor) => {
      const current = findGiver(tx, id);
      if (!current) return { error: "not_found" as const };
      const { version, newAliases, ...fields } = data;
      if (current.version !== version) return { error: "stale_version" as const };
      const known = new Set(aliasesOf(tx, id).map((alias) => alias.key));
      const names = [...newAliases, fields.name];
      for (const name of names) known.add(normalize(name));
      if (known.size > limits.aliases) return { error: "invalid_input" as const };
      if (!addSpellings(tx, id, names)) return { error: "duplicate" as const };
      const row = tx
        .update(giver)
        .set({ ...fields, version: version + 1 })
        .where(eq(giver.id, id))
        .returning()
        .get();
      log(tx, actor, now(), "geber_updated", id);
      return { giver: { ...row, sources: sourceRows(tx, berlinDay(now()), id) } };
    });

/** Different texts stand one below the other, the second one under the name it came from. */
const appended = (own: string, added: string, name: string) => {
  if (!added || added === own) return own;
  return own ? `${own}\n\n${name}: ${added}` : added;
};

const joined = (target: Giver, other: Giver) => ({
  focus: appended(target.focus, other.focus, other.name),
  region: appended(target.region, other.region, other.name),
  persons: [...target.persons, ...other.persons],
  contacts: [...target.contacts, ...other.contacts],
});

/** Everything moves to the target. The texts in programmes and cases stay, so approvals do too. */
const mergeOf =
  (db: Db, now: () => number) => (actorId: string, id: string, data: z.infer<typeof mergeGivers>) =>
    write(db, actorId, (tx, actor) => {
      const target = findGiver(tx, id);
      const other = tx
        .select()
        .from(giver)
        .where(and(eq(giver.id, data.sourceId), ne(giver.id, id)))
        .get();
      if (!target || !other) return { error: "not_found" as const };
      if (target.version !== data.version || other.version !== data.sourceVersion)
        return { error: "stale_version" as const };
      const lists = joined(target, other);
      if (
        !updateGiver.shape.focus.safeParse(lists.focus).success ||
        !updateGiver.shape.region.safeParse(lists.region).success
      )
        return { error: "merge_text_too_long" as const };
      if (
        lists.persons.length > limits.persons ||
        lists.contacts.length > limits.contacts ||
        aliasesOf(tx, id).length + aliasesOf(tx, other.id).length > limits.aliases
      )
        return { error: "invalid_input" as const };
      for (const table of [giverAlias, treffer, akte, source])
        tx.update(table).set({ giverId: id }).where(eq(table.giverId, other.id)).run();
      tx.delete(giver).where(eq(giver.id, other.id)).run();
      const row = tx
        .update(giver)
        .set({ ...lists, version: target.version + 1 })
        .where(eq(giver.id, id))
        .returning()
        .get();
      log(tx, actor, now(), "geber_merged", id);
      return { giver: { ...row, sources: sourceRows(tx, berlinDay(now()), id) } };
    });

export const giverService = (db: Db, now: () => number) => ({
  list: (today: string) => {
    const overdue = new Set(
      sourceRows(db, today).flatMap((row) => (overdueSource(row, today) ? [row.giverId] : [])),
    );
    return db
      .select()
      .from(giver)
      .orderBy(asc(giver.name), asc(giver.id))
      .all()
      .map((row) => ({
        id: row.id,
        name: row.name,
        version: row.version,
        overdue: overdue.has(row.id),
      }));
  },
  get: (id: string, today: string) => {
    const row = findGiver(db, id);
    if (!row) return null;
    const own = normalize(row.name);
    const sources = sourceRows(db, today, id);
    return {
      giver: { ...row, sources },
      aliases: aliasesOf(db, id)
        .filter((alias) => alias.key !== own)
        .map((alias) => alias.name),
      overdue: sources.some((entry) => overdueSource(entry, today)),
      ...records(db, id),
      history: historyFor(db, id),
    };
  },
  update: updateOf(db, now),
  merge: mergeOf(db, now),
});
