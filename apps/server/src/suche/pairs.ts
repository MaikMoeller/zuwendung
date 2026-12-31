import type { ConditionKind } from "@zuwendung/foerderung";
import { and, asc, eq, isNull, ne } from "drizzle-orm";
import { idea } from "../db/catalog-schema.ts";
import { assessment, condition, trefferIdea } from "../db/fit-schema.ts";
import type { Db } from "../db/open.ts";
import { treffer } from "../db/schema.ts";
import type { ReadDb } from "../dispatch/subject.ts";
import { releasedIdeas } from "../fit/ideas.ts";
import { profileStateOf, releasedProfile } from "../fit/profile.ts";
import { ideaStamp, profileStamp, type Right, subjectStamp } from "../fit/stamp.ts";

type Assessment = typeof assessment.$inferSelect;
type Subject = { id: string | null; title: string | null; fits: (entry: Assessment) => boolean };

const seenAs = (stamp: string) => (entry: Assessment) => entry.searchStamp === stamp;

/**
 * Ratings from before the stamp was kept get it once at the start. One that was up to date then
 * stands for what the search sees now, an outdated one for nothing.
 */
export const stampOldRatings = (db: Db) =>
  db.transaction(
    (tx) => {
      const club = profileStateOf(tx).version;
      const ideas = new Map(
        tx
          .select({ id: idea.id, version: idea.contentVersion })
          .from(idea)
          .all()
          .map(({ id, version }) => [id, version]),
      );
      const old = tx.select().from(assessment).where(isNull(assessment.searchStamp)).all();
      for (const { id, ideaId, subjectVersion } of old) {
        const current = ideaId === null ? club : ideas.get(ideaId);
        const stamp = subjectVersion === current ? subjectStamp(tx, "suche", ideaId) : null;
        tx.update(assessment)
          .set({ searchStamp: stamp ?? "" })
          .where(eq(assessment.id, id))
          .run();
      }
    },
    { behavior: "immediate" },
  );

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
