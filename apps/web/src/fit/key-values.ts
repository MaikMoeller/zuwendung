import type { KeyData } from "./types.ts";

type Stored = Pick<KeyData, "deadlineRule" | "deadlineFixed"> & { deadlineState: string };

/** One choice stands for the deadline state and the rule of the server. */
export const deadlineKind = (row: Stored) => {
  if (row.deadlineRule) return row.deadlineRule;
  // A date alone does not say what kind it is.
  if (row.deadlineState === "bekannt") return row.deadlineFixed ? "fest" : "unklar";
  return row.deadlineState;
};
export const dated = (kind: string) => ["fest", "jaehrlich", "fenster"].includes(kind);

const within = (value: string | undefined, from: number, to: number) => {
  const text = value?.trim() ?? "";
  return !text || (/^\d+$/.test(text) && Number(text) >= from && Number(text) <= to);
};

/** The first number that cannot be stored. An empty field takes the value back, a typo must not. */
export const invalidNumber = (sent: Record<string, string>) => {
  if (!within(sent.fundingRate, 0, 100)) return "rate" as const;
  return within(sent.effort, 1, 5) ? null : ("effort" as const);
};

export const keyBody = (sent: Record<string, string>) => {
  const optional = (value = "") => value.trim() || null;
  const number = (value = "") => (value.trim() ? Number(value) : null);
  const kind = sent.kind ?? "unklar";
  const date = dated(kind) || kind === "unklar" ? sent.deadline || null : null;
  const state = date ? "bekannt" : kind === "laufend" ? kind : "unklar";
  const rule =
    kind === "pausiert" || ((kind === "jaehrlich" || kind === "fenster") && date) ? kind : null;
  return {
    fundingType: optional(sent.fundingType),
    fundingRate: number(sent.fundingRate),
    ownShare: optional(sent.ownShare),
    eligibleCosts: optional(sent.eligibleCosts),
    earlyStart: sent.earlyStart || null,
    reportingDuties: optional(sent.reportingDuties),
    effort: number(sent.effort),
    deadlineState: state,
    deadline: date,
    deadlineRule: rule,
    deadlineFrom: rule === "fenster" ? sent.deadlineFrom || null : null,
    deadlineFixed: kind === "fest" && date !== null,
  };
};
