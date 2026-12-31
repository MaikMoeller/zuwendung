import { expect, it } from "vitest";
import { read } from "../fit/test-fixture.ts";
import { funding } from "../mcp-test-fixture.ts";
import { page, searchFixture } from "./test-fixture.ts";

it("rejects a lead whose host cannot become a source", async () => {
  const f = await searchFixture();
  const sourceUrl = "https://foerder+verein.example.invalid/programm";
  await f.call("treffer_anlegen", { ...funding, sourceUrl });
  expect(f.sqlite.query("SELECT id FROM treffer").all()).toEqual([]);
});

it("recognizes the order URL of a renamed programme as a duplicate", async () => {
  const f = await searchFixture();
  const id = await f.lead({ sourceUrl: `${page}/(kultur)` });
  const [entry] = (await f.order()).sources;
  expect(entry.programs).toMatchObject([{ id }]);
  const result = await f.call("treffer_anlegen", {
    ...funding,
    name: "Kulturfonds 2027",
    sourceUrl: entry.url,
  });
  expect(result).toMatchObject({ error: "duplicate", matches: [{ id }] });
});

it("keeps the seven-day retry when only the regular rhythm changes", async () => {
  const f = await searchFixture();
  await f.lead();
  const [entry] = (await f.order()).sources;
  expect(
    await f.call("quellen_melden", {
      sources: [{ id: entry.id, result: "nicht_pruefbar", hash: null }],
    }),
  ).toEqual({ saved: 1 });
  const [row] = (await f.overview()).sources;
  expect(row.nextCheckOn).toBe("2027-01-08");
  await read(
    f.api(`/suche/quellen/${row.id}`, "PUT", {
      version: row.version,
      url: row.url,
      giverId: row.giverId,
      checkedOn: row.checkedOn,
      nextCheckOn: row.nextCheckOn,
      rhythm: "vierteljaehrlich",
    }),
  );
  expect((await f.order()).sources).toEqual([]);
  f.day("2027-01-08");
  expect((await f.order()).sources).toMatchObject([{ id: entry.id }]);
});

it("lets a person change the rhythm after percent encoding", async () => {
  const f = await searchFixture();
  const plan = { giverId: null, rhythm: "monatlich", nextCheckOn: null };
  const url = `${page}/${"田".repeat(1900)}`;
  const { source } = await read(f.api("/suche/quellen", "POST", { ...plan, url }), 201);
  const result = await f.api(`/suche/quellen/${source.id}`, "PUT", {
    ...plan,
    checkedOn: null,
    version: source.version,
    url: source.url,
    rhythm: "aus",
  });
  expect(result.status).toBe(200);
});
