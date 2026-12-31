import { expect, it } from "vitest";
import { applicationHints, characterCount, costTotals, openPoints } from "./application.ts";

const application = {
  way: null,
  texts: [{ id: "one", heading: "Test", instruction: "", text: "😀\nö", limit: 2 }],
  cost: { waived: false, items: [] },
  questions: [{ id: "q", question: "Test?", status: "offen" as const, answer: "" }],
};

it("counts Unicode code points and each newline once", () => {
  expect(characterCount("😀\r\nö\rö")).toBe(5);
  expect(openPoints(application, { bytes: 15_000_001, unsupported: ["😀"] })).toEqual([
    { code: "way_missing" },
    { code: "text_too_long", id: "one" },
    { code: "question_open", id: "q" },
    { code: "cost_missing" },
    { code: "attachments_too_large" },
    { code: "pdf_unsupported", character: "😀" },
  ]);
});

it("uses integer sums, requires positive funding and keeps expiry advisory", () => {
  const items = [
    { kind: "ausgabe" as const, label: "Test", cents: Number.MAX_SAFE_INTEGER },
    { kind: "foerderung" as const, label: "Test", cents: Number.MAX_SAFE_INTEGER },
    { kind: "eigenmittel" as const, label: "Test", cents: 1 },
  ] as const;
  expect(costTotals([...items])).toEqual({
    expenses: "9007199254740991",
    income: "9007199254740992",
    balanced: false,
  });
  expect(costTotals(items.slice(0, 2)).balanced).toBe(true);
  expect(costTotals([items[0], { ...items[1], kind: "drittmittel" }]).balanced).toBe(false);
  expect(
    applicationHints("2027-01-02", "2027-01-01", [{ id: "x", validUntil: "2027-01-01" }]),
  ).toEqual([{ code: "deadline_expired" }, { code: "document_expired", id: "x" }]);
});
