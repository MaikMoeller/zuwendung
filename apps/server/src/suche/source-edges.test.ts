import { expect, it } from "vitest";
import { read } from "../fit/test-fixture.ts";
import { hash, page, searchFixture } from "./test-fixture.ts";

const sourcePlan = { giverId: null, rhythm: "monatlich", nextCheckOn: null };

it("a late report for page A cannot mark the replacement B as read", async () => {
  const f = await searchFixture();
  const { source } = await read(f.api("/suche/quellen", "POST", { ...sourcePlan, url: page }), 201);
  const [a] = (await f.order()).sources;
  await read(
    f.api(`/suche/quellen/${source.id}`, "PUT", {
      ...sourcePlan,
      url: `${page}B`,
      checkedOn: null,
      version: source.version,
    }),
  );
  await f.call("quellen_melden", { sources: [{ id: a.id, result: "geaendert", hash }] });
  const [b] = (await f.overview()).sources;
  expect(b).toMatchObject({ url: `${page}B`, checkedOn: null, hash: null, due: true });
});

it("a programme page remains a source before the next restart", async () => {
  const f = await searchFixture();
  await f.lead();
  const [s] = (await f.overview()).sources;
  const reply = await f.api(`/suche/quellen/${s.id}`, "PUT", {
    ...sourcePlan,
    giverId: s.giverId,
    url: `${page}B`,
    checkedOn: null,
    version: s.version,
  });
  expect(await reply.json()).toMatchObject({ error: "source_in_use" });
  expect((await f.order()).sources.map((s: { url: string }) => s.url)).toContain(page);
});

it("the overview has no due sources during a pause", async () => {
  const f = await searchFixture();
  await f.lead();
  await read(f.api("/suche/pause", "PUT", { paused: true, version: 1 }));
  expect((await f.order()).sources).toEqual([]);
  expect((await f.overview()).sources).toMatchObject([{ due: false, manualDue: false }]);
});

it("merging a giver invalidates the previously read source version", async () => {
  const f = await searchFixture();
  await f.lead();
  await f.lead({ name: "Zwei", giver: "Zwei", sourceUrl: `${page}2` });
  const [a, b] = (await f.overview()).sources;
  const version = (id: string) =>
    (f.sqlite.query("SELECT version FROM giver WHERE id=?").get(id) as { version: number }).version;
  await read(
    f.api(`/foerdergeber/${b.giverId}/zusammenfuehren`, "POST", {
      version: version(b.giverId),
      sourceId: a.giverId,
      sourceVersion: version(a.giverId),
    }),
  );
  const reply = await f.api(`/suche/quellen/${a.id}`, "PUT", {
    ...sourcePlan,
    url: a.url,
    checkedOn: null,
    version: a.version,
  });
  expect(await reply.json()).toMatchObject({ error: "stale_version" });
});

it("mixed-case manual domains and subpages stay out of automatic orders", async () => {
  const f = await searchFixture();
  for (const host of [
    "D-S-E-E.DE",
    "deutsche-stiftung-engagement-und-ehrenamt.DE",
    "REFLECTA.network",
    "REFLECTA.org",
  ]) {
    await f.lead({ name: host, sourceUrl: `https://sub.${host}./katalog/programm` });
  }
  expect((await f.order()).sources).toEqual([]);
  expect((await f.overview()).sources.map((s: { rhythm: string }) => s.rhythm)).toEqual(
    Array(4).fill("aus"),
  );
});

it("only takes a hash the script can read back", async () => {
  const f = await searchFixture();
  await f.lead();
  const [due] = (await f.order()).sources;
  const report = (value: string) =>
    f.call("quellen_melden", { sources: [{ id: due.id, result: "geaendert", hash: value }] });
  for (const bad of ["abc12345", hash.toUpperCase().replace(/^./, "A"), `${hash}0`])
    expect(await report(bad)).toBeUndefined();
  expect(await report(hash)).toEqual({ saved: 1 });
});

it("a stored source address can be submitted unchanged on a rhythm update", async () => {
  const f = await searchFixture();
  const url = `${page}/${"ü".repeat(400)}`;
  const { source } = await read(f.api("/suche/quellen", "POST", { ...sourcePlan, url }), 201);
  const reply = await f.api(`/suche/quellen/${source.id}`, "PUT", {
    ...sourcePlan,
    url: source.url,
    checkedOn: null,
    version: source.version,
    rhythm: "aus",
  });
  expect(reply.status).toBe(200);
});
