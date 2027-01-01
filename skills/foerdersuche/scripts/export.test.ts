import { mkdir, rm, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { category, type ExportFilter, listExport } from "./export.ts";
import { hash } from "./result.ts";
import { recordHash, stateDirectory } from "./state.ts";
import { makeZip, tempFolder } from "./test-fixtures.ts";
import { readZip } from "./zip.ts";

let folder: string;
beforeEach(async () => {
  folder = await tempFolder();
});
afterEach(async () => {
  await rm(folder, { recursive: true, force: true });
});

const path = (level: string, name: string) =>
  `BMWI/FDB/Content/DE/Foerderprogramm/${level}/Beispiel/${name}.xml`;
const link = "BMWI/FDB/Content/DE/ExternerLink/B/beispiel.xml";
const categoryLink = (group: string, key: string) =>
  `<link xlink:href="target:/BMWI/SiteGlobals/Categories/FDB/${group}/${key}"/>`;
const filter: ExportFilter = {
  ebene: "bund",
  gebiet: category("Schleswig-Holstein"),
  berechtigt: "verband_vereinigung",
  bereiche: ["kultur"],
  max: 25,
};
const time = Date.parse("2030-01-01");
const program = (
  title: string,
  territory: string,
  options: { eligible?: string; expiration?: string; topic?: string } = {},
) =>
  [
    "<document>",
    '<property name="gsb:title" type="RichText"><text>&lt;![CDATA[&lt;p&gt;' +
      title +
      "&lt;br /&gt;für alle&lt;/p&gt;]]&gt;</text></property>",
    territory && categoryLink("Foerdergebiet", territory),
    options.eligible && categoryLink("Foerderberechtigte", options.eligible),
    options.topic && categoryLink("Foerderbereich", options.topic),
    options.expiration &&
      '<property name="gsb:dateOfExpiration" type="Date"><value>' +
        options.expiration +
        "</value></property>",
    '<property name="gsb:cl2CustServices"><link xlink:href="target:/' +
      link.slice(0, -4) +
      '"/></property>',
    "</document>",
  ].join("");
const external =
  '<property name="gsb:url" type="String"><value>https://foerderer.example/programm?a=1&amp;b=2</value></property>';

test("filters real export shapes while preserving unknowns and source attribution", async () => {
  const result = await listExport(
    makeZip([
      [
        path("Bund", "regional"),
        program("Kultur &amp; Musik", "schlesig_holstein", { topic: "kultur" }),
      ],
      [path("Bund", "bundesweit-alt"), program("Überall", "_bundesweit")],
      [path("Bund", "bundesweit-neu"), program("Überall", "bundesweit")],
      [path("Bund", "offen"), program("Offen", "")],
      [path("Bund", "anderes-land"), program("Woanders", "de_st")],
      [path("Bund", "abgelaufen"), program("Alt", "", { expiration: "2020-12-31T23:59:00Z" })],
      [path("Bund", "andere-berechtigte"), program("Firmen", "", { eligible: "unternehmen" })],
      [path("Bund", "anderes-thema"), program("Anderes", "", { topic: "sport" })],
      [path("Land", "land"), program("Land", "")],
      [link, external],
    ]),
    folder,
    filter,
    time,
  );
  expect(result.value?.map(({ titel }) => titel)).toEqual([
    "Kultur & Musik für alle",
    "Überall für alle",
    "Überall für alle",
    "Offen für alle",
  ]);
  expect(result.value?.[0]).toMatchObject({
    gebiete: ["schleswig_holstein"],
    berechtigte: "unklar",
    bereiche: ["kultur"],
    foerdererLinks: ["https://foerderer.example/programm?a=1&b=2"],
    quelle:
      "Bundesministerium für Wirtschaft und Energie, Förderdatenbank des Bundes, CC BY-ND 4.0",
    lizenzLink: "https://creativecommons.org/licenses/by-nd/4.0/",
    programmLink:
      "https://www.foerderdatenbank.de/FDB/Content/DE/Foerderprogramm/Bund/Beispiel/regional.html",
  });
  expect(result.value?.[3]?.gebiete).toBe("unklar");

  const land = await listExport(
    makeZip([
      [path("Land", "niedersachsen"), program("Niedersachsen", "de_ni")],
      [path("Land", "sachsen-anhalt"), program("Sachsen-Anhalt", "de_st")],
    ]),
    folder,
    { ...filter, ebene: "land", gebiet: category("Sachsen-Anhalt") },
    time,
  );
  expect(land.value?.map(({ gebiete }) => gebiete)).toEqual([["sachsen_anhalt"]]);
});

test("names the topics of the export instead of silently finding nothing", async () => {
  const bytes = makeZip([
    [path("Bund", "kultur"), program("Kultur", "", { topic: "kultur_medien_sport" })],
    [path("Bund", "soziales"), program("Soziales", "", { topic: "gesundheit_soziales" })],
    [path("Bund", "ohne"), program("Ohne Thema", "")],
  ]);
  const wrong = await listExport(
    bytes,
    folder,
    { ...filter, bereiche: ["sport", "gesundheit_soziales"] },
    time,
  );
  expect(wrong.error).toBe(
    "Diese Themen gibt es auf der Ebene bund nicht: sport. Möglich sind: gesundheit_soziales, kultur_medien_sport.",
  );
  const right = await listExport(
    bytes,
    folder,
    { ...filter, bereiche: ["kultur_medien_sport"] },
    time,
  );
  expect(right.value?.map(({ titel }) => titel)).toEqual([
    "Kultur für alle",
    "Ohne Thema für alle",
  ]);
});

test("finds programmes of the EU, which sit directly in their folder", async () => {
  const eu = (name: string) => `BMWI/FDB/Content/DE/Foerderprogramm/EU/${name}.xml`;
  const bytes = makeZip([
    [eu("kultur"), program("Kultur", "_bundesweit", { topic: "kultur" })],
    [eu("anderes-land"), program("Woanders", "nordrhein_westfalen")],
    [path("Bund", "bund"), program("Bund", "")],
    [path("Land", "land"), program("Land", "")],
  ]);
  const found = await listExport(bytes, folder, { ...filter, ebene: "eu" }, time);
  expect(found.value).toMatchObject([
    {
      id: "FDB/Content/DE/Foerderprogramm/EU/kultur",
      gebiete: ["bundesweit"],
      programmLink: "https://www.foerderdatenbank.de/FDB/Content/DE/Foerderprogramm/EU/kultur.html",
    },
  ]);
  const federal = await listExport(bytes, folder, filter, time);
  expect(federal.value?.map(({ titel }) => titel)).toEqual(["Bund für alle"]);
});

test("limits the batch and remembers only explicitly processed content", async () => {
  const options = { ...filter, max: 1 };
  const make = (first: string, source: string) =>
    makeZip([
      [path("Bund", "eins"), program(first, "")],
      [path("Bund", "zwei"), program("Zwei", "")],
      [link, source],
    ]);
  const bytes = make("Eins", external);
  const first = await listExport(bytes, folder, options, time);
  expect(first.value).toMatchObject([{ ergebnis: "neu" }]);
  expect(await listExport(bytes, folder, options, time)).toEqual(first);
  const entry = first.value?.[0];
  if (!entry) throw new Error("Missing test programme");
  expect(await recordHash(folder, entry.id, entry.hash)).toEqual({ value: undefined });
  expect((await listExport(bytes, folder, options, time)).value?.[0]?.titel).toBe("Zwei für alle");
  expect((await listExport(make("Neu", external), folder, options, time)).value?.[0]).toMatchObject(
    {
      id: entry.id,
      ergebnis: "geaendert",
    },
  );
  const changedUrl = make("Eins", external.replace("/programm", "/neu"));
  expect((await listExport(changedUrl, folder, options, time)).value?.[0]?.hash).not.toBe(
    entry.hash,
  );
});

test("rejects malformed, oversized and misleading ZIP entries", () => {
  const bytes = makeZip([["one.xml", "example"]]);
  expect(
    readZip(bytes, () => true)
      .value?.get("one.xml")
      ?.toString(),
  ).toBe("example");
  expect(readZip(bytes.subarray(0, -1), () => true).error).toMatch(/ZIP/);
  const central = bytes.readUInt32LE(bytes.length - 6);
  const forged = Buffer.from(bytes);
  forged.writeUInt32LE(0x10000000, central + 24);
  expect(readZip(forged, () => false).error).toMatch(/Entpackgrenze/);
  const badCrc = Buffer.from(bytes);
  badCrc.writeUInt32LE(0, central + 16);
  expect(readZip(badCrc, () => true).error).toMatch(/Prüfsumme/);
});

test("requires a state folder outside checkouts, including worktrees and links into checkouts", async () => {
  const repo = join(folder, "repo");
  await mkdir(repo);
  await writeFile(join(repo, ".git"), "gitdir: elsewhere\n");
  const linkPath = join(folder, "link");
  await symlink(repo, linkPath, "junction");
  expect((await stateDirectory(undefined)).error).toMatch(/ZUWENDUNG_SUCHE_DIR/);
  expect((await stateDirectory(join(process.cwd(), ".search-state-test"))).error).toMatch(
    /Git-Checkout/,
  );
  expect((await stateDirectory(join(linkPath, "state"))).error).toMatch(/Git-Checkout/);
  expect((await stateDirectory(join(folder, "outside", "state"))).value).toBe(
    join(folder, "outside", "state"),
  );
  expect(await recordHash(folder, "../../outside", hash("test"))).toEqual({ value: undefined });
});

test("shows the application status and falls back to the main text without a summary", async () => {
  const text = (name: string, value: string) =>
    `<property name="gsb:${name}" type="RichText"><text>&lt;![CDATA[&lt;p&gt;${value}&lt;/p&gt;]]&gt;</text></property>`;
  const load = async (extra: string) => {
    const xml = program("Eins", "").replace("</document>", `${extra}</document>`);
    const result = await listExport(makeZip([[path("Bund", "eins"), xml]]), folder, filter, time);
    return result.value?.[0];
  };
  const open = await load(text("bodyText", "Nur im Haupttext"));
  expect(open).toMatchObject({ zusammenfassung: "Nur im Haupttext", antragsstatus: "unklar" });
  const closed = await load(
    text("bodyText", "Nur im Haupttext") + text("header", "Antragstellung nicht mehr möglich"),
  );
  expect(closed?.antragsstatus).toBe("Antragstellung nicht mehr möglich");
  expect(closed?.hash).not.toBe(open?.hash);
  const short = await load(text("bodyText", "Lang") + text("summary", "Kurz"));
  expect(short?.zusammenfassung).toBe("Kurz");
});

test("leaves out empty shells but keeps an entry with only a title or a text", async () => {
  const rich = (name: string, value: string) =>
    `<property name="gsb:${name}" type="RichText"><text>&lt;![CDATA[&lt;div&gt;${value}&lt;/div&gt;]]&gt;</text></property>`;
  const entry = (title: string, text: string) =>
    `<document>${rich("title", title)}${rich("bodyText", text)}</document>`;
  const zip = makeZip([
    [path("Bund", "leer"), entry("", "")],
    [path("Bund", "text"), entry("", "Nur Text")],
    [path("Bund", "titel"), entry("Nur Titel", "")],
  ]);
  const result = await listExport(zip, folder, filter, time);
  expect(result.value?.map(({ titel, zusammenfassung }) => [titel, zusammenfassung])).toEqual([
    ["unklar", "Nur Text"],
    ["Nur Titel", "unklar"],
  ]);
});

test.each([
  ["frist", "procInfluence"],
  ["antragsberechtigung", "regulatoryFWork"],
  ["antragsstatus", "header"],
] as const)("keeps an entry whose only readable field is %s", async (field, name) => {
  const zip = makeZip([
    [
      path("Bund", "einzeln"),
      `<document><property name="gsb:${name}" type="RichText"><text>Nur ein Feld</text></property></document>`,
    ],
  ]);
  const result = await listExport(zip, folder, filter, time);
  expect(result.value?.map((entry) => entry[field])).toEqual(["Nur ein Feld"]);
});
