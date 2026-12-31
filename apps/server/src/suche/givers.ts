import { giver } from "../db/catalog-schema.ts";
import type { ReadDb } from "../dispatch/subject.ts";

export const giverNames = (db: ReadDb) =>
  new Map(
    db
      .select({ id: giver.id, name: giver.name })
      .from(giver)
      .all()
      .map(({ id, name }) => [id, name]),
  );
