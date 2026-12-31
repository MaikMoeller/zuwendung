import {
  conditionKinds,
  deadlineRules,
  deadlineStates,
  earlyStarts,
  ideaFields,
  obligationKinds,
  priorities,
  ratings,
  source,
} from "@zuwendung/foerderung";
import { z } from "zod";
import { id } from "../application/input.ts";
import { title } from "../deadlines/input.ts";
import { plainText, reason, version } from "../funding-input.ts";
import { createObligation, obligationFields } from "../reports/input.ts";

/** Upper bounds, so that one page stays readable and a request stays small. */
export const limits = {
  ideas: 200,
  links: 20,
  conditions: 50,
  ratings: 200,
  documents: 50,
  duties: 50,
  aliases: 30,
  sources: 20,
  persons: 30,
  contacts: 200,
} as const;

const text = (max: number) => z.string().trim().max(max).refine(plainText);
const required = (max: number) => text(max).min(1);
const date = z.iso.date();
const cents = z.int().nonnegative().nullable();
/** Null means that nothing is stored in this place yet. */
const slot = version.nullable();

export const profileText = z.strictObject({ version, text: text(5000) });
export const release = z.strictObject({ version, released: z.boolean() });
export const registered = z.strictObject({ version, purposesVersion: version, date });

export const ideaShape = {
  title: required(200),
  problem: text(5000),
  goal: text(5000),
  audience: text(2000),
  measures: text(5000),
  location: text(500),
  period: text(500),
  purposes: text(2000),
  totalCostCents: cents,
  fundingNeedCents: cents,
};
export const createIdea = z.strictObject(ideaShape).partial().required({ title: true });
export const updateIdea = z.strictObject({ ...ideaShape, version });
export const releaseIdea = release.extend({ field: z.enum(ideaFields) });
export const archiveIdea = z.strictObject({ version, archived: z.boolean() });

const link = text(2048).refine((value) => source(value) !== null);
export const updateGiver = z.strictObject({
  version,
  name: required(200),
  newAliases: z.array(required(200)).max(limits.aliases),
  focus: text(5000),
  region: text(1000),
  sources: z
    .array(z.strictObject({ url: link, checkedOn: date.nullable(), nextCheckOn: date.nullable() }))
    .max(limits.sources),
  persons: z
    .array(
      z.strictObject({ name: required(200), role: text(200), email: text(254), phone: text(100) }),
    )
    .max(limits.persons),
  contacts: z
    .array(z.strictObject({ date, who: required(200), what: required(2000) }))
    .max(limits.contacts),
});
export const mergeGivers = z.strictObject({ version, sourceId: id, sourceVersion: version });

const optional = (max: number) => required(max).nullable();
type Rule = {
  deadlineState: (typeof deadlineStates)[number];
  deadline: string | null;
  deadlineRule?: (typeof deadlineRules)[number] | null | undefined;
  deadlineFrom?: string | null | undefined;
  deadlineFixed?: boolean | null | undefined;
};
/** A rule fits only the kind of deadline it describes. */
export const ruleFits = ({ deadlineRule, deadlineState }: Rule) =>
  !deadlineRule || deadlineState === (deadlineRule === "pausiert" ? "unklar" : "bekannt");
export const fixedFits = ({ deadlineFixed, deadlineState, deadlineRule }: Rule) =>
  !deadlineFixed || (deadlineState === "bekannt" && !deadlineRule);
export const windowFits = ({ deadlineRule, deadlineFrom, deadline }: Rule) =>
  !deadlineFrom || (deadlineRule === "fenster" && deadline !== null && deadlineFrom <= deadline);

export const keyDataShape = {
  fundingType: optional(500),
  fundingRate: z.int().min(0).max(100).nullable(),
  ownShare: optional(1000),
  eligibleCosts: optional(2000),
  earlyStart: z.enum(earlyStarts).nullable(),
  reportingDuties: optional(2000),
  effort: z.int().min(1).max(5).nullable(),
  deadlineRule: z.enum(deadlineRules).nullable(),
  deadlineFrom: date.nullable(),
  /** True once somebody has named the date as a fixed one, otherwise its kind is unclear. */
  deadlineFixed: z.boolean().nullable().optional(),
};
export const keyData = z
  .strictObject({
    version,
    ...keyDataShape,
    deadlineState: z.enum(deadlineStates),
    deadline: date.nullable(),
  })
  .refine((value) => (value.deadlineState === "bekannt") === (value.deadline !== null))
  .refine(ruleFits)
  .refine(windowFits)
  .refine(fixedFits);

export const conditionShape = {
  text: required(1000),
  source: required(500),
};
export const createCondition = z.strictObject({ kind: z.enum(conditionKinds), ...conditionShape });
export const updateCondition = z.strictObject({ ...conditionShape, version });
export const assess = z.strictObject({
  ideaId: id.nullable(),
  rating: z.enum(ratings),
  reason,
  version: slot,
  /** What was read while rating: the contents of the condition and of the profile or idea. */
  conditionVersion: version,
  subjectVersion: version,
});
export const confirmAssessment = z.strictObject({ ideaId: id.nullable(), id, version });
export const confirmPriority = z.strictObject({ id, version });
export const pursue = z
  .strictObject({
    version,
    ideaId: id.nullable(),
    deadlineState: z.enum(deadlineStates),
    deadline: date.nullable(),
    reason: reason.optional(),
    confirmRunning: z.boolean().optional(),
  })
  .refine((value) => (value.deadlineState === "bekannt") === (value.deadline !== null));
export const priority = z.strictObject({ priority: z.enum(priorities), reason, version: slot });

const documentShape = { name: required(200), source: required(500), fileId: id.nullable() };
export const createDocument = z.strictObject(documentShape);
export const updateDocument = z.strictObject({ ...documentShape, version });

export const dutyShape = {
  kind: z.enum(obligationKinds),
  title,
  timing: required(500),
  source: required(500),
  requirements: text(5000),
  includeReceipts: z.boolean(),
};
export const createDuty = z.strictObject(dutyShape);
export const updateDuty = z.strictObject({ ...dutyShape, version });

/** A decision names the version of the expected duty the person compared. */
export const adoptDuty = createObligation.extend({
  version,
  /** Where the notice says so. The announcement of the programme is not enough. */
  source: obligationFields.source.refine((value) => value.trim() !== ""),
});
export const discardDuty = z.strictObject({ reason, version });
