import type { ConditionKind } from "@zuwendung/foerderung";
import { and, asc, eq, isNull, ne } from "drizzle-orm";
import { idea } from "../db/catalog-schema.ts";
import { assessment, condition, trefferIdea } from "../db/fit-schema.ts";
import { treffer } from "../db/schema.ts";
import type { ReadDb } from "../dispatch/subject.ts";
import { releasedIdeas } from "../fit/ideas.ts";
import { profileStateOf, releasedProfile } from "../fit/profile.ts";
import { ideaStamp, profileStamp, type Right } from "../fit/stamp.ts";

type Assessment = typeof assessment.$inferSelect;
type Subject = { id: string | null; title: string | null; fits: (entry: Assessment) => boolean };

/** Ratings from before the stamp was kept say nothing, so only the condition decides for them. */
const seenAs = (stamp: string) => (entry: Assessment) =>
  entry.searchStamp === null || entry.searchStamp === stamp;

/** Club and ideas as the access sees them, each with the test whether a rating is still current. */
const subjectsOf = (db: ReadDb, right: Right): { club: Subject; ideas: Subject[] } => {
  if (right === "suche")
    return {
      club: { id: null, title: null, fits: seenAs(profileStamp(releasedProfile(db))) },
      ideas: releasedIdeas(db).map((row) => ({
        id: row.id,
        title: row.title === undefined ? null : String(row.title),
        fits: seenAs(ideaStamp(row)),
      })),
    };
  const { version } = profileStateOf(db);
  return {
    club: { id: null, title: null, fits: (entry) => entry.subjectVersion === version },
    ideas: db
      .select()
      .from(idea)
      .where(isNull(idea.archivedAt))
      .orderBy(asc(idea.id))
      .all()
      .map((row) => ({
        id: row.id,
        title: row.title,
        fits: (entry) => entry.subjectVersion === row.contentVersion,
      })),
  };
};

export type OpenPair = {
  trefferId: string;
  trefferName: string;
  conditionId: string;
  conditionVersion: number;
  kind: ConditionKind;
  text: string;
  source: string;
  idea: { id: string; title: string | null } | null;
};

/**
 * Every condition with the club or a linked idea that neither a rating nor a proposal covers as
 * things stand today. The right decides what counts as a change, so the search never learns that
 * an internal text was edited.
 */
export const openPairs = (db: ReadDb, right: Right): OpenPair[] => {
  const { club, ideas } = subjectsOf(db, right);
  const ratings = Map.groupBy(db.select().from(assessment).all(), (row) => row.conditionId);
  const links = Map.groupBy(db.select().from(trefferIdea).all(), (row) => row.trefferId);
  return db
    .select({ condition, trefferName: treffer.name })
    .from(condition)
    .innerJoin(treffer, and(eq(treffer.id, condition.trefferId), ne(treffer.status, "abgelehnt")))
    .orderBy(asc(treffer.name), asc(treffer.id), asc(condition.id))
    .all()
    .flatMap(({ condition: row, trefferName }) => {
      const linked = new Set(links.get(row.trefferId)?.map(({ ideaId }) => ideaId));
      const subjects =
        row.kind === "verein" ? [club] : ideas.filter(({ id }) => id !== null && linked.has(id));
      return subjects
        .filter(
          (subject) =>
            !ratings
              .get(row.id)
              ?.some(
                (entry) =>
                  entry.ideaId === subject.id &&
                  entry.conditionVersion === row.contentVersion &&
                  subject.fits(entry),
              ),
        )
        .map(({ id, title }) => ({
          trefferId: row.trefferId,
          trefferName,
          conditionId: row.id,
          conditionVersion: row.contentVersion,
          kind: row.kind,
          text: row.text,
          source: row.source,
          idea: id === null ? null : { id, title },
        }));
    });
};
