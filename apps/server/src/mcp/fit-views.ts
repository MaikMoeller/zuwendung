import { ideaFields } from "@zuwendung/foerderung";
import { asc } from "drizzle-orm";
import { idea } from "../db/catalog-schema.ts";
import type { Db } from "../db/open.ts";
import { readProfile } from "../fit/profile.ts";
import { readFit } from "../fit/read.ts";

/** The whole profile for the writing right, without proofs of charitable status. */
export const fullProfile = (db: Db) => ({
  fields: readProfile(db).fields.map(({ field, text, released }) => ({ field, text, released })),
});

export const fullIdeas = (db: Db) => ({
  rows: db
    .select()
    .from(idea)
    .orderBy(asc(idea.title), asc(idea.id))
    .all()
    .map((row) => ({
      id: row.id,
      ...Object.fromEntries(ideaFields.map((field) => [field, row[field]])),
      released: row.released,
      archived: row.archivedAt !== null,
    })),
});

/** How a programme fits, without file identifiers, file names, proofs, cases or persons. */
export const programFit = (db: Db, trefferId: string, timestamp: number) => {
  const fit = readFit(db, trefferId, timestamp);
  if (!fit) return { error: "not_found" as const };
  return {
    priority: fit.priority && {
      priority: fit.priority.priority,
      reason: fit.priority.reason,
    },
    priorityProposal: fit.priorityProposal && {
      priority: fit.priorityProposal.priority,
      reason: fit.priorityProposal.reason,
    },
    counts: fit.counts,
    ideas: fit.ideas,
    nextDeadlineUnconfirmed: fit.nextDeadlineUnconfirmed,
    conditions: fit.conditions.map((row) => ({
      id: row.id,
      version: row.version,
      kind: row.kind,
      text: row.text,
      source: row.source,
      state: row.state,
      assessments: row.assessments.map((entry) => ({
        ideaId: entry.ideaId,
        rating: entry.rating,
        reason: entry.reason,
        state: entry.state,
        changedSince: entry.changedSince,
      })),
    })),
    documents: fit.documents.map(({ name, source, status }) => ({ name, source, status })),
    duties: fit.obligations.map(
      ({ kind, title, timing, source, requirements, includeReceipts, state }) => ({
        kind,
        title,
        timing,
        source,
        requirements,
        includeReceipts,
        state,
      }),
    ),
  };
};
