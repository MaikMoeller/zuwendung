import { expect, it } from "vitest";
import { berlinDay, dayTimestamp, euroToCents, isDuplicate, source } from "./fields.ts";

it.each([
  ["10.000", 1000000],
  ["1.234,56", 123456],
  [" 0,1 ", 10],
  ["0", 0],
  ["90.071.992.547.409,91", Number.MAX_SAFE_INTEGER],
  ["90.071.992.547.409,92", null],
  ["1.00", null],
  ["1,234", null],
  ["1 234", null],
  ["1,234.56", null],
  ["-1", null],
  ["1e3", null],
  ["", null],
])("parses %s as whole cents", (input, expected) => expect(euroToCents(input)).toBe(expected));

it("matches normalized sources or a shared name and giver, preserving other parameters", () => {
  const first = {
    name: "Wiesenfonds",
    giver: "Stiftung Wiese",
    sourceUrl: "https://EXAMPLE.invalid/fonds/?b=4&a=1&utm_source=test#news",
  };
  const entry = {
    name: "Ein anderer Fonds",
    giver: "Ein anderer Geber",
    sourceUrl: "https://example.invalid/fonds?a=1&b=4",
  };
  expect(isDuplicate(first, entry)).toBe(true);
  expect(isDuplicate(first, { ...entry, sourceUrl: "https://example.invalid/fonds?a=2&b=4" })).toBe(
    false,
  );
  expect(
    isDuplicate(first, { name: " Wiesenfonds  ", giver: "stiftung  WIESE", sourceUrl: null }),
  ).toBe(true);
  expect(isDuplicate(first, { ...first, giver: "Jemand anders", sourceUrl: null })).toBe(false);
  for (const url of [
    "ftp://example.invalid",
    "javascript:void(0)",
    "https://user@example.invalid",
    "/fonds",
  ])
    expect(source(url)).toBeNull();
});

it("uses the Berlin calendar day in summer and winter", () => {
  expect(berlinDay(Date.parse("2027-01-02T22:59:59Z"))).toBe("2027-01-02");
  expect(berlinDay(Date.parse("2027-01-02T23:00:00Z"))).toBe("2027-01-03");
  expect(berlinDay(Date.parse("2027-07-02T22:00:00Z"))).toBe("2027-07-03");
});

it("keeps the chosen day, even in its first minute", () => {
  const midnight = Date.parse("2027-01-02T23:00:00Z");
  const day = (chosen: string, now: number) => {
    const timestamp = dayTimestamp(chosen, now);
    expect(timestamp).toBeLessThanOrEqual(now);
    return berlinDay(timestamp);
  };
  expect(day("2027-01-03", midnight)).toBe("2027-01-03");
  expect(day("2027-01-03", midnight + 15_000)).toBe("2027-01-03");
  expect(day("2027-01-03", midnight + 15 * 3_600_000)).toBe("2027-01-03");
  expect(day("2027-01-02", midnight + 15_000)).toBe("2027-01-02");
});
