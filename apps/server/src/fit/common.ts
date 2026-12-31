import { count, eq } from "drizzle-orm";
import type { condition, programDocument, programObligation } from "../db/fit-schema.ts";
import type { Db } from "../db/open.ts";
import { treffer } from "../db/schema.ts";
import type { ReadDb, WriteDb } from "../dispatch/subject.ts";
import { type Actor, write } from "../payments/common.ts";

export const findProgram = (db: ReadDb, id: string) =>
  db.select().from(treffer).where(eq(treffer.id, id)).get();

/** A write below one programme, every id in the path has to belong to it. */
export const inProgram = <T extends object>(
  db: Db,
  actorId: string,
  trefferId: string,
  action: (tx: WriteDb, actor: Actor, program: typeof treffer.$inferSelect) => T,
) =>
  write(db, actorId, (tx, actor) => {
    const program = findProgram(tx, trefferId);
    return program ? action(tx, actor, program) : { error: "not_found" as const };
  });

export const countIn = (
  db: ReadDb,
  table: typeof condition | typeof programDocument | typeof programObligation,
  trefferId: string,
) =>
  db.select({ total: count() }).from(table).where(eq(table.trefferId, trefferId)).get()?.total ?? 0;
