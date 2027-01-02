import { expect, it } from "vitest";
import { countOpen, partOf, releaseState, shownPart } from "./part-state.ts";

const keys = ["weg", "texte", "freigabe"];

it("knows the part a target is in", () => {
  const parts = {
    "#weg": "weg",
    "#texte": "texte",
    "#text-t1": "texte",
    "#kostenplan": "kosten",
    "#question-q1": "fragen",
    "#anlagen": "anlagen",
    "#zahlen": "zahlen",
    "#erklaerungen": "zahlen",
    "#deviation-position:p1": "zahlen",
    "#vorschau": "freigabe",
  };
  for (const [href, part] of Object.entries(parts)) expect(partOf(href)).toBe(part);
  expect(partOf("#unbekannt")).toBeUndefined();
});

it("counts the open points of a part", () => {
  const hrefs = ["#text-t1", "#texte", "#weg"];
  expect(countOpen("texte", hrefs)).toBe(2);
  expect(countOpen("weg", hrefs)).toBe(1);
  expect(countOpen("fragen", hrefs)).toBe(0);
});

it("shows the part that the address names", () => {
  expect(shownPart(keys, { bereich: "texte" }, { wide: false })).toBe("texte");
  expect(shownPart(keys, { bereich: "texte" }, { wide: true })).toBe("texte");
});

it("shows what is stored without a name, and on phones the overview", () => {
  for (const search of [{}, { bereich: "gibt-es-nicht" }]) {
    expect(shownPart(keys, search, { wide: true })).toBe("freigabe");
    expect(shownPart(keys, search, { wide: false })).toBeUndefined();
  }
});

it("always shows the only part, and keeps it when the others come back", () => {
  expect(shownPart(["freigabe"], { bereich: "texte" }, { wide: false })).toBe("freigabe");
  for (const wide of [true, false])
    expect(shownPart(keys, {}, { wide, kept: "freigabe" })).toBe("freigabe");
  expect(shownPart(keys, { bereich: "weg" }, { wide: true, kept: "freigabe" })).toBe("weg");
});

it("calls nothing ready for approval while points are open", () => {
  expect(releaseState(2, false)).toBe("blocked");
  expect(releaseState(0, false)).toBe("ready");
  expect(releaseState(0, true)).toBe("approved");
});
