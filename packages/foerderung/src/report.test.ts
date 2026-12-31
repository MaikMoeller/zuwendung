import { expect, it } from "vitest";
import { deviationsFor, inPeriod, reportFigures } from "./report.ts";

const items = [
  { id: "a", label: "Material", plannedCents: 100_000 },
  { id: "b", label: "Honorare", plannedCents: 50_000 },
];
const allocations = [
  { paymentId: "p1", itemId: "a", projectCents: 100_000, fundedCents: 70_000 },
  { paymentId: "p2", itemId: "a", projectCents: 1, fundedCents: 0 },
];

it("splits the actual amount of every position into grant and other money", () => {
  const figures = reportFigures(items, allocations, {
    grantedCents: 70_000,
    receivedCents: 80_000,
  });
  expect(figures.positions).toEqual([
    { ...items[0], actualCents: 100_001, fundedCents: 70_000, otherCents: 30_001 },
    { ...items[1], actualCents: 0, fundedCents: 0, otherCents: 0 },
  ]);
  expect(figures).toMatchObject({
    plannedCents: 150_000,
    actualCents: 100_001,
    fundedCents: 70_000,
    otherCents: 30_001,
    restCents: 10_000,
  });
});

it("names a position one cent over plan, a payment one day late and a grant one cent over", () => {
  const figures = reportFigures(items, allocations, { grantedCents: 69_999, receivedCents: 0 });
  const payments = [
    { id: "p1", date: "2026-12-31" },
    { id: "p2", date: "2027-01-01" },
  ];
  expect(deviationsFor(figures, payments, { from: "2026-12-31", to: "2026-12-31" })).toEqual([
    { key: "position:a", code: "position_overspent", id: "a" },
    { key: "payment:p2", code: "outside_period", id: "p2" },
    { key: "grant", code: "grant_exceeded", id: null },
  ]);
});

it("does not guess when the period or the grant is unknown", () => {
  const figures = reportFigures(items, allocations.slice(0, 1), {
    grantedCents: null,
    receivedCents: 0,
  });
  expect(
    deviationsFor(figures, [{ id: "p1", date: "1999-01-01" }], { from: null, to: null }),
  ).toEqual([]);
  expect(inPeriod("2026-01-01", { from: null, to: "2026-01-01" })).toBe(true);
});
