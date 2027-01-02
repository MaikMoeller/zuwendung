import { expect, it } from "vitest";
import { conditionRank, countsText } from "./counts.ts";
import type { Condition } from "./types.ts";

const none = { erfuellt: 0, unklar: 0, ausschluss: 0, vorschlaege: 0 };

it("keeps numbers next to their nouns and knows the singular", () => {
  expect(countsText({ ...none, erfuellt: 1, ausschluss: 1 })).toBe(
    "1\u00a0erfüllt, 0\u00a0unklar, 1\u00a0Ausschlussgrund",
  );
  expect(countsText({ ...none, ausschluss: 2 })).toContain("2\u00a0Ausschlussgründe");
});

it("does not show zeros as a result", () => {
  expect(countsText(none)).toBe("Passung noch nicht geprüft");
  expect(countsText({ ...none, vorschlaege: 1 })).toBe("Offene Vorschläge: 1");
  expect(countsText({ ...none, unklar: 1, vorschlaege: 2 })).toMatch(
    /unklar.* Offene Vorschläge: 2$/,
  );
});

it("puts exclusions and open conditions before what is met", () => {
  const entry = {
    id: "1",
    version: 1,
    conditionVersion: 1,
    subjectVersion: 1,
    reason: "",
    authorName: "",
    accessName: null,
    assessedAt: 1,
    changedSince: false,
    state: "bestaetigt" as const,
  };
  const condition = (kind: "verein" | "projekt", ...assessments: Condition["assessments"]) => ({
    ...{ id: "a", text: "", source: "", accessName: null, version: 1, contentVersion: 1 },
    ...{ kind, state: "bestaetigt" as const, assessments },
  });
  const met = { ...entry, ideaId: "idee", rating: "erfuellt" as const };
  const unmet = { ...entry, ideaId: null, rating: "nicht_erfuellt" as const };
  expect(conditionRank(condition("verein", unmet), "idee")).toBe(0);
  expect(conditionRank(condition("projekt"), "idee")).toBe(1);
  expect(conditionRank(condition("projekt", met), "idee")).toBe(2);
  // The rating of another idea, or a mere suggestion, does not count.
  expect(conditionRank(condition("projekt", met), "andere")).toBe(1);
  expect(conditionRank(condition("projekt", { ...met, state: "vorschlag" }), "idee")).toBe(1);
  expect(conditionRank({ ...condition("projekt", met), state: "vorschlag" }, "idee")).toBe(1);
});
