import { createHash } from "node:crypto";
import type { Db } from "../db/open.ts";
import { clubLogo } from "../db/schema.ts";
import { findActor, log } from "../protocol.ts";

/** The logo is part of the club details and shares their history. */
const subject = "profil";

/** Made from the content, so an address never stands for two different pictures. */
const versionOf = (content: Buffer) =>
  createHash("sha256").update(content).digest("hex").slice(0, 16);

export const logoService = (db: Db, now: () => number) => {
  const version = () =>
    db.select({ version: clubLogo.version }).from(clubLogo).get()?.version ?? null;
  return {
    version,
    read: () => db.select().from(clubLogo).get(),
    store: (actorId: string, content: Buffer) =>
      db.transaction(
        (tx) => {
          const actor = findActor(tx, actorId);
          if (!actor) return { error: "unauthorized" as const };
          const next = { content, version: versionOf(content) };
          const current = tx.select({ version: clubLogo.version }).from(clubLogo).get();
          if (current?.version === next.version) return { version: next.version };
          tx.insert(clubLogo)
            .values({ id: 1, ...next })
            .onConflictDoUpdate({ target: clubLogo.id, set: next })
            .run();
          log(tx, actor, now(), "logo_updated", subject);
          return { version: next.version };
        },
        { behavior: "immediate" },
      ),
    /** Removes the picture the person saw, never one that somebody else uploaded since. */
    remove: (actorId: string, version: string) =>
      db.transaction(
        (tx) => {
          const actor = findActor(tx, actorId);
          if (!actor) return { error: "unauthorized" as const };
          const current = tx.select({ version: clubLogo.version }).from(clubLogo).get();
          if (!current) return { ok: true as const };
          if (current.version !== version) return { error: "stale_version" as const };
          tx.delete(clubLogo).run();
          log(tx, actor, now(), "logo_removed", subject);
          return { ok: true as const };
        },
        { behavior: "immediate" },
      ),
  };
};
