import { characterCount, costTotals } from "@zuwendung/foerderung";
import type { z } from "zod";
import { documents, draftService, readDraft } from "../application/draft.ts";
import type * as input from "../application/input.ts";
import { portalPacket } from "../application/preview.ts";
import type { Db } from "../db/open.ts";
import { proofFileIds } from "./proofs.ts";

type Id = { id: string };
type Value<T extends z.ZodType> = Id & z.infer<T>;

const readApplication = (db: Db, id: string) => {
  const draft = readDraft(db, id);
  if (!draft) return { error: "not_found" as const };
  const proofs = proofFileIds(db);
  return {
    ...draft.content,
    version: draft.version,
    texts: draft.content.texts.map((text) => ({ ...text, characters: characterCount(text.text) })),
    totals: costTotals(draft.content.cost.items),
    files: draft.files
      .filter((file) => !proofs.has(file.id))
      .map(({ name, type, content }) => ({ name, type, size: content.length })),
    documents: Object.fromEntries(
      documents(db)
        .list()
        .filter((file) => !proofs.has(file.id))
        .map(({ id, name, type, size }) => [id, { name, type, size }]),
    ),
  };
};

export const applicationTools = (db: Db, now: () => number) => {
  const drafts = draftService(db, now);
  return ({ personId, name }: { personId: string; name: string }) => ({
    readApplication: ({ id }: Id) => readApplication(db, id),
    writeText: ({ id, ...value }: Value<typeof input.writeText>) =>
      drafts.writeText(personId, id, value, name),
    writeCover: ({ id, ...value }: Value<typeof input.writeCover>) =>
      drafts.writeCover(personId, id, value, name),
    writeCosts: ({ id, ...value }: Value<typeof input.writeCosts>) =>
      drafts.writeCosts(personId, id, value, name),
    askQuestion: ({ id, ...value }: Value<typeof input.askQuestion>) =>
      drafts.askQuestion(personId, id, value, name),
    selectDocument: ({ id, ...value }: Value<typeof input.selectDocument>) =>
      drafts.selectDocument(personId, id, value, name, proofFileIds),
    readPortalPacket: ({ id }: Id) => portalPacket(db, id, proofFileIds(db)),
  });
};
