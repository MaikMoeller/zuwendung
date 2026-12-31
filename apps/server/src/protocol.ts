import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { user } from "./db/auth-schema.ts";
import type { Db } from "./db/open.ts";
import { type Details, protocol } from "./db/schema.ts";

type Actor = { id: string; name: string };
export const log = (
  db: Pick<Db, "insert">,
  actor: Actor,
  timestamp: number,
  action: string,
  subject: string,
  details?: Details,
) =>
  db
    .insert(protocol)
    .values({
      id: randomUUID(),
      actor: actor.id,
      actorName: actor.name,
      timestamp,
      action,
      subject,
      details: details ?? null,
    })
    .run();

export const findActor = (db: Pick<Db, "select">, id: string) =>
  db.select({ id: user.id, name: user.name }).from(user).where(eq(user.id, id)).get();
