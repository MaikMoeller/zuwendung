import { expect, it } from "vitest";
import {
  changedSinceAssessment,
  documentState,
  fitCounts,
  fittingRule,
  nextDeadlineUnconfirmed,
} from "./fit.ts";

const conditions = [
  { id: "club", kind: "verein", state: "bestaetigt" },
  { id: "project", kind: "projekt", state: "bestaetigt" },
] as const;
const rated = (
  conditionId: string,
  ideaId: string | null,
  rating: "erfuellt" | "nicht_erfuellt",
  state: "vorschlag" | "bestaetigt" = "bestaetigt",
) => ({ conditionId, ideaId, rating, state });

it("keeps unrated conditions and project conditions without an idea unclear", () => {
  expect(fitCounts(conditions, [rated("project", "a", "erfuellt")], null)).toMatchObject({
    erfuellt: 0,
    unklar: 2,
    ausschluss: 0,
  });
});

it("rates a project condition for each idea on its own", () => {
  const assessments = [
    rated("club", null, "erfuellt"),
    rated("project", "a", "erfuellt"),
    rated("project", "b", "nicht_erfuellt"),
  ];
  expect(fitCounts(conditions, assessments, "a")).toMatchObject({ erfuellt: 2, ausschluss: 0 });
  expect(fitCounts(conditions, assessments, "b")).toMatchObject({
    erfuellt: 1,
    ausschluss: 1,
    excludedIds: ["project"],
  });
});

it("counts proposals apart and never as an exclusion", () => {
  const proposed = [
    { id: "club", kind: "verein", state: "bestaetigt" },
    { id: "new", kind: "verein", state: "vorschlag" },
  ] as const;
  const assessments = [
    rated("club", null, "nicht_erfuellt", "vorschlag"),
    rated("new", null, "nicht_erfuellt"),
  ];
  expect(fitCounts(proposed, assessments, null)).toMatchObject({
    erfuellt: 0,
    unklar: 1,
    ausschluss: 0,
    vorschlaege: 2,
  });
});

it("notices a newer condition or subject", () => {
  const assessed = { conditionVersion: 2, subjectVersion: 3 };
  expect(changedSinceAssessment(assessed, assessed)).toBe(false);
  expect(changedSinceAssessment(assessed, { ...assessed, conditionVersion: 3 })).toBe(true);
  expect(changedSinceAssessment(assessed, { ...assessed, subjectVersion: 4 })).toBe(true);
});

it("drops a deadline rule that no longer fits", () => {
  const window = {
    deadlineState: "bekannt",
    deadline: "2027-03-31",
    deadlineRule: "fenster",
    deadlineFrom: "2027-01-01",
  } as const;
  expect(fittingRule(window)).toEqual({ deadlineRule: "fenster", deadlineFrom: "2027-01-01" });
  expect(fittingRule({ ...window, deadline: "2026-12-01" }).deadlineFrom).toBeNull();
  expect(fittingRule({ ...window, deadlineState: "unklar", deadline: null })).toEqual({
    deadlineRule: null,
    deadlineFrom: null,
  });
});

it("never carries a passed date into the next year", () => {
  const yearly = { deadline: "2027-03-31", deadlineRule: "jaehrlich" } as const;
  expect(nextDeadlineUnconfirmed("2027-03-31", yearly)).toBe(false);
  expect(nextDeadlineUnconfirmed("2027-04-01", yearly)).toBe(true);
  expect(nextDeadlineUnconfirmed("2027-04-01", { ...yearly, deadlineRule: null })).toBe(false);
});

it("tells whether a required document is there until the deadline", () => {
  const state = (validUntil: string | null) =>
    documentState("2027-01-10", "2027-03-31", { validUntil });
  expect(documentState("2027-01-10", null, null)).toBe("fehlt");
  expect(state(null)).toBe("gueltigkeit_unklar");
  expect(state("2027-01-09")).toBe("abgelaufen");
  expect(state("2027-03-30")).toBe("laeuft_vor_frist_ab");
  expect(state("2027-03-31")).toBe("vorhanden");
});
