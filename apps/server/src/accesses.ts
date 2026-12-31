import { randomUUID } from "node:crypto";
import { bearerToken, createApiToken, hashApiToken } from "@speicherstadt/auth-security/api-token";
import { and, eq, gt } from "drizzle-orm";
import { z } from "zod";
import { user } from "./db/auth-schema.ts";
import type { Db } from "./db/open.ts";
import { accessRights, mcpAccess } from "./db/schema.ts";
import { findActor, log } from "./protocol.ts";

const prefix = "zw_";
export const accessBearer = (headers: Headers) => bearerToken(headers, [prefix]);
export const accessInput = z.strictObject({
  name: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .regex(/^[^\p{Cc}]+$/u),
  right: z.enum(accessRights),
});

const anniversary = (timestamp: number) => {
  const expiry = new Date(timestamp);
  const month = expiry.getUTCMonth();
  expiry.setUTCFullYear(expiry.getUTCFullYear() + 1);
  if (expiry.getUTCMonth() !== month) expiry.setUTCDate(0);
  return expiry.getTime();
};

export const accesses = (db: Db, now: () => number) => ({
  list: () => {
    const timestamp = now();
    const rows = db
      .select({
        id: mcpAccess.id,
        name: mcpAccess.name,
        right: mcpAccess.right,
        personName: user.name,
        display: mcpAccess.display,
        createdAt: mcpAccess.createdAt,
        expiresAt: mcpAccess.expiresAt,
        lastUsedAt: mcpAccess.lastUsedAt,
      })
      .from(mcpAccess)
      .innerJoin(user, eq(user.id, mcpAccess.personId))
      .orderBy(mcpAccess.name, mcpAccess.id)
      .all();
    return { rows: rows.map((row) => ({ ...row, expired: row.expiresAt <= timestamp })) };
  },
  create: (actorId: string, input: z.infer<typeof accessInput>) =>
    db.transaction(
      (tx) => {
        const actor = findActor(tx, actorId);
        if (!actor) return null;
        const { token, hash, display } = createApiToken(prefix);
        const timestamp = now();
        const id = randomUUID();
        const expiresAt = anniversary(timestamp);
        tx.insert(mcpAccess)
          .values({
            ...input,
            id,
            hash,
            display,
            personId: actor.id,
            createdAt: timestamp,
            expiresAt,
          })
          .run();
        log(tx, actor, timestamp, "access_created", id, {
          accessName: input.name,
          accessRight: input.right,
        });
        return { id, token, expiresAt };
      },
      { behavior: "immediate" },
    ),
  revoke: (actorId: string, id: string) =>
    db.transaction(
      (tx) => {
        const actor = findActor(tx, actorId);
        if (!actor) return "unauthorized";
        const removed = tx
          .delete(mcpAccess)
          .where(eq(mcpAccess.id, id))
          .returning({ name: mcpAccess.name, right: mcpAccess.right })
          .get();
        if (!removed) return "not_found";
        log(tx, actor, now(), "access_revoked", id, {
          accessName: removed.name,
          accessRight: removed.right,
        });
        return "revoked";
      },
      { behavior: "immediate" },
    ),
  authenticate: (token: string, timestamp: number) =>
    db
      .select({
        id: mcpAccess.id,
        name: mcpAccess.name,
        right: mcpAccess.right,
        personId: user.id,
      })
      .from(mcpAccess)
      .innerJoin(user, eq(user.id, mcpAccess.personId))
      .where(and(eq(mcpAccess.hash, hashApiToken(token)), gt(mcpAccess.expiresAt, timestamp)))
      .get(),
  used: (id: string, timestamp: number) => {
    db.update(mcpAccess).set({ lastUsedAt: timestamp }).where(eq(mcpAccess.id, id)).run();
  },
});

export type AccessService = ReturnType<typeof accesses>;
export type Access = NonNullable<ReturnType<AccessService["authenticate"]>>;
