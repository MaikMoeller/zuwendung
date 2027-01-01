import { mkdir, rm, utimes, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { type ExportFilter, listExport, loadExport } from "./export.ts";
import { checkPages } from "./pages.ts";
import { recordHash } from "./state.ts";
import { makeZip, tempFolder, titled } from "./test-fixtures.ts";

const download = vi.hoisted(() => vi.fn());
vi.mock("./network.ts", async (importOriginal) => {
  const net = await importOriginal<typeof import("./network.ts")>();
  return {
    ...net,
    fetchPinned: (...args: Parameters<typeof net.fetchPinned>) =>
      args[0].hostname === "start.example" ? net.fetchPinned(...args) : download(...args),
  };
});
let folder: string;
beforeEach(async () => {
  folder = await tempFolder();
});
afterEach(async () => {
  await rm(folder, { recursive: true, force: true });
});

const filter: ExportFilter = {
  ebene: "bund",
  gebiet: "hessen",
  berechtigt: "verband_vereinigung",
  bereiche: ["kultur"],
  max: 1,
};
const entry = (name: string): [string, string] => [
  `BMWI/FDB/Content/DE/Foerderprogramm/Bund/${name}.xml`,
  titled,
];
const cli = async (args: string[], input?: object) => {
  const child = Bun.spawn([process.execPath, "skills/foerdersuche/scripts/suche.ts", ...args], {
    env: { ZUWENDUNG_SUCHE_DIR: folder },
    stdin: input ? new Blob([JSON.stringify(input)]) : "ignore",
    stdout: "pipe",
  });
  const result = await new Response(child.stdout).text();
  return { code: await child.exited, result };
};

it("every listed ID can be acknowledged by export merken", async () => {
  const name = `${"a".repeat(155)}/${"b".repeat(155)}/${"c".repeat(150)}`;
  const item = (await listExport(makeZip([entry(name)]), folder, filter)).value?.[0];
  if (!item) throw new Error("Missing test item");
  const ack = await cli(["export", "merken", "--id", item.id, "--hash", item.hash]);
  expect(ack.code, ack.result).toBe(0);
});

it("--nach works even if the previous page has been acknowledged", async () => {
  const bytes = makeZip([entry("a"), entry("b")]);
  const a = (await listExport(bytes, folder, filter)).value?.[0];
  if (!a) throw new Error("Missing test item");
  expect(await recordHash(folder, a.id, a.hash)).toEqual({ value: undefined });
  const b = (await listExport(bytes, folder, { ...filter, nach: a.id })).value?.[0];
  expect(b?.id).toMatch(/\/b$/);
});

it("CLI emits one result line per page for manual sources", async () => {
  const inputs = ["sub.D-S-E-E.de.", "sub.REFLECTA.network."].map((host, i) => ({
    id: String(i),
    url: `https://${host}/programm`,
    hash: null,
  }));
  const answer = await cli(["seiten"], inputs);
  expect(answer.code).toBe(0);
  expect(
    answer.result
      .trim()
      .split(/\r?\n/)
      .map((line) => JSON.parse(line)),
  ).toMatchObject([
    { id: "0", ergebnis: "nicht_pruefbar", hash: null },
    { id: "1", ergebnis: "nicht_pruefbar", hash: null },
  ]);
});

it("redirects to manual sources stop before a second host is requested", async () => {
  const names: string[] = [];
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(req) {
      const path = new URL(req.url).pathname;
      if (path === "/robots.txt") return new Response("");
      const domain = path === "/one" ? "sub.D-S-E-E.DE." : "sub.REFLECTA.org.";
      return new Response(null, {
        status: 302,
        headers: { location: `http://${domain}/programm` },
      });
    },
  });
  try {
    const input = ["one", "two"].map((id) => ({
      id,
      url: `http://start.example:${server.port}/${id}`,
      hash: null,
    }));
    const results = await checkPages(input, folder, {
      paceMs: 0,
      allowAddress: (ip) => ip === "127.0.0.1",
      resolve: async (host) => {
        names.push(host);
        return host === "start.example" ? [{ address: "127.0.0.1", family: 4 }] : [];
      },
    });
    expect(names).toEqual(["start.example", "start.example", "start.example"]);
    for (const row of results) expect(row.grund).toMatch(/ausgeschlossen/);
  } finally {
    server.stop(true);
  }
});

it("the daily cache expires after 24 hours with download stubbed locally", async () => {
  const cached = makeZip([entry("cached")]);
  const updated = makeZip([entry("updated")]);
  const file = join(folder, "export.zip");
  await writeFile(file, cached);
  const fake = download.mockResolvedValue({
    value: {
      status: 200,
      body: updated,
      contentType: "application/zip",
      botProtection: false,
      location: null,
    },
  });
  try {
    const age = async (hours: number) => {
      const time = new Date(Date.now() - hours * 3600000);
      await utimes(file, time, time);
      return (await loadExport(folder)).value;
    };
    expect(await age(23)).toEqual(cached);
    expect(fake).not.toHaveBeenCalled();
    expect(await age(25)).toEqual(updated);
    expect(await age(0)).toEqual(updated);
    expect(fake).toHaveBeenCalledTimes(1);
  } finally {
    fake.mockReset();
  }
});

it("reuses a fresh download", async () => {
  const zip = makeZip([entry("a")]);
  await writeFile(join(folder, "export.zip"), zip);
  expect((await loadExport(folder)).value?.equals(zip)).toBe(true);
  await mkdir(join(folder, "leer"));
  expect((await loadExport(folder, join(folder, "leer"))).error).toMatch(/Exportdatei/);
});

it("reuses a download from the same millisecond", async () => {
  const zip = makeZip([entry("a")]);
  const file = join(folder, "export.zip");
  await writeFile(file, zip);
  const now = Date.parse("2030-01-01");
  // File times are finer than Date.now(), so the file seems to come from the future.
  await utimes(file, (now + 0.5) / 1000, (now + 0.5) / 1000);
  const clock = vi.spyOn(Date, "now").mockReturnValue(now);
  try {
    expect((await loadExport(folder)).value?.equals(zip)).toBe(true);
    expect(download).not.toHaveBeenCalled();
  } finally {
    clock.mockRestore();
  }
});
