import { createHash, randomBytes, randomUUID } from "node:crypto";
import { PASSWORD_MAX, PASSWORD_MIN } from "@speicherstadt/auth-baseline";
import { hashPassword } from "better-auth/crypto";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { account, user } from "./db/auth-schema.ts";
import type { Db } from "./db/open.ts";
import { club, invitation, protocol } from "./db/schema.ts";

const label = z.string().trim().min(1).max(120);
const enrollment = z.object({
  name: label,
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  password: z.string().min(PASSWORD_MIN).max(PASSWORD_MAX),
});

export const setupInput = enrollment.extend({ club: label, code: z.string().min(1).max(64) });
export const inviteToken = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const acceptInput = enrollment.extend({ token: inviteToken });

const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");
const invitationLifetime = 48 * 60 * 60 * 1000;

type AuthInput = z.infer<typeof enrollment>;
type Write = Pick<Db, "insert">;

const insertUser = (db: Write, input: AuthInput, hashed: string, date: Date) => {
  const id = randomUUID();
  db.insert(user)
    .values({
      id,
      name: input.name,
      email: input.email,
      emailVerified: false,
      createdAt: date,
      updatedAt: date,
    })
    .run();
  // Better Auth's email/password provider identifies the credential account by the user ID.
  db.insert(account)
    .values({
      id: randomUUID(),
      accountId: id,
      providerId: "credential",
      userId: id,
      password: hashed,
      createdAt: date,
      updatedAt: date,
    })
    .run();
  return id;
};

type Actor = { id: string; name: string };
const log = (db: Write, actor: Actor, timestamp: number, action: string, subject: string) =>
  db
    .insert(protocol)
    .values({
      id: randomUUID(),
      actor: actor.id,
      actorName: actor.name,
      timestamp,
      action,
      subject,
    })
    .run();
const findActor = (db: Pick<Db, "select">, id: string) =>
  db.select({ id: user.id, name: user.name }).from(user).where(eq(user.id, id)).get();

export const accounts = (db: Db, now: () => number) => {
  const clubInfo = () => db.select({ name: club.name }).from(club).get();
  const valid = (hash: string, timestamp: number) =>
    and(eq(invitation.hash, hash), isNull(invitation.usedAt), gt(invitation.expiresAt, timestamp));
  const isInvited = (token: string) =>
    Boolean(
      db
        .select({ hash: invitation.hash })
        .from(invitation)
        .where(valid(tokenHash(token), now()))
        .get(),
    );

  return {
    clubInfo,
    isInvited,
    setup: async (input: z.infer<typeof setupInput>) => {
      if (clubInfo()) return false;
      const hashed = await hashPassword(input.password);
      return db.transaction(
        (tx) => {
          if (tx.select({ id: club.id }).from(club).get()) return false;
          const timestamp = now();
          tx.insert(club).values({ id: 1, name: input.club }).run();
          const id = insertUser(tx, input, hashed, new Date(timestamp));
          log(tx, { id, name: input.name }, timestamp, "club_created", "1");
          return true;
        },
        { behavior: "immediate" },
      );
    },
    invite: (actorId: string) =>
      db.transaction(
        (tx) => {
          const actor = findActor(tx, actorId);
          if (!actor) return null;
          const token = randomBytes(32).toString("base64url");
          const timestamp = now();
          const expiresAt = timestamp + invitationLifetime;
          const hash = tokenHash(token);
          tx.insert(invitation).values({ hash, createdBy: actor.id, expiresAt }).run();
          // The same hash in invitation_accepted shows who invited whom.
          log(tx, actor, timestamp, "invitation_created", hash);
          return { token, expiresAt };
        },
        { behavior: "immediate" },
      ),
    accept: async (input: z.infer<typeof acceptInput>) => {
      if (!isInvited(input.token)) return "invalid";
      const hashed = await hashPassword(input.password);
      return db.transaction(
        (tx) => {
          const timestamp = now();
          const hash = tokenHash(input.token);
          const condition = valid(hash, timestamp);
          if (!tx.select({ hash: invitation.hash }).from(invitation).where(condition).get())
            return "invalid";
          if (tx.select({ id: user.id }).from(user).where(eq(user.email, input.email)).get())
            return "duplicate";
          const id = insertUser(tx, input, hashed, new Date(timestamp));
          tx.update(invitation).set({ usedAt: timestamp }).where(condition).run();
          log(tx, { id, name: input.name }, timestamp, "invitation_accepted", hash);
          return "accepted";
        },
        { behavior: "immediate" },
      );
    },
    list: () =>
      db
        .select({ id: user.id, name: user.name, email: user.email })
        .from(user)
        .orderBy(user.name, user.id)
        .all(),
    remove: (actorId: string, id: string) =>
      db.transaction(
        (tx) => {
          const actor = findActor(tx, actorId);
          if (!actor) return "unauthorized";
          const total = tx.select({ count: sql<number>`count(*)` }).from(user).get();
          if (total?.count === 1) return "last";
          const removed = tx.delete(user).where(eq(user.id, id)).returning({ id: user.id }).get();
          if (!removed) return "missing";
          log(tx, actor, now(), "user_removed", id);
          return "removed";
        },
        { behavior: "immediate" },
      ),
  };
};
