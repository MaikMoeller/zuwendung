import { expect, it } from "vitest";
import { countsText } from "./counts.ts";

const none = { erfuellt: 0, unklar: 0, ausschluss: 0, vorschlaege: 0 };

it("keeps numbers next to their nouns and knows the singular", () => {
  expect(countsText({ ...none, erfuellt: 1, ausschluss: 1 })).toBe(
    "1\u00a0erfüllt, 0\u00a0unklar, 1\u00a0Ausschlussgrund",
  );
  expect(countsText({ ...none, ausschluss: 2 })).toContain("2\u00a0Ausschlussgründe");
});

it("does not show zeros as a result if there are only suggestions", () => {
  expect(countsText({ ...none, vorschlaege: 1 })).toBe("Offene Vorschläge: 1");
  expect(countsText({ ...none, unklar: 1, vorschlaege: 2 })).toMatch(
    /unklar.* Offene Vorschläge: 2$/,
  );
});
