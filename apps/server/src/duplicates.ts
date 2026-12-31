import { isDuplicate } from "@zuwendung/foerderung";
import { eq } from "drizzle-orm";
import type { Db } from "./db/open.ts";
import { akte, treffer } from "./db/schema.ts";

export const duplicateMatches = (
  db: Pick<Db, "select">,
  input: Parameters<typeof isDuplicate>[0],
) => {
  const leads = db
    .select({
      id: treffer.id,
      name: treffer.name,
      giver: treffer.giver,
      sourceUrl: treffer.sourceUrl,
      status: treffer.status,
    })
    .from(treffer)
    .all();
  const manual = db
    .select({
      id: akte.id,
      name: akte.name,
      giver: akte.giver,
      sourceUrl: akte.sourceUrl,
      status: akte.status,
    })
    .from(akte)
    .where(eq(akte.external, true))
    .all();

  return [
    ...leads
      .filter((entry) => isDuplicate(entry, input))
      .map((entry) => ({ ...entry, group: "treffer" as const })),
    ...manual
      .filter((entry) => isDuplicate(entry, input))
      .map((entry) => ({ ...entry, group: "akten" as const })),
  ];
};
