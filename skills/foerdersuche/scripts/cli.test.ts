import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { hash } from "./result.ts";
import { makeZip, tempFolder } from "./test-fixtures.ts";

async function cli(args: string[], folder: string, stdin?: string) {
  const child = Bun.spawn([process.execPath, "skills/foerdersuche/scripts/suche.ts", ...args], {
    env: { ZUWENDUNG_SUCHE_DIR: folder },
    stdout: "pipe",
    stdin: stdin === undefined ? "ignore" : new Blob([stdin]),
  });
  const [text, code] = await Promise.all([new Response(child.stdout).text(), child.exited]);
  return { output: JSON.parse(text), code };
}

test("exposes JSON export, acknowledgements and per-page errors through the CLI", async () => {
  const folder = await tempFolder();
  try {
    const file = join(folder, "beispiel.zip");
    const id = "FDB/Content/DE/Foerderprogramm/Bund/Beispiel/kultur";
    await writeFile(file, makeZip([[`BMWI/${id}.xml`, "<document></document>"]]));
    const args = [
      "export",
      "--ebene",
      "bund",
      "--gebiet",
      "Schleswig-Holstein",
      "--berechtigt",
      "verband_vereinigung",
      "--bereich",
      "kultur",
      "--datei",
      file,
    ];
    const exported = await cli(args, folder);
    expect(exported.code).toBe(0);
    expect(exported.output).toMatchObject([{ id, ergebnis: "neu" }]);
    const digest = exported.output[0].hash;
    expect(await cli(["export", "merken", "--id", id, "--hash", digest], folder)).toEqual({
      code: 0,
      output: { gespeichert: id, hash: digest },
    });
    expect(await cli(args, folder)).toEqual({ code: 0, output: [] });
    expect(
      await cli(
        ["seiten"],
        folder,
        JSON.stringify([{ id: "x", url: "http://127.0.0.1:9/", hash: hash("vorher") }]),
      ),
    ).toEqual({
      code: 0,
      output: [expect.objectContaining({ id: "x", ergebnis: "nicht_pruefbar" })],
    });
    expect(await cli(["seiten"], folder, "{}")).toEqual({
      code: 1,
      output: { fehler: expect.stringMatching(/Seiten/) },
    });
    expect(await cli(["export"], folder)).toEqual({
      code: 1,
      output: { fehler: expect.any(String), verwendung: expect.stringMatching(/--datei/) },
    });
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
