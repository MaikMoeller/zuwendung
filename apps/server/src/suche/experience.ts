import { and, asc, eq, ne } from "drizzle-orm";
import { akte, treffer } from "../db/schema.ts";
import type { ReadDb } from "../dispatch/subject.ts";

/** What the club has been through with this giver, apart from the programme being looked at. */
export const experienceWith = (db: ReadDb, giverId: string | null, trefferId: string) => {
  if (giverId === null) return { cases: [], rejected: [] };
  return {
    cases: db
      .select({ id: akte.id, name: akte.name, status: akte.status, trefferId: akte.trefferId })
      .from(akte)
      .where(eq(akte.giverId, giverId))
      .orderBy(asc(akte.status), asc(akte.name), asc(akte.id))
      .all()
      .filter((row) => row.trefferId !== trefferId)
      .map(({ trefferId: _, ...row }) => row),
    rejected: db
      .select({ id: treffer.id, name: treffer.name, reason: treffer.rejectionReason })
      .from(treffer)
      .where(
        and(
          eq(treffer.giverId, giverId),
          eq(treffer.status, "abgelehnt"),
          ne(treffer.id, trefferId),
        ),
      )
      .orderBy(asc(treffer.name), asc(treffer.id))
      .all(),
  };
};
