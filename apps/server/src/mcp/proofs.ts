import { eq } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { applicationFile } from "../db/application-schema.ts";
import { charityProof } from "../db/fit-schema.ts";
import type { ReadDb } from "../dispatch/subject.ts";

/**
 * Files, in the library or attached to a case, that prove the charitable status. Assistants never
 * learn about them. Attaching copies a file, so copies are recognised by their content.
 */
export const proofFileIds = (db: ReadDb) => {
  const marked = alias(applicationFile, "marked");
  const rows = db
    .select({ id: applicationFile.id })
    .from(charityProof)
    .innerJoin(marked, eq(marked.id, charityProof.fileId))
    .innerJoin(applicationFile, eq(applicationFile.content, marked.content))
    .all();
  return new Set(rows.map((row) => row.id));
};
