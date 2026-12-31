import { type ProfileField, profileFields } from "@zuwendung/foerderung";
import { and, asc, eq, isNull } from "drizzle-orm";
import type { z } from "zod";
import { applicationFile } from "../db/application-schema.ts";
import { charityProof, profileField, profileState } from "../db/fit-schema.ts";
import type { Db } from "../db/open.ts";
import type { ReadDb, WriteDb } from "../dispatch/subject.ts";
import { type Actor, write } from "../payments/common.ts";
import { log } from "../protocol.ts";
import type * as input from "./input.ts";

/** The protocol subject of the profile, there is only one. */
const subject = "profil";

export const profileStateOf = (db: ReadDb) =>
  db.select().from(profileState).where(eq(profileState.id, 1)).get() ?? {
    id: 1,
    version: 1,
    pendingPurposes: "",
    pendingVersion: 1,
    purposesRegisteredOn: null,
  };

const fieldOf = (db: ReadDb, field: ProfileField) =>
  db.select().from(profileField).where(eq(profileField.field, field)).get() ?? {
    field,
    text: "",
    released: false,
    version: 1,
  };

export const readProfile = (db: ReadDb) => {
  const state = profileStateOf(db);
  return {
    version: state.version,
    fields: profileFields.map((field) => fieldOf(db, field)),
    pendingPurposes: { text: state.pendingPurposes, version: state.pendingVersion },
    purposesRegisteredOn: state.purposesRegisteredOn,
    proofs: db
      .select({
        id: applicationFile.id,
        name: applicationFile.name,
        validUntil: applicationFile.validUntil,
      })
      .from(charityProof)
      .innerJoin(applicationFile, eq(applicationFile.id, charityProof.fileId))
      .orderBy(asc(applicationFile.name), asc(applicationFile.id))
      .all(),
  };
};

/** Only released texts, internal ones are never loaded. */
export const releasedProfile = (db: ReadDb) =>
  db
    .select({ field: profileField.field, text: profileField.text })
    .from(profileField)
    .where(eq(profileField.released, true))
    .all();

const setState = (db: WriteDb, changes: Partial<typeof profileState.$inferInsert>) => {
  const next = { ...profileStateOf(db), ...changes };
  db.insert(profileState)
    .values(next)
    .onConflictDoUpdate({ target: profileState.id, set: next })
    .run();
};

const storeField = (db: WriteDb, row: typeof profileField.$inferSelect) => {
  db.insert(profileField)
    .values(row)
    .onConflictDoUpdate({ target: profileField.field, set: row })
    .run();
  return row;
};

/** A new text is internal again and makes the profile as a whole newer. */
const replaceText = (db: WriteDb, current: typeof profileField.$inferSelect, text: string) => {
  setState(db, { version: profileStateOf(db).version + 1 });
  return storeField(db, { ...current, text, released: false, version: current.version + 1 });
};

const logged = (db: WriteDb, actor: Actor, timestamp: number, action: string) =>
  log(db, actor, timestamp, action, subject);

const fieldEdits = (db: Db, now: () => number) => ({
  setField: (actorId: string, field: ProfileField, data: z.infer<typeof input.profileText>) =>
    write(db, actorId, (tx, actor) => {
      const current = fieldOf(tx, field);
      if (current.version !== data.version) return { error: "stale_version" as const };
      if (current.text === data.text) return { field: current };
      logged(tx, actor, now(), "profil_updated");
      return { field: replaceText(tx, current, data.text) };
    }),
  release: (actorId: string, field: ProfileField, data: z.infer<typeof input.release>) =>
    write(db, actorId, (tx, actor) => {
      const current = fieldOf(tx, field);
      if (current.version !== data.version) return { error: "stale_version" as const };
      if (data.released && !current.text) return { error: "invalid_input" as const };
      if (current.released === data.released) return { field: current };
      logged(tx, actor, now(), data.released ? "profil_released" : "profil_withdrawn");
      const next = { ...current, released: data.released, version: current.version + 1 };
      return { field: storeField(tx, next) };
    }),
});

const purposeEdits = (db: Db, now: () => number) => ({
  setPending: (actorId: string, data: z.infer<typeof input.profileText>) =>
    write(db, actorId, (tx, actor) => {
      const state = profileStateOf(tx);
      if (state.pendingVersion !== data.version) return { error: "stale_version" as const };
      if (state.pendingPurposes === data.text) return { ok: true as const };
      setState(tx, { pendingPurposes: data.text, pendingVersion: state.pendingVersion + 1 });
      logged(tx, actor, now(), "satzung_beschlossen");
      return { ok: true as const };
    }),
  /** The registered wording takes the place of the old purposes and is internal at first. */
  register: (actorId: string, data: z.infer<typeof input.registered>) =>
    write(db, actorId, (tx, actor) => {
      const state = profileStateOf(tx);
      const purposes = fieldOf(tx, "satzungszwecke");
      if (state.pendingVersion !== data.version || purposes.version !== data.purposesVersion)
        return { error: "stale_version" as const };
      if (!state.pendingPurposes) return { error: "invalid_input" as const };
      replaceText(tx, purposes, state.pendingPurposes);
      setState(tx, {
        pendingPurposes: "",
        pendingVersion: state.pendingVersion + 1,
        purposesRegisteredOn: data.date,
      });
      logged(tx, actor, now(), "satzung_eingetragen");
      return { ok: true as const };
    }),
});

export const profileService = (db: Db, now: () => number) => ({
  ...fieldEdits(db, now),
  ...purposeEdits(db, now),
  setProof: (actorId: string, fileId: string, marked: boolean) =>
    write(db, actorId, (tx, actor) => {
      const file = tx
        .select({ id: applicationFile.id })
        .from(applicationFile)
        .where(and(eq(applicationFile.id, fileId), isNull(applicationFile.akteId)))
        .get();
      if (!file) return { error: "not_found" as const };
      if (marked) tx.insert(charityProof).values({ fileId }).onConflictDoNothing().run();
      else tx.delete(charityProof).where(eq(charityProof.fileId, fileId)).run();
      logged(tx, actor, now(), marked ? "nachweis_marked" : "nachweis_unmarked");
      return { ok: true as const };
    }),
});
