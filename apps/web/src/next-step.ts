import { compareDays, daysUntil, isOverdue } from "./deadlines/model.ts";
import type { CaseData } from "./deadlines/types.ts";
import { badgeCounts } from "./fit/badges.ts";
import { isChecked } from "./fit/counts.ts";
import type { CaseSummary, KeyData, Summary } from "./fit/types.ts";
import type { Case, Lead } from "./funding.ts";

type Dates = Pick<Case, "deadline" | "deadlineState"> & Partial<Pick<KeyData, "deadlineRule">>;

/** What the stored data says about the time that is left. */
export const daysLeft = (row: Dates, today: string) => {
  if (row.deadlineRule === "pausiert") return { kind: "pausiert" as const };
  if (row.deadline)
    return { kind: "datum" as const, date: row.deadline, days: daysUntil(row.deadline, today) };
  return { kind: row.deadlineState === "laufend" ? ("laufend" as const) : ("unklar" as const) };
};
export type DaysLeft = ReturnType<typeof daysLeft>;

const running = new Set<string>(["entwurf", "eingereicht", "bewilligt"]);

type LeadData = {
  row: Pick<Lead, "status"> & Dates;
  today: string;
  fit: Summary;
  akten: Pick<CaseSummary, "id" | "name" | "status">[];
};

/** How many conditions are unclear. Null if nobody checked them yet. */
const unclearOf = (fit: Summary) => {
  const counts = badgeCounts(fit);
  if (fit.ideas.filter((idea) => isChecked(idea.counts)).length > 1) return "je_idee" as const;
  return isChecked(counts) ? counts.unklar : null;
};

/** What to do next with a programme, from stored data only. */
export const leadStep = ({ row, today, fit, akten }: LeadData) => {
  if (row.status === "abgelehnt") return { kind: "wiederherstellen" as const };
  if (row.status === "verfolgt") {
    const open = akten.filter(({ status }) => running.has(status));
    return open.length ? { kind: "akte" as const, akten: open } : { kind: "ohne_akte" as const };
  }
  return {
    kind: "entscheiden" as const,
    unclear: unclearOf(fit),
    excluded: badgeCounts(fit).ausschluss,
    deadline: daysLeft(row, today),
  };
};
export type LeadStep = ReturnType<typeof leadStep>;

/** What the page of a case knows about its application. Null stands for unknown. */
export type ApplicationState = {
  openPoints: number | null;
  approved: boolean;
  submission: "sending" | "uncertain" | "sent" | "failed" | null;
};

type StepData = Pick<CaseData, "today" | "granted" | "expected"> & {
  row: Pick<Case, "status" | "external"> & Dates;
  application: ApplicationState | null;
};

const draftStep = ({ row, today, application }: StepData) => {
  const deadline = daysLeft(row, today);
  if (row.external) return { kind: "extern" as const, deadline };
  const submission = application?.submission;
  if (submission === "sending" || submission === "uncertain") return { kind: "versand" as const };
  if (application?.approved) return { kind: "einreichen" as const, deadline };
  if (application?.openPoints === 0) return { kind: "freigeben" as const, deadline };
  return { kind: "antrag" as const, openPoints: application?.openPoints ?? null, deadline };
};

const openObligations = (data: Pick<CaseData, "granted">) =>
  (data.granted?.obligations ?? [])
    .filter(({ fulfilledAt }) => fulfilledAt === null)
    .toSorted((first, second) => compareDays(first.due, second.due));

const grantedStep = (data: StepData) => {
  const open = openObligations(data);
  const [next] = open;
  // Only confirmed duties can be decided here.
  const undecided = data.expected.filter(({ state, match }) => state === "bestaetigt" && !match);
  if (undecided.length && !(next && isOverdue(next.due, data.today)))
    return { kind: "abgleich" as const, count: undecided.length };
  if (next) {
    const { id, title, due } = next;
    return { kind: "pflicht" as const, obligation: { id, title, due }, open: open.length };
  }
  return { kind: data.granted?.obligations.length ? "abschliessen" : "pflichten" } as const;
};

/** What to do next with a case, from stored data only. */
export const caseStep = (data: StepData) => {
  switch (data.row.status) {
    case "entwurf":
      return draftStep(data);
    case "eingereicht":
      return { kind: "bescheid" as const };
    case "bewilligt":
      return grantedStep(data);
    case "abgeschlossen":
      return { kind: "abgeschlossen" as const, open: openObligations(data).length };
    case "abgelehnt":
      return { kind: "abgelehnt" as const };
    case "verworfen":
      return { kind: "zurueckholen" as const };
  }
};
export type CaseStep = ReturnType<typeof caseStep>;
