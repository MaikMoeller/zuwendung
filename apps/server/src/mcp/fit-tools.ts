import { berlinDay, priorities } from "@zuwendung/foerderung";
import { z } from "zod";
import { id } from "../application/input.ts";
import type { Db } from "../db/open.ts";
import { fitService } from "../fit/conditions.ts";
import { releasedIdeas } from "../fit/ideas.ts";
import { conditionShape, createCondition, dutyShape } from "../fit/input.ts";
import { intake, proposeRating } from "../fit/intake.ts";
import { type createLead, rating } from "../fit/intake-input.ts";
import { releasedProfile } from "../fit/profile.ts";
import { programService } from "../fit/program.ts";
import { ideaStamp, profileStamp } from "../fit/stamp.ts";
import { reason, version } from "../funding-input.ts";
import { write } from "../payments/common.ts";
import { proofRefusal } from "../suche/changes.ts";
import { fullIdeas, fullProfile, programFit } from "./fit-views.ts";
import type { Register, Result } from "./tool.ts";
import { leadView } from "./views.ts";

const nothing = z.strictObject({});
const trefferId = id.describe("Kennung des Treffers");
const program = z.strictObject({ trefferId });
const conditionProposal = z
  .strictObject({
    trefferId,
    ...conditionShape,
    kind: createCondition.shape.kind.optional(),
    conditionId: id.optional(),
    version: version.optional(),
  })
  // Either a new condition with its kind, or a change with identifier and version.
  .refine((value) =>
    value.conditionId === undefined
      ? value.kind !== undefined && value.version === undefined
      : value.kind === undefined && value.version !== undefined,
  );
const ratingProposal = rating.extend({
  trefferId,
  conditionId: id,
  conditionVersion: version.describe("contentVersion aus passung_lesen"),
});
const priorityProposal = z.strictObject({ trefferId, priority: z.enum(priorities), reason });
const duty = z.strictObject({ trefferId, ...dutyShape });

type Action<S extends z.ZodType> = (args: z.output<S>) => Result;
export type SearchFitActions = {
  createLead: Action<typeof createLead>;
  readProfile: Action<typeof nothing>;
  listIdeas: Action<typeof nothing>;
};
export type WritingFitActions = {
  readFit: Action<typeof program>;
  proposeCondition: Action<typeof conditionProposal>;
  proposeRating: Action<typeof ratingProposal>;
  proposePriority: Action<typeof priorityProposal>;
  createDuty: Action<typeof duty>;
};

export const searchFitTools = (db: Db, now: () => number) => {
  const create = intake(db, now);
  return ({
    personId,
    name,
    right,
  }: {
    personId: string;
    name: string;
    right: "suche" | "schreiben";
  }): SearchFitActions => ({
    createLead: (input) => {
      const refusal =
        right === "suche" && proofRefusal(input.sourceUrl, input.checkedAt, berlinDay(now()));
      if (refusal) return refusal;
      const result = create(personId, input, { right, accessName: name });
      if ("row" in result) return { row: leadView(db, result.row) };
      if (!("matches" in result) || right === "schreiben") return result;
      const matches = result.matches.filter((match) => match.group === "treffer");
      return { error: "duplicate", matches };
    },
    readProfile: () => {
      const fields = releasedProfile(db);
      return { stamp: profileStamp(fields), fields };
    },
    listIdeas: () => ({
      rows: releasedIdeas(db).map((row) => ({ ...row, stamp: ideaStamp(row) })),
    }),
  });
};

export const writingFitTools = (db: Db, now: () => number) => {
  const { conditions, priorities: priority } = fitService(db, now);
  const { duties } = programService(db, now);
  return ({ personId, name }: { personId: string; name: string }) =>
    ({
      readProfile: () => fullProfile(db),
      listIdeas: () => fullIdeas(db),
      readFit: ({ trefferId }) => programFit(db, trefferId, now()),
      proposeCondition: ({ trefferId, conditionId, version, kind, text, source }) => {
        if (conditionId !== undefined && version !== undefined) {
          const fields = { version, text, source };
          return conditions.update(personId, trefferId, conditionId, fields, name);
        }
        if (kind === undefined) return { error: "invalid_input" };
        return conditions.create(personId, trefferId, { kind, text, source }, name);
      },
      proposeRating: ({ trefferId, conditionId, ...values }) =>
        write(db, personId, (tx, actor) => {
          const proposer = { right: "schreiben" as const, accessName: name };
          return proposeRating(tx, actor, now(), trefferId, conditionId, values, proposer);
        }),
      proposePriority: ({ trefferId, ...fields }) =>
        priority.set(personId, trefferId, { ...fields, version: null }, name),
      createDuty: ({ trefferId, ...fields }) => duties.create(personId, trefferId, fields, name),
    }) satisfies WritingFitActions & Pick<SearchFitActions, "readProfile" | "listIdeas">;
};

export const registerSearchFitTools = (register: Register, actions: SearchFitActions) => {
  register(
    "profil_lesen",
    "Liest das Vereinsprofil. Die Suche sieht nur freigegebene Felder. Fehlende Felder bleiben unklar.",
    nothing,
    true,
    actions.readProfile,
  );
  register(
    "ideen_lesen",
    "Liest die Projektideen mit ihren Kennungen. Die Suche sieht nur freigegebene Felder.",
    nothing,
    true,
    actions.listIdeas,
  );
};

export const registerWritingFitTools = (register: Register, actions: WritingFitActions) => {
  register(
    "passung_lesen",
    "Liest die Passung eines Treffers mit Bedingungen, Bewertungen, Priorität, Unterlagen und Pflichten.",
    program,
    true,
    actions.readFit,
  );
  register(
    "bedingung_vorschlagen",
    "Schlägt eine Bedingung mit Fundstelle vor. Mit conditionId und version änderst du einen eigenen Vorschlag, Bestätigtes bleibt.",
    conditionProposal,
    false,
    actions.proposeCondition,
  );
  register(
    "bewertung_vorschlagen",
    "Schlägt eine Bewertung vor. Vereinsbedingungen ohne ideaId, Projektbedingungen mit ideaId. Nenne den gelesenen Stand mit conditionVersion und subjectStamp. Die Idee wird dabei verknüpft.",
    ratingProposal,
    false,
    actions.proposeRating,
  );
  register(
    "prioritaet_vorschlagen",
    "Schlägt eine Priorität mit Begründung vor.",
    priorityProposal,
    false,
    actions.proposePriority,
  );
  register(
    "programmpflicht_anlegen",
    "Schlägt eine erwartete Pflicht des Programms mit Fundstelle vor.",
    duty,
    false,
    actions.createDuty,
  );
};
