import { randomUUID } from "node:crypto";
import { normalize } from "@zuwendung/foerderung";
import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { giver, giverAlias } from "../db/catalog-schema.ts";
import type { Db } from "../db/open.ts";
import { akte, treffer } from "../db/schema.ts";
import type { WriteDb } from "../dispatch/subject.ts";

/** Finds the giver of a spelling or creates its page. Call it inside the writing transaction. */
export const ensureGiver = (db: WriteDb, name: string | null): string | null => {
  const key = normalize(name ?? "");
  if (!name || !key) return null;
  const known = db
    .select({ id: giverAlias.giverId })
    .from(giverAlias)
    .where(eq(giverAlias.key, key))
    .get();
  if (known) return known.id;
  const id = randomUUID();
  db.insert(giver).values({ id, name: name.trim() }).run();
  db.insert(giverAlias).values({ key, giverId: id, name: name.trim() }).run();
  return id;
};

/**
 * Gives programmes and cases from before this package their giver. In TypeScript, because SQLite
 * does not compare umlauts regardless of case. Running it again changes nothing.
 */
export const assignMissingGivers = (db: Db) =>
  db.transaction(
    (tx) => {
      for (const table of [treffer, akte]) {
        const rows = tx
          .select({ id: table.id, giver: table.giver })
          .from(table)
          .where(and(isNull(table.giverId), isNotNull(table.giver)))
          .all();
        for (const row of rows) {
          const giverId = ensureGiver(tx, row.giver);
          if (giverId) tx.update(table).set({ giverId }).where(eq(table.id, row.id)).run();
        }
      }
    },
    { behavior: "immediate" },
  );
