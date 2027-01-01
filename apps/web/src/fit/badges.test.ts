import { expect, it } from "vitest";
import { fitBadges } from "./badges.ts";
import type { Counts, Summary } from "./types.ts";

const counts = (values: Partial<Counts> = {}): Counts => ({
  erfuellt: 0,
  unklar: 0,
  ausschluss: 0,
  vorschlaege: 0,
  ...values,
});
const fit = (values: Partial<Counts>, ideas: Partial<Counts>[] = []): Summary => ({
  priority: null,
  priorityProposal: null,
  counts: counts(values),
  ideas: ideas.map((idea, index) => ({
    id: String(index),
    title: "Idee",
    counts: counts(idea),
  })),
});
const texts = (summary: Summary) => fitBadges(summary).map(({ text }) => text);

it("says that nobody checked a programme without any rating", () => {
  expect(texts(fit({}))).toEqual(["Passung noch nicht geprüft"]);
  expect(texts(fit({ unklar: 2 }))).toEqual(["Passung noch nicht geprüft", "2 Bedingungen unklar"]);
});

it("shows exclusions first and never hides what is unclear", () => {
  expect(texts(fit({ erfuellt: 3, unklar: 1, ausschluss: 1 }))).toEqual([
    "1 Ausschlussgrund",
    "1 Bedingung unklar",
  ]);
});

it("calls all conditions met only if nothing is open", () => {
  expect(texts(fit({ erfuellt: 2 }))).toEqual(["Alle Bedingungen erfüllt"]);
  expect(texts(fit({ erfuellt: 2, vorschlaege: 1 }))).toEqual([
    "Alle Bedingungen erfüllt",
    "1 offener Vorschlag",
  ]);
});

it("counts a rating with an idea as checked", () => {
  expect(texts(fit({ unklar: 2 }, [{ erfuellt: 1, unklar: 1 }]))).toEqual(["2 Bedingungen unklar"]);
});
