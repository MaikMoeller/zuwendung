import { eq } from "drizzle-orm";
import type { Db } from "../db/open.ts";
import { akte } from "../db/schema.ts";
import { canReadNotice } from "../notice/service.ts";
import { findActor } from "../protocol.ts";
import { withRevocation } from "../reports/stale.ts";

export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type ReadDb = Pick<Db, "select">;
export type Actor = NonNullable<ReturnType<typeof findActor>>;

export const paymentFailure = (error: unknown) => {
  // let: a driver can wrap the SQLite error in one or more causes.
  for (let cause = error; cause instanceof Error; cause = cause.cause) {
    if (cause.message === "allocation exceeds payment")
      return { error: "exceeds_payment" as const };
    if (
      cause.message === "refund needs an expense" ||
      cause.message === "only expenses can be allocated"
    )
      return { error: "expense_required" as const };
  }
  return null;
};

export const write = <T extends object>(
  db: Db,
  actorId: string,
  action: (tx: Tx, actor: Actor) => T,
) => {
  try {
    return db.transaction(
      (tx) => {
        const actor = findActor(tx, actorId);
        return actor ? withRevocation(tx, action(tx, actor)) : { error: "unauthorized" as const };
      },
      { behavior: "immediate" },
    );
  } catch (error) {
    const failure = paymentFailure(error);
    if (failure) return failure;
    throw error;
  }
};

export const eligibleCase = (db: ReadDb, id: string) => {
  const row = db.select({ status: akte.status }).from(akte).where(eq(akte.id, id)).get();
  if (!row) return { error: "not_found" as const };
  if (!canReadNotice(row.status)) return { error: "locked" as const };
  return row;
};
