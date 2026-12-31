import {
  berlinDay,
  changedSinceAssessment,
  documentState,
  fitCounts,
  nextDeadlineUnconfirmed,
} from "@zuwendung/foerderung";
import { asc, eq } from "drizzle-orm";
import { applicationFile } from "../db/application-schema.ts";
import { idea } from "../db/catalog-schema.ts";
import {
  assessment,
  condition,
  programDocument,
  programObligation,
  trefferIdea,
  trefferPriority,
} from "../db/fit-schema.ts";
import { akte } from "../db/schema.ts";
import type { ReadDb } from "../dispatch/subject.ts";
import { findProgram } from "./common.ts";
import { profileStateOf } from "./profile.ts";

const ratedConditions = (db: ReadDb, trefferId: string) => ({
  conditions: db
    .select()
    .from(condition)
    .where(eq(condition.trefferId, trefferId))
    .orderBy(asc(condition.kind), asc(condition.id))
    .all(),
  assessments: db
    .select({ assessment })
    .from(assessment)
    .innerJoin(condition, eq(condition.id, assessment.conditionId))
    .where(eq(condition.trefferId, trefferId))
    .all()
    .map((row) => row.assessment),
});

const linkedIdeas = (db: ReadDb, trefferId: string) =>
  db
    .select({
      id: idea.id,
      title: idea.title,
      contentVersion: idea.contentVersion,
      archivedAt: idea.archivedAt,
    })
    .from(trefferIdea)
    .innerJoin(idea, eq(idea.id, trefferIdea.ideaId))
    .where(eq(trefferIdea.trefferId, trefferId))
    .orderBy(asc(idea.title), asc(idea.id))
    .all();

const priorities = (db: ReadDb, trefferId: string) => {
  const rows = db
    .select()
    .from(trefferPriority)
    .where(eq(trefferPriority.trefferId, trefferId))
    .all();
  return {
    priority: rows.find((row) => row.state === "bestaetigt") ?? null,
    priorityProposal: rows.find((row) => row.state === "vorschlag") ?? null,
  };
};

/** Priority and the three numbers for the list, once without and once for each linked idea. */
export const fitSummary = (db: ReadDb, trefferId: string) => {
  const { conditions, assessments } = ratedConditions(db, trefferId);
  const numbers = (ideaId: string | null) => {
    const {
      excludedIds: _excluded,
      unclearIds: _unclear,
      ...counts
    } = fitCounts(conditions, assessments, ideaId);
    return counts;
  };
  return {
    ...priorities(db, trefferId),
    counts: numbers(null),
    ideas: linkedIdeas(db, trefferId).map(({ id, title }) => ({ id, title, counts: numbers(id) })),
  };
};

const documentsOf = (db: ReadDb, trefferId: string, today: string, deadline: string | null) =>
  db
    .select({
      document: programDocument,
      fileName: applicationFile.name,
      file: applicationFile.validUntil,
    })
    .from(programDocument)
    .leftJoin(applicationFile, eq(applicationFile.id, programDocument.fileId))
    .where(eq(programDocument.trefferId, trefferId))
    .orderBy(asc(programDocument.name), asc(programDocument.id))
    .all()
    .map(({ document, fileName, file }) => ({
      ...document,
      fileName,
      validUntil: file,
      status: documentState(today, deadline, document.fileId ? { validUntil: file } : null),
    }));

/** Everything about how one programme fits, for signed-in people only. */
export const readFit = (db: ReadDb, trefferId: string, timestamp: number) => {
  const program = findProgram(db, trefferId);
  if (!program) return null;
  const today = berlinDay(timestamp);
  const { conditions, assessments } = ratedConditions(db, trefferId);
  const ideas = linkedIdeas(db, trefferId);
  const profileVersion = profileStateOf(db).version;
  const current = (ideaId: string | null) =>
    ideaId === null ? profileVersion : ideas.find((entry) => entry.id === ideaId)?.contentVersion;
  return {
    ...fitSummary(db, trefferId),
    today,
    nextDeadlineUnconfirmed: nextDeadlineUnconfirmed(today, program),
    conditions: conditions.map((row) => ({
      ...row,
      // Ratings for an idea that was unlinked stay stored but are not shown.
      assessments: assessments
        .filter((entry) => entry.conditionId === row.id && current(entry.ideaId) !== undefined)
        .map((entry) => ({
          ...entry,
          changedSince: changedSinceAssessment(entry, {
            conditionVersion: row.contentVersion,
            subjectVersion: current(entry.ideaId) ?? entry.subjectVersion,
          }),
        })),
    })),
    documents: documentsOf(db, trefferId, today, program.deadline),
    obligations: db
      .select()
      .from(programObligation)
      .where(eq(programObligation.trefferId, trefferId))
      .orderBy(asc(programObligation.title), asc(programObligation.id))
      .all(),
    akten: db
      .select({
        id: akte.id,
        name: akte.name,
        status: akte.status,
        ideaId: akte.ideaId,
        deadline: akte.deadline,
      })
      .from(akte)
      .where(eq(akte.trefferId, trefferId))
      .orderBy(asc(akte.name), asc(akte.id))
      .all(),
  };
};
