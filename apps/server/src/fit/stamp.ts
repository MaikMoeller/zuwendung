import { createHash } from "node:crypto";
import { type IdeaField, ideaFields } from "@zuwendung/foerderung";
import type { ReadDb } from "../dispatch/subject.ts";
import { findIdea, releasedIdeas } from "./ideas.ts";
import { readProfile, releasedProfile } from "./profile.ts";

/** The search sees an idea with a released field, the writing right every idea in use. */
export type Right = "suche" | "schreiben";

/**
 * Stands for exactly the contents an access has read. It is no version number, because that would
 * tell the search about changes to texts it cannot see.
 */
export const stampOf = (contents: unknown) =>
  createHash("sha256").update(JSON.stringify(contents)).digest("hex").slice(0, 32);

type Text = { field: string; text: string };
export const profileStamp = (fields: readonly Text[]) =>
  stampOf(fields.map(({ field, text }) => [field, text]).sort());

export const ideaStamp = (row: Partial<Record<IdeaField, unknown>>) =>
  stampOf(ideaFields.map((field) => row[field] ?? null));

/** The current stamp of the profile or an idea, null for an idea the access cannot see. */
export const subjectStamp = (db: ReadDb, right: Right, ideaId: string | null) => {
  if (ideaId === null)
    return profileStamp(right === "suche" ? releasedProfile(db) : readProfile(db).fields);
  const row =
    right === "suche"
      ? releasedIdeas(db).find((entry) => entry.id === ideaId)
      : findIdea(db, ideaId);
  if (!row || ("archivedAt" in row && row.archivedAt !== null)) return null;
  return ideaStamp(row as Partial<Record<IdeaField, unknown>>);
};
