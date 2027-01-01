import { expect, it } from "vitest";
import type { RecordSummary } from "../funding.ts";
import { byNextDeadline, factLine, shortAmount } from "./labels.ts";

const facts = {
  deadline: null,
  deadlineState: "unklar",
  amountFromCents: null,
  amountToCents: null,
} as const;
const plain = (text: string) => text.replaceAll("\u00a0", " ");

it("names what is unknown in the line of facts", () => {
  expect(factLine(facts, "2027-01-01")).toBe("Frist unklar · Höhe unklar");
  expect(factLine({ ...facts, deadlineState: "laufend" }, "2027-01-01")).toBe(
    "Laufend möglich · Höhe unklar",
  );
});

it("says when a deadline has passed", () => {
  const row = { ...facts, deadlineState: "bekannt", deadline: "2026-12-31" } as const;
  expect(factLine(row, "2027-01-01")).toContain("Frist abgelaufen am 31.12.2026");
  expect(factLine(row, "2026-12-31")).toContain("Frist 31.12.2026");
});

it("shortens whole euros only", () => {
  expect(plain(shortAmount({ amountFromCents: 500_000, amountToCents: 2_000_000 }))).toBe(
    "5.000 € bis 20.000 €",
  );
  expect(plain(shortAmount({ amountFromCents: null, amountToCents: 250_050 }))).toBe(
    "Bis 2.500,50 €",
  );
});

it("puts the next deadline first and past ones behind it", () => {
  const row = (id: string, deadline: string | null) => ({ id, deadline }) as RecordSummary;
  const rows = [
    row("none", null),
    row("past", "2026-12-01"),
    row("far", "9999-12-31"),
    row("later", "2027-03-01"),
    row("next", "2027-01-01"),
  ];
  expect(byNextDeadline(rows, "2027-01-01").map(({ id }) => id)).toEqual([
    "next",
    "later",
    "far",
    "none",
    "past",
  ]);
});
