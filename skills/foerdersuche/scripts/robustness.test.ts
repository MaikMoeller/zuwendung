import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { type ExportFilter, listExport, loadExport } from "./export.ts";
import { fetchPinned } from "./network.ts";
import { checkPages } from "./pages.ts";
import { hash } from "./result.ts";
import { parseRobots } from "./robots.ts";
import { makeZip, tempFolder } from "./test-fixtures.ts";
import { htmlText } from "./text.ts";

let folder: string;
beforeEach(async () => {
  folder = await tempFolder();
});
afterEach(async () => {
  await rm(folder, { recursive: true, force: true });
});

const net = {
  resolve: async () => [{ address: "127.0.0.1", family: 4 }],
  allowAddress: () => true,
  paceMs: 0,
};
const filter: ExportFilter = {
  ebene: "bund",
  gebiet: "hessen",
  berechtigt: "verband_vereinigung",
  bereiche: ["kultur"],
  max: 25,
};
const id = (name: string) => `FDB/Content/DE/Foerderprogramm/Bund/Beispiel/${name}`;
const entry = (name: string): [string, string] => [`BMWI/${id(name)}.xml`, "<document></document>"];
const page = new URL("https://foerderer.example/programm");

function serve(body: () => string) {
  return Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: (request) =>
      new URL(request.url).pathname === "/robots.txt"
        ? new Response("")
        : new Response(body(), { headers: { "content-type": "text/html" } }),
  });
}

test("open entries do not keep the following ones from being listed", async () => {
  const names = Array.from({ length: 26 }, (_, i) => `p${String(i).padStart(2, "0")}`);
  const zip = makeZip(names.map(entry));
  const first = (await listExport(zip, folder, filter)).value ?? [];
  expect(first).toHaveLength(25);
  const nach = first.at(-1)?.id;
  const second = await listExport(zip, folder, { ...filter, nach });
  expect(second.value?.map((item) => item.id)).toEqual([id("p25")]);
  expect((await listExport(zip, folder, { ...filter, nach: id("p25") })).value).toEqual([]);
  expect((await listExport(zip, folder, { ...filter, nach: id("fehlt") })).error).toMatch(/--nach/);
});

test("a damaged state file shows the entry again", async () => {
  await writeFile(join(folder, `export-${hash(id("a"))}.sha256`), "");
  await writeFile(join(folder, `export-${hash(id("b"))}.sha256`), "x".repeat(64));
  const result = await listExport(makeZip([entry("a"), entry("b")]), folder, filter);
  expect(result.value?.map(({ ergebnis }) => ergebnis)).toEqual(["neu", "neu"]);
});

test("reuses a fresh download", async () => {
  const zip = makeZip([entry("a")]);
  await writeFile(join(folder, "export.zip"), zip);
  expect((await loadExport(folder)).value?.equals(zip)).toBe(true);
  await mkdir(join(folder, "leer"));
  expect((await loadExport(folder, join(folder, "leer"))).error).toMatch(/Exportdatei/);
});

test("robots.txt groups accept every agent name", () => {
  const allows = (text: string) => parseRobots(text).allows(page);
  expect(allows("User-agent: *\nDisallow: /admin\n\nUser-agent: 008\nDisallow: /")).toBe(true);
  expect(allows("User-agent: *\nDisallow: /\n\nUser-agent: Bot2\nAllow: /")).toBe(false);
  expect(allows("User-agent: *\nAllow: /\n\nUser-agent: ZuwendungBot/1.0\nDisallow: /")).toBe(
    false,
  );
});

test("robots.txt with long whitespace is parsed quickly", () => {
  const start = performance.now();
  parseRobots(`Disallow: /a${" ".repeat(400_000)}b\n${" ".repeat(100_000)}x`);
  expect(performance.now() - start).toBeLessThan(500);
});

test("omitted end tags do not hide text or changes", async () => {
  expect(htmlText("<html><head><title>T</title><body><p>Frist 1. Mai</p>")).toBe("Frist 1. Mai");
  let date = "1. Mai";
  const server = serve(() => `<ul><li hidden>Intern<li>Frist ${date}</ul>`);
  try {
    const check = async (previous: string | null) =>
      (
        await checkPages(
          [{ id: "a", url: `http://a.example:${server.port}/`, hash: previous }],
          folder,
          net,
        )
      )[0];
    const first = await check(null);
    date = "1. Juni";
    expect((await check(first?.hash ?? null))?.ergebnis).toBe("geaendert");
  } finally {
    server.stop(true);
  }
});

test("tells a protected page from one that only loads the detection script", async () => {
  let script = "a.src='/cdn-cgi/challenge-platform/scripts/jsd/main.js'";
  const server = serve(() => `<p>Frist 1. Mai</p><script>${script}</script>`);
  try {
    const input = [{ id: "a", url: `http://a.example:${server.port}/`, hash: null }];
    const reported: string[] = [];
    const report = ({ ergebnis }: { ergebnis: string }) => reported.push(ergebnis);
    await checkPages(input, folder, { ...net, report });
    script = "window._cf_chl_opt={}";
    await checkPages(input, folder, { ...net, report });
    expect(reported).toEqual(["geaendert", "nicht_pruefbar"]);
  } finally {
    server.stop(true);
  }
});

test("tries the next checked address when a connection fails", async () => {
  const server = serve(() => "ok");
  const addresses = [
    { address: "127.0.0.2", family: 4 },
    { address: "127.0.0.1", family: 4 },
  ];
  try {
    const url = new URL(`http://a.example:${server.port}/`);
    const result = await fetchPinned(url, 1000, { ...net, resolve: async () => addresses });
    expect(result.value?.status).toBe(200);
    const blocked = await fetchPinned(url, 1000, {
      resolve: async () => addresses,
      allowAddress: (ip) => ip === "127.0.0.1",
    });
    expect(blocked.error).toMatch(/nicht öffentlich/);
  } finally {
    server.stop(true);
  }
});
