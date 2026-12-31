/** Profile, project ideas and how well a programme fits them. No database here. */
export const profileFields = [
  "rechtsform",
  "sitz",
  "wirkungsgebiet",
  "satzungszwecke",
  "taetigkeiten",
  "zielgruppen",
  "bisherige_projekte",
] as const;
export type ProfileField = (typeof profileFields)[number];

export const ideaFields = [
  "title",
  "problem",
  "goal",
  "audience",
  "measures",
  "location",
  "period",
  "purposes",
  "totalCostCents",
  "fundingNeedCents",
] as const;
export type IdeaField = (typeof ideaFields)[number];

export const conditionKinds = ["verein", "projekt"] as const;
export type ConditionKind = (typeof conditionKinds)[number];
export const proposalStates = ["vorschlag", "bestaetigt"] as const;
export type ProposalState = (typeof proposalStates)[number];
export const ratings = ["erfuellt", "unklar", "nicht_erfuellt"] as const;
export type Rating = (typeof ratings)[number];
export const priorities = ["hoch", "mittel", "niedrig"] as const;
export const earlyStarts = ["ja", "nein"] as const;
export const deadlineRules = ["jaehrlich", "fenster", "pausiert"] as const;
export type DeadlineRule = (typeof deadlineRules)[number];
export const matchDecisions = ["uebernommen", "geaendert", "verworfen"] as const;

type Condition = { id: string; kind: ConditionKind; state: ProposalState };
type Assessment = {
  conditionId: string;
  ideaId: string | null;
  rating: Rating;
  state: ProposalState;
};

/**
 * Counts for the club and one idea. Without an idea every project condition stays unclear.
 * Only a confirmed condition with a confirmed rating counts, proposals are counted apart.
 */
export const fitCounts = (
  conditions: readonly Condition[],
  assessments: readonly Assessment[],
  ideaId: string | null,
) => {
  const met: string[] = [];
  const unclear: string[] = [];
  const excluded: string[] = [];
  // let: proposals are summed while the conditions are sorted.
  let proposals = 0;
  for (const condition of conditions) {
    const subject = condition.kind === "verein" ? null : ideaId;
    const own =
      condition.kind === "projekt" && ideaId === null
        ? []
        : assessments.filter(
            (entry) => entry.conditionId === condition.id && entry.ideaId === subject,
          );
    proposals += own.filter((entry) => entry.state === "vorschlag").length;
    if (condition.state === "vorschlag") {
      proposals += 1;
      continue;
    }
    const rating = own.find((entry) => entry.state === "bestaetigt")?.rating ?? "unklar";
    const bucket = { erfuellt: met, unklar: unclear, nicht_erfuellt: excluded }[rating];
    bucket.push(condition.id);
  }
  return {
    erfuellt: met.length,
    unklar: unclear.length,
    ausschluss: excluded.length,
    vorschlaege: proposals,
    excludedIds: excluded,
    unclearIds: unclear,
  };
};

type Versions = { conditionVersion: number; subjectVersion: number };
/** The condition, or the profile or idea it was rated against, is newer than the rating. */
export const changedSinceAssessment = (assessed: Versions, current: Versions) =>
  current.conditionVersion > assessed.conditionVersion ||
  current.subjectVersion > assessed.subjectVersion;

type Deadline = {
  deadlineState: "unklar" | "bekannt" | "laufend";
  deadline: string | null;
  deadlineRule: DeadlineRule | null;
  deadlineFrom: string | null;
  deadlineFixed?: boolean | null | undefined;
};

/** Drops a rule or a window start that no longer fits the deadline, instead of guessing one. */
export const fittingRule = (value: Deadline) => {
  const { deadlineState, deadline, deadlineRule, deadlineFrom, deadlineFixed } = value;
  const fits =
    deadlineRule === "pausiert" ? deadlineState === "unklar" : deadlineState === "bekannt";
  const rule = deadlineRule !== null && fits ? deadlineRule : null;
  const from =
    rule === "fenster" && deadline !== null && deadlineFrom !== null && deadlineFrom <= deadline
      ? deadlineFrom
      : null;
  const fixed = deadlineFixed === true && rule === null && deadlineState === "bekannt";
  return {
    deadlineRule: rule,
    deadlineFrom: from,
    ...(deadlineFixed !== undefined && { deadlineFixed: fixed ? true : null }),
  };
};

/** A passed yearly date or window is never carried into the next year, the next one is open. */
export const nextDeadlineUnconfirmed = (
  today: string,
  { deadline, deadlineRule }: Pick<Deadline, "deadline" | "deadlineRule">,
) =>
  (deadlineRule === "jaehrlich" || deadlineRule === "fenster") &&
  deadline !== null &&
  deadline < today;

export type RequiredDocumentState =
  | "vorhanden"
  | "fehlt"
  | "abgelaufen"
  | "laeuft_vor_frist_ab"
  | "gueltigkeit_unklar";

/** `file` is null while no club document is linked. */
export const documentState = (
  today: string,
  deadline: string | null,
  file: { validUntil: string | null } | null,
): RequiredDocumentState => {
  if (!file) return "fehlt";
  if (file.validUntil === null) return "gueltigkeit_unklar";
  if (file.validUntil < today) return "abgelaufen";
  return deadline !== null && file.validUntil < deadline ? "laeuft_vor_frist_ab" : "vorhanden";
};
