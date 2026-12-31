import { expect, it } from "vitest";
import {
  addDays,
  berlinWeek,
  calendarDays,
  combineShifts,
  plusThreeMonths,
  reminderStage,
} from "./deadlines.ts";
import { berlinDay } from "./fields.ts";

it("uses Berliner calendar dates across the spring and autumn clock changes", () => {
  expect(berlinDay(Date.parse("2027-03-28T22:30:00Z"))).toBe("2027-03-29");
  expect(berlinDay(Date.parse("2027-10-31T22:30:00Z"))).toBe("2027-10-31");
  expect(calendarDays("2027-03-27", "2027-03-29")).toBe(2);
  expect(calendarDays("2027-10-30", "2027-11-01")).toBe(2);
  expect(berlinWeek("2027-01-03")).toBe("2026-12-28");
  expect(addDays("2028-02-29", 1)).toBe("2028-03-01");
});

it("clamps the three month horizon to the last day of the destination month", () => {
  expect(plusThreeMonths("2027-01-31")).toBe("2027-04-30");
  expect(plusThreeMonths("2027-11-30")).toBe("2028-02-29");
  expect(plusThreeMonths("2028-11-30")).toBe("2029-02-28");
});

it("uses the nearest still relevant stage, including today and overdue", () => {
  const today = "2027-03-01";
  const remaining = [31, 30, 15, 14, 8, 7, 2, 1, 0, -1];
  expect(remaining.map((days) => reminderStage(today, addDays(today, days), "frist"))).toEqual([
    null,
    30,
    30,
    14,
    14,
    7,
    7,
    1,
    1,
    "abgelaufen",
  ]);
  expect(remaining.map((days) => reminderStage(today, addDays(today, days), "aufgabe"))).toEqual([
    null,
    null,
    null,
    null,
    null,
    7,
    7,
    1,
    1,
    "abgelaufen",
  ]);
});

it("combines interleaved date changes and suppresses a round trip", () => {
  const changes = [
    { key: "a", oldDue: "2027-03-01", newDue: "2027-03-02" },
    { key: "b", oldDue: null, newDue: "2027-03-03" },
    { key: "a", oldDue: "2027-03-02", newDue: null },
    { key: "b", oldDue: "2027-03-03", newDue: null },
  ];
  expect(combineShifts(changes)).toEqual([
    { ...changes[0], newDue: null, moved: true, changes: [changes[0], changes[2]] },
    { ...changes[1], newDue: null, moved: false, changes: [changes[1], changes[3]] },
  ]);
});
