import { randomUUID } from "node:crypto";
import { type IdeaField, ideaFields } from "@zuwendung/foerderung";
import { asc, count, eq, isNull, sql } from "drizzle-orm";
import type { z } from "zod";
import { idea } from "../db/catalog-schema.ts";
import { trefferIdea } from "../db/fit-schema.ts";
import type { Db } from "../db/open.ts";
import { akte, treffer } from "../db/schema.ts";
import type { ReadDb, WriteDb } from "../dispatch/subject.ts";
import { type Actor, write } from "../payments/common.ts";
import { historyFor, log } from "../protocol.ts";
import { type createIdea, limits, type updateIdea } from "./input.ts";

type Idea = typeof idea.$inferSelect;
export const findIdea = (db: ReadDb, id: string) =>
  db.select().from(idea).where(eq(idea.id, id)).get();

const released = <T>(field: IdeaField, column: T) =>
  sql`CASE WHEN json_extract(${idea.released}, ${`$.${field}`}) THEN ${column} END`;

/**
 * What the search may see: released fields of ideas that are not archived. Internal values are
 * never loaded. An idea without any released field does not show up at all.
 */
export const releasedIdeas = (db: ReadDb) => {
  const columns = Object.fromEntries(
    ideaFields.map((field) => [field, released(field, idea[field])]),
  ) as Record<IdeaField, ReturnType<typeof released>>;
  return db
    .select({ id: idea.id, ...columns })
    .from(idea)
    .where(isNull(idea.archivedAt))
    .orderBy(asc(idea.id))
    .all()
    .map(
      ({ id, ...fields }) =>
        ({
          id,
          ...Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== null)),
        }) as { id: string } & Partial<Record<IdeaField, string | number>>,
    )
    .filter((row) => Object.keys(row).length > 1);
};

const linkedTo = (db: ReadDb, id: string) => ({
  programs: db
    .select({ id: treffer.id, name: treffer.name, giver: treffer.giver, status: treffer.status })
    .from(trefferIdea)
    .innerJoin(treffer, eq(treffer.id, trefferIdea.trefferId))
    .where(eq(trefferIdea.ideaId, id))
    .orderBy(asc(treffer.name), asc(treffer.id))
    .all(),
  akten: db
    .select({ id: akte.id, name: akte.name, status: akte.status, trefferId: akte.trefferId })
    .from(akte)
    .where(eq(akte.ideaId, id))
    .orderBy(asc(akte.name), asc(akte.id))
    .all(),
});

/** A changed field is internal again. Returns null when nothing changes. */
const revised = (current: Idea, fields: Omit<z.infer<typeof updateIdea>, "version">) => {
  const changed = ideaFields.filter((field) => fields[field] !== current[field]);
  if (!changed.length) return null;
  const release = { ...current.released };
  for (const field of changed) delete release[field];
  return {
    ...fields,
    released: release,
    version: current.version + 1,
    contentVersion: current.contentVersion + 1,
  };
};

const change =
  (db: Db, now: () => number) =>
  (
    actorId: string,
    id: string,
    version: number,
    edit: (current: Idea, tx: WriteDb, actor: Actor) => Partial<Idea> | "invalid" | null,
    action: string,
  ) =>
    write(db, actorId, (tx, actor) => {
      const current = findIdea(tx, id);
      if (!current) return { error: "not_found" as const };
      if (current.version !== version) return { error: "stale_version" as const };
      const changes = edit(current, tx, actor);
      if (changes === "invalid") return { error: "invalid_input" as const };
      if (!changes) return { idea: current };
      const row = tx.update(idea).set(changes).where(eq(idea.id, id)).returning().get();
      log(tx, actor, now(), action, id);
      return { idea: row };
    });

export const ideaService = (db: Db, now: () => number) => {
  const edit = change(db, now);
  return {
    list: () => {
      const links = db.select().from(trefferIdea).all();
      return db
        .select()
        .from(idea)
        .orderBy(sql`${idea.archivedAt} IS NOT NULL`, asc(idea.title), asc(idea.id))
        .all()
        .map((row) => ({
          ...row,
          trefferIds: links.filter((link) => link.ideaId === row.id).map((link) => link.trefferId),
        }));
    },
    get: (id: string) => {
      const row = findIdea(db, id);
      return row ? { idea: row, ...linkedTo(db, id), history: historyFor(db, id) } : null;
    },
    create: (actorId: string, fields: z.infer<typeof createIdea>) =>
      write(db, actorId, (tx, actor) => {
        const total = tx.select({ total: count() }).from(idea).get()?.total ?? 0;
        if (total >= limits.ideas) return { error: "invalid_input" as const };
        const row = tx
          .insert(idea)
          .values({ ...fields, id: randomUUID() })
          .returning()
          .get();
        log(tx, actor, now(), "idee_created", row.id);
        return { idea: row };
      }),
    update: (actorId: string, id: string, { version, ...fields }: z.infer<typeof updateIdea>) =>
      edit(actorId, id, version, (current) => revised(current, fields), "idee_updated"),
    release: (
      actorId: string,
      id: string,
      { version, field, released }: { version: number; field: IdeaField; released: boolean },
    ) =>
      edit(
        actorId,
        id,
        version,
        (current) => {
          if (released && (current[field] === null || current[field] === "")) return "invalid";
          if (Boolean(current.released[field]) === released) return null;
          const next = { ...current.released, [field]: released };
          if (!released) delete next[field];
          return { released: next, version: version + 1 };
        },
        released ? "idee_released" : "idee_withdrawn",
      ),
    archive: (actorId: string, id: string, version: number, archived: boolean) =>
      edit(
        actorId,
        id,
        version,
        (current) =>
          (current.archivedAt !== null) === archived
            ? null
            : { archivedAt: archived ? now() : null, version: version + 1 },
        archived ? "idee_archived" : "idee_reopened",
      ),
  };
};
