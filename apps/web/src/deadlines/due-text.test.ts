import { expect, it } from "vitest";
import { dueText } from "./due-text.ts";
import type { Origin } from "./model.ts";

const text = (due: string | null, origin: Origin = "own") => {
  const { lead, rest } = dueText(due, origin, "2027-01-01");
  return lead + rest;
};

it("says how long something is overdue and whose date it was", () => {
  expect(text("2026-12-29")).toBe("Seit 29.12. überfällig, Eigener Termin");
  expect(dueText("2026-12-31", "own", "2027-01-01").overdue).toBe(true);
  expect(dueText("2027-01-01", "own", "2027-01-01").overdue).toBe(false);
});

it("names the distance of near dates", () => {
  expect(text("2027-01-01")).toBe("Eigener Termin 01.01., heute");
  expect(text("2027-01-02")).toBe("Eigener Termin 02.01., morgen");
  expect(text("2027-01-20", "giver")).toBe("Frist des Fördergebers 20.01., in 19\u00a0Tagen");
});

it("writes the year of far dates", () => {
  expect(text("2027-06-30", "giver")).toBe("Frist des Fördergebers 30.06.2027");
  expect(text("2026-01-05", "unknown")).toBe("Seit 05.01.2026 überfällig, Termin, Herkunft unklar");
});

it("does not invent a date", () => {
  expect(text(null)).toBe("Ohne Datum");
});

it("a missing date is only fine for an own entry, otherwise it is unknown", () => {
  expect(dueText(null, "own", "2027-01-01").lead).toBe("Ohne Datum");
  expect(dueText(null, "giver", "2027-01-01").lead).toBe("Datum unklar");
  expect(dueText(null, "unknown", "2027-01-01").lead).toBe("Datum unklar");
});
