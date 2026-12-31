import { rm } from "node:fs/promises";
import { expect, test } from "vitest";
import { parseRobots } from "./robots.ts";
import { tempFolder } from "./test-fixtures.ts";

/** The app stores these signs encoded, see source-address.test.ts of the server. */
const stored = (typed: string) =>
  typed.replace(
    /['()$]/g,
    (sign) => `%${sign.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}`,
  );

test("a robots rule with brackets also blocks the address the app has stored", () => {
  const typed = "https://foerderer.example.invalid/programm(alt)/seite";
  const robots = parseRobots("User-agent: *\nDisallow: /programm(alt)/");
  expect(robots.allows(new URL(typed))).toBe(false);
  expect(robots.allows(new URL(stored(typed)))).toBe(false);
});

test("one long stored address does not stop the check of all other sources", async () => {
  // 1,000 characters typed, so the app accepts it. Stored it is longer than 4,096.
  const long = `http://127.0.0.1:9/${encodeURI("田").repeat(1000)}`;
  const folder = await tempFolder();
  try {
    const child = Bun.spawn([process.execPath, "skills/foerdersuche/scripts/suche.ts", "seiten"], {
      env: { ZUWENDUNG_SUCHE_DIR: folder },
      stdout: "pipe",
      stdin: new Blob([
        JSON.stringify([
          { id: "lang", url: long, hash: null },
          { id: "kurz", url: "http://127.0.0.1:9/", hash: null },
        ]),
      ]),
    });
    const text = await new Response(child.stdout).text();
    const lines = text
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    expect(lines).toMatchObject([
      { id: "lang", ergebnis: "nicht_pruefbar" },
      { id: "kurz", ergebnis: "nicht_pruefbar" },
    ]);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test("a dollar sign only ends a robots rule in the last place", () => {
  const robots = parseRobots("User-agent: *\nDisallow: /a$b\nDisallow: /ende$\nDisallow: /it's");
  const allows = (path: string) => {
    const typed = `https://foerderer.example.invalid${path}`;
    const both = [typed, stored(typed)].map((url) => robots.allows(new URL(url)));
    expect(both[0]).toBe(both[1]);
    return both[0];
  };
  expect(allows("/a$b/seite")).toBe(false);
  expect(allows("/it's/seite")).toBe(false);
  expect(allows("/ende")).toBe(false);
  expect(allows("/ende$")).toBe(true);
  expect(allows("/ende/seite")).toBe(true);
});

test.each(["(", ")", "[", "]", "{", "}", '"', "'", "`", "$", "<", ">", "|", "^"])(
  "a robots rule with %s blocks the stored address, in the path and in the query",
  (sign) => {
    for (const path of [`/a${sign}b/`, `/a?x=${sign}b`]) {
      const robots = parseRobots(`User-agent: *\nDisallow: ${path}`);
      const { href } = new URL(`https://foerderer.example.invalid${path}`);
      expect(robots.allows(new URL(href)), href).toBe(false);
      expect(robots.allows(new URL(stored(href))), stored(href)).toBe(false);
    }
  },
);

test("a robots rule with a backslash in the query blocks the encoded address", () => {
  const robots = parseRobots("User-agent: *\nDisallow: /a?x=\\b");
  for (const sign of ["\\", "%5C"])
    expect(robots.allows(new URL(`https://foerderer.example.invalid/a?x=${sign}b`))).toBe(false);
});
