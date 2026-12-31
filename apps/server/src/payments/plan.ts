import { randomUUID } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { z } from "zod";
import { application } from "../db/application-schema.ts";
import type { Db } from "../db/open.ts";
import { allocation, grantPlan, grantPlanItem, payment } from "../db/payment-schema.ts";
import { log } from "../protocol.ts";
import { type Actor, eligibleCase, type ReadDb, type Tx, write } from "./common.ts";
import type { copyPlan, writePlan } from "./input.ts";

const totals = (db: ReadDb, id: string) =>
  db
    .select({
      itemId: allocation.itemId,
      projectCents: sql<number>`sum(${allocation.projectCents})`,
      fundedCents: sql<number>`sum(${allocation.fundedCents})`,
    })
    .from(allocation)
    .where(and(eq(allocation.akteId, id), eq(allocation.state, "bestaetigt")))
    .groupBy(allocation.itemId)
    .all();

export const readPlan = (db: ReadDb, id: string) => {
  const current = eligibleCase(db, id);
  if ("error" in current) return current;
  const plan = db.select().from(grantPlan).where(eq(grantPlan.akteId, id)).get();
  const actual = new Map(totals(db, id).map((row) => [row.itemId, row]));
  const items = db
    .select()
    .from(grantPlanItem)
    .where(eq(grantPlanItem.akteId, id))
    .orderBy(grantPlanItem.position)
    .all()
    .map((item) => ({
      ...item,
      projectCents: actual.get(item.id)?.projectCents ?? 0,
      fundedCents: actual.get(item.id)?.fundedCents ?? 0,
    }));
  const funding = db
    .select()
    .from(payment)
    .where(eq(payment.akteId, id))
    .orderBy(payment.date, payment.number)
    .all();
  return { version: plan?.version ?? 0, items, funding };
};

type PlanInput = z.infer<typeof writePlan>;

const savePlan = (tx: Tx, actor: Actor, now: () => number, id: string, input: PlanInput) => {
  const current = readPlan(tx, id);
  if ("error" in current) return current;
  if (current.version !== input.version) return { error: "stale_version" as const };
  const existing = new Set(current.items.map((item) => item.id));
  const retained = input.items.flatMap((item) => (item.id ? [item.id] : []));
  if (retained.some((item) => !existing.has(item)) || new Set(retained).size !== retained.length)
    return { error: "invalid_input" as const };
  const removed = [...existing].filter((item) => !retained.includes(item));
  if (removed.length) {
    const used = tx
      .select({ id: allocation.id })
      .from(allocation)
      .where(and(eq(allocation.akteId, id), inArray(allocation.itemId, removed)))
      .get();
    if (used) return { error: "position_in_use" as const };
    tx.delete(grantPlanItem).where(inArray(grantPlanItem.id, removed)).run();
  }
  const version = input.version + 1;
  tx.insert(grantPlan)
    .values({ akteId: id, version })
    .onConflictDoUpdate({ target: grantPlan.akteId, set: { version } })
    .run();
  input.items.forEach(({ id: itemId, ...fields }, position) => {
    const changes = { ...fields, position };
    if (itemId) tx.update(grantPlanItem).set(changes).where(eq(grantPlanItem.id, itemId)).run();
    else
      tx.insert(grantPlanItem)
        .values({ ...changes, id: randomUUID(), akteId: id })
        .run();
  });
  log(tx, actor, now(), "grant_plan_updated", id);
  return readPlan(tx, id);
};

export const plans = (db: Db, now: () => number) => ({
  save: (actor: string, caseId: string, input: PlanInput) =>
    write(db, actor, (tx, member) => savePlan(tx, member, now, caseId, input)),
  copy: (actor: string, caseId: string, input: z.infer<typeof copyPlan>) =>
    write(db, actor, (tx, member) => {
      const current = eligibleCase(tx, caseId);
      if ("error" in current) return current;
      const draft = tx.select().from(application).where(eq(application.akteId, caseId)).get();
      if ((draft?.version ?? 1) !== input.applicationVersion)
        return { error: "stale_version" as const };
      const items =
        draft?.content.cost.items
          .filter((item) => item.kind === "ausgabe")
          .map(({ label, cents }) => ({ label, plannedCents: cents })) ?? [];
      return savePlan(tx, member, now, caseId, { version: input.version, items });
    }),
});
