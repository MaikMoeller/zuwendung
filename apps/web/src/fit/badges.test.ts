import { expect, it } from "vitest";
import { fitBadges, hasCounts } from "./badges.ts";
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
});

it("does not take suggestions for a check", () => {
  const open = ["Passung noch nicht geprüft", "1 offener Vorschlag"];
  expect(texts(fit({ vorschlaege: 1 }))).toEqual(open);
  expect(texts(fit({}, [{ vorschlaege: 1 }]))).toEqual(open);
});

// The counts do not tell a condition without a rating from one rated as unclear.
it("does not claim that nobody checked if conditions are unclear", () => {
  expect(texts(fit({ unklar: 2 }))).toEqual(["2 Bedingungen unklar"]);
  expect(texts(fit({}, [{ unklar: 1 }]))).toEqual(["1 Bedingung unklar"]);
});

it("leaves out ideas without any number", () => {
  const { ideas } = fit({}, [{}, { unklar: 1 }, { vorschlaege: 1 }]);
  expect(ideas.filter(hasCounts).map(({ id }) => id)).toEqual(["1", "2"]);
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
    "Alle bestätigten Bedingungen erfüllt",
    "1 offener Vorschlag",
  ]);
});

// The numbers of an idea include the conditions of the club. Without an idea, every condition of
// a project is unclear, which would contradict the line of the idea below.
it("takes the numbers of the only idea", () => {
  expect(texts(fit({ unklar: 4 }, [{ erfuellt: 3, unklar: 1 }]))).toEqual(["1 Bedingung unklar"]);
  expect(texts(fit({ unklar: 2 }, [{ erfuellt: 2 }, {}]))).toEqual(["Alle Bedingungen erfüllt"]);
});

it("leaves what is unclear to the lines of several ideas, but not what excludes them all", () => {
  const ideas = [{ erfuellt: 1, unklar: 1 }, { unklar: 2 }];
  expect(texts(fit({ unklar: 2 }, ideas))).toEqual([]);
  expect(texts(fit({ unklar: 2, ausschluss: 1 }, ideas))).toEqual(["1 Ausschlussgrund"]);
});
