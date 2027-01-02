import { describe, expect, it } from "vitest";
import type { CaseData } from "./deadlines/types.ts";
import type { Counts } from "./fit/types.ts";
import type { CaseStatus } from "./funding.ts";
import { caseStep, daysLeft, leadStep } from "./next-step.ts";

const today = "2027-01-01";
const none: Counts = { erfuellt: 0, unklar: 0, ausschluss: 0, vorschlaege: 0 };
const known = { deadlineState: "bekannt", deadline: "2027-01-31" } as const;
const unknown = { deadlineState: "unklar", deadline: null } as const;

describe("daysLeft", () => {
  it("counts only from a stored date", () => {
    expect(daysLeft(known, today)).toEqual({ kind: "datum", date: "2027-01-31", days: 30 });
    expect(daysLeft({ ...known, deadline: "2026-12-31" }, today)).toMatchObject({ days: -1 });
  });
  it("says what is stored without a date", () => {
    expect(daysLeft(unknown, today)).toEqual({ kind: "unklar" });
    expect(daysLeft({ ...unknown, deadlineState: "laufend" }, today)).toEqual({ kind: "laufend" });
    expect(daysLeft({ ...known, deadlineRule: "pausiert" }, today)).toEqual({ kind: "pausiert" });
  });
});

const lead = (
  status: "neu" | "verfolgt" | "abgelehnt",
  counts = none,
  ideas: Counts[] = [],
  akten: { id: string; status: CaseStatus }[] = [],
) =>
  leadStep({
    row: { status, ...known },
    today,
    fit: {
      priority: null,
      priorityProposal: null,
      counts,
      ideas: ideas.map((entry, index) => ({ id: `${index}`, title: "", counts: entry })),
    },
    akten: akten.map((entry) => ({ ...entry, name: entry.id })),
  });

describe("leadStep", () => {
  it("asks for a decision about a new programme", () => {
    expect(lead("neu", { ...none, unklar: 2, ausschluss: 1 })).toEqual({
      kind: "entscheiden",
      unclear: 2,
      excluded: 1,
      deadline: { kind: "datum", date: "2027-01-31", days: 30 },
    });
  });
  it("does not take an unchecked fit for a clear one", () => {
    expect(lead("neu")).toMatchObject({ unclear: null, excluded: 0 });
    expect(lead("neu", { ...none, vorschlaege: 2 })).toMatchObject({ unclear: null });
  });
  it("names no single number for several ideas", () => {
    const two = [
      { ...none, unklar: 1 },
      { ...none, erfuellt: 1, ausschluss: 1 },
    ];
    expect(lead("neu", { ...none, unklar: 3 }, two)).toMatchObject({ unclear: "je_idee" });
    expect(lead("neu", { ...none, unklar: 3 }, two.slice(0, 1))).toMatchObject({ unclear: 1 });
  });
  it("leads to the running case", () => {
    const [done, open] = [
      { id: "alt", status: "abgeschlossen" },
      { id: "neu", status: "entwurf" },
    ] as const;
    expect(lead("verfolgt", none, [], [done, open])).toEqual({
      kind: "akte",
      akten: [{ id: "neu", status: "entwurf", name: "neu" }],
    });
    expect(lead("verfolgt", none, [], [done])).toEqual({ kind: "ohne_akte" });
  });
  it("offers to take a rejection back", () => {
    expect(lead("abgelehnt")).toEqual({ kind: "wiederherstellen" });
  });
});

const application = { openPoints: 3, approved: false, submission: null };
const obligation = (id: string, due: string | null, fulfilledAt: number | null = null) => ({
  id,
  title: id,
  due,
  fulfilledAt,
});
const granted = (...obligations: ReturnType<typeof obligation>[]) =>
  ({ obligations }) as unknown as CaseData["granted"];
const expected = (state: string, match: object | null) =>
  ({ state, match }) as unknown as CaseData["expected"][number];
const step = (status: CaseStatus, data: Partial<Parameters<typeof caseStep>[0]> = {}) =>
  caseStep({
    row: { status, external: false, ...known },
    today,
    application: null,
    granted: null,
    expected: [],
    ...data,
  });

describe("caseStep", () => {
  const deadline = { kind: "datum", date: "2027-01-31", days: 30 };
  it("counts what is open in a draft", () => {
    expect(step("entwurf", { application })).toEqual({
      kind: "antrag",
      openPoints: 3,
      deadline,
    });
    expect(step("entwurf", { application: { ...application, openPoints: 0 } })).toEqual({
      kind: "freigeben",
      deadline,
    });
  });
  it("says when it does not know what is open", () => {
    expect(step("entwurf")).toEqual({ kind: "antrag", openPoints: null, deadline });
    expect(step("entwurf", { application: { ...application, openPoints: null } })).toMatchObject({
      openPoints: null,
    });
  });
  it("follows an approved draft until it is sent", () => {
    expect(step("entwurf", { application: { ...application, approved: true } })).toEqual({
      kind: "einreichen",
      deadline,
    });
    for (const submission of ["sending", "uncertain"] as const)
      expect(step("entwurf", { application: { ...application, submission } })).toEqual({
        kind: "versand",
      });
  });
  it("does not offer the application of an external case", () => {
    const row = { status: "entwurf", external: true, ...unknown } as const;
    expect(step("entwurf", { row, application })).toEqual({
      kind: "extern",
      deadline: { kind: "unklar" },
    });
  });
  it("waits for the notice", () => {
    expect(step("eingereicht")).toEqual({ kind: "bescheid" });
  });
  it("goes through the obligations of an approved case", () => {
    const [late, soon, undated] = [
      obligation("spät", "2026-12-01"),
      obligation("bald", "2027-02-01"),
      obligation("offen", null),
    ] as const;
    const open = expected("bestaetigt", null);
    expect(step("bewilligt", { granted: granted() })).toEqual({ kind: "pflichten" });
    expect(step("bewilligt", { granted: granted(undated, soon), expected: [open] })).toEqual({
      kind: "abgleich",
      count: 1,
    });
    expect(step("bewilligt", { granted: granted(soon, late), expected: [open] })).toEqual({
      kind: "pflicht",
      obligation: { id: "spät", title: "spät", due: "2026-12-01" },
      open: 2,
    });
    expect(
      step("bewilligt", {
        granted: granted(undated, soon),
        expected: [expected("bestaetigt", {}), expected("vorschlag", null)],
      }),
    ).toMatchObject({ kind: "pflicht", obligation: { id: "bald" } });
  });
  it("closes only once nothing is open", () => {
    const done = obligation("a", "2026-12-01", 1);
    expect(step("bewilligt", { granted: granted(done) })).toEqual({ kind: "abschliessen" });
  });
  it("keeps naming what is open in a closed case", () => {
    expect(step("abgeschlossen", { granted: granted(obligation("a", null)) })).toEqual({
      kind: "abgeschlossen",
      open: 1,
    });
  });
  it("says what became of the others", () => {
    expect(step("abgelehnt")).toEqual({ kind: "abgelehnt" });
    expect(step("verworfen")).toEqual({ kind: "zurueckholen" });
  });
});
