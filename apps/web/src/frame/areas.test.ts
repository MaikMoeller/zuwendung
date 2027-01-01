import { expect, it } from "vitest";
import { backOf } from "./areas.ts";

const target = (path: string) => backOf(path)?.to ?? null;

it("leads back from a page to the one above it", () => {
  expect(target("/treffer/neu")).toBe("/treffer");
  expect(target("/akten/a1")).toBe("/akten");
  expect(target("/akten/a1/antrag")).toBe("/akten/a1");
  expect(target("/akten/a1/bericht/p1")).toBe("/akten/a1");
  expect(target("/ideen/i1")).toBe("/ideen");
  expect(target("/foerdergeber/g1")).toBe("/foerdergeber");
});

it("leads back from a part of an application or report to its overview", () => {
  for (const path of ["/akten/a1/antrag", "/akten/a1/bericht/p1"]) {
    expect(backOf(path, { bereich: "texte" })?.to).toBe(path);
    expect(backOf(path, {})?.to).toBe("/akten/a1");
  }
  expect(backOf("/akten/a1", { bereich: "verlauf" })?.to).toBe("/akten");
});

it("leads back to the page with the remaining areas", () => {
  for (const path of ["/suche", "/verein", "/zahlungen/", "/zugaenge", "/rechtliches", "/intern"])
    expect(target(path)).toBe("/mehr");
});

it("has no way back on the pages of the tab bar", () => {
  for (const path of ["/", "/treffer", "/akten/", "/fristen", "/mehr"])
    expect(target(path)).toBeNull();
});
