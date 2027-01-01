import { expect, it } from "vitest";
import { read } from "../fit/test-fixture.ts";
import { funding } from "../mcp-test-fixture.ts";
import { deadline, hash, page, searchFixture } from "./test-fixture.ts";

type Fixture = Awaited<ReturnType<typeof searchFixture>>;
const keys = (order: { parts: { key: string }[] }) => order.parts.map(({ key }) => key).sort();
const release = (f: Fixture, id: string, version = 1) =>
  read(f.api(`/ideen/${id}/freigabe`, "PUT", { version, field: "title", released: true }));
const rate = (f: Fixture, trefferId: string, conditionId: string, ideaId: string | null) =>
  f.seen(trefferId, conditionId, ideaId).then((seen) =>
    read(
      f.api(`/treffer/${trefferId}/bedingungen/${conditionId}/bewertung`, "PUT", {
        ...seen,
        version: null,
        ideaId,
        rating: "unklar",
        reason: "Noch offen",
      }),
    ),
  );

it("moves on only the parts a run finished and leaves the rest due", async () => {
  const f = await searchFixture();
  const idea = await f.idea("Sternwarte");
  const hidden = await f.idea("Geheime Werkstatt");
  await release(f, idea.id);
  const all = ["export_bund", "export_eu", "export_land", `idee:${idea.id}`];
  expect(keys(await f.order())).toEqual(all);
  expect(await f.report([`idee:${hidden.id}`])).toEqual(await f.report(["idee:unknown"]));
  expect(await f.report(["export_bund", `idee:${hidden.id}`])).toMatchObject({ error: "not_due" });
  expect(keys(await f.order())).toEqual(all);
  expect(await f.report(["export_bund"], "Abgebrochen")).toMatchObject({ stillDue: { parts: 3 } });
  expect(keys(await f.order())).toEqual(all.slice(1));
  await f.report(all.slice(1));
  expect(keys(await f.order())).toEqual([]);
  f.day("2027-01-07");
  expect(keys(await f.order())).toEqual([]);
  f.day("2027-01-08");
  expect(keys(await f.order())).toEqual(["export_bund"]);
  f.day("2027-02-01");
  expect(keys(await f.order())).toEqual(all);
  const { runs, lastRun, overdue } = await f.overview();
  expect(runs).toHaveLength(2);
  expect(lastRun).toMatchObject({ parts: all.slice(1), accessName: "Testzugang" });
  expect(overdue).toBe(true);
});

it("stops everything while the search is paused", async () => {
  const f = await searchFixture();
  await f.lead();
  const [source] = (await f.order()).sources;
  await f.report([]);
  const { version } = await f.overview();
  await read(f.api("/suche/pause", "PUT", { version, paused: true }));
  await read(f.api("/suche/pause", "PUT", { version, paused: false }), 409);
  f.day("2027-03-01");
  expect(await f.order()).toMatchObject({ paused: true, parts: [], sources: [], ratings: [] });
  const check = { sources: [{ id: source.id, result: "geaendert", hash }] };
  expect(await f.call("quellen_melden", check)).toMatchObject({ error: "search_paused" });
  expect(await f.report(["export_bund"])).toMatchObject({ error: "search_paused" });
  expect(await f.overview()).toMatchObject({ overdue: false, paused: true });
  await read(f.api("/suche/pause", "PUT", { version: version + 1, paused: false }));
  expect(await f.overview()).toMatchObject({ overdue: false, paused: false });
  f.day("2027-03-12");
  expect(await f.overview()).toMatchObject({ overdue: true });
});

it("stores checks of due sources with the day of the server, all or none", async () => {
  const f = await searchFixture();
  await f.lead();
  const other = await f.lead({ name: "Zweitfonds", sourceUrl: "https://example.invalid/zwei" });
  const { sources, sourcesTotal } = await f.order();
  expect(sourcesTotal).toBe(2);
  const [first, second] = sources;
  expect(first).toMatchObject({ url: page, hash: null, programs: [{ name: "Testfonds" }] });
  const send = (...entries: object[]) => f.call("quellen_melden", { sources: entries });
  const good = { id: first.id, result: "geaendert", hash };
  expect(await send(good, { ...good, id: "unknown" })).toMatchObject({ error: "not_due" });
  expect((await f.order()).sourcesTotal).toBe(2);
  const failed = { id: second.id, result: "nicht_pruefbar", hash: null };
  expect(await send(good, failed)).toEqual({ saved: 2 });
  expect(await send(good)).toMatchObject({ error: "not_due" });
  const rows = (await f.overview()).sources;
  expect(rows.find((row: { id: string }) => row.id === first.id)).toMatchObject({
    checkedOn: "2027-01-01",
    nextCheckOn: "2027-02-01",
    hash,
  });
  expect(rows.find((row: { id: string }) => row.id === second.id)).toMatchObject({
    checkedOn: null,
    nextCheckOn: "2027-01-08",
    failures: 1,
  });
  f.day("2027-01-08");
  expect((await f.order()).sources.map(({ id }: { id: string }) => id)).toEqual([second.id]);
  f.turnDown(other);
  expect((await f.order()).sources).toEqual([]);
});

it("asks for a new rating after a visible change and keeps what is unclear unclear", async () => {
  const f = await searchFixture();
  const id = await f.lead();
  const idea = await f.linked(id, "Sternwarte");
  await release(f, idea.id);
  const club = await f.condition(id, "verein", "Gemeinnützig");
  const project = await f.condition(id, "projekt", "Nur Bildung");
  const open = async () =>
    (await f.order()).ratings.map((pair: { conditionId: string }) => pair.conditionId).sort();
  expect(await open()).toEqual([club.id, project.id].sort());
  await rate(f, id, club.id, null);
  const values = {
    trefferId: id,
    conditionId: project.id,
    conditionVersion: 1,
    ideaId: idea.id,
    subjectStamp: await f.stamp(f.search.token, idea.id),
    rating: "unklar",
    reason: "Die Richtlinie sagt dazu nichts",
  };
  expect(await f.call("neubewertung_vorschlagen", values)).toEqual({ saved: 1 });
  expect((await f.passung(id)).conditions).toContainEqual(
    expect.objectContaining({
      id: project.id,
      assessments: [expect.objectContaining({ rating: "unklar", state: "vorschlag" })],
    }),
  );
  expect(await open()).toEqual([]);
  expect(await f.call("neubewertung_vorschlagen", values)).toMatchObject({ error: "not_due" });

  await read(f.api("/profil/felder/rechtsform", "PUT", { version: 1, text: "Verein" }));
  expect(await open()).toEqual([]);
  await read(f.api("/profil/felder/rechtsform/freigabe", "PUT", { version: 2, released: true }));
  expect(await open()).toEqual([club.id]);
  f.sqlite.run("UPDATE idea SET title = 'Große Sternwarte' WHERE id = ?", [idea.id]);
  expect(await open()).toEqual([club.id, project.id].sort());
});

it("tells the search nothing about internal changes, ideas or cases", async () => {
  const f = await searchFixture();
  const id = await f.lead();
  const idea = await f.linked(id, "Sternwarte");
  await release(f, idea.id);
  const hidden = await f.linked(id, "Geheime Werkstatt");
  const project = await f.condition(id, "projekt", "Nur Bildung");
  await rate(f, id, project.id, idea.id);
  await f.pursue(id);
  f.sqlite.run("UPDATE giver SET focus = 'Interne Notiz zum Geber'");
  f.sqlite.run("UPDATE idea SET goal = 'Internes Ziel', content_version = content_version + 1");
  const before = await f.order();
  expect(before.ratings).toEqual([]);
  const writing = await f.call("neubewertungen_lesen", {}, f.write.token);
  expect(writing.total).toBe(2);

  const guess = (ideaId: string) =>
    f.call("neubewertung_vorschlagen", {
      trefferId: id,
      conditionId: project.id,
      conditionVersion: 1,
      ideaId,
      subjectStamp: "0",
      rating: "erfuellt",
      reason: "Geraten",
    });
  expect(await guess(hidden.id)).toEqual(await guess("unknown"));
  const answers = [
    before,
    await guess(hidden.id),
    await f.propose(id, deadline("2027-03-01")),
    await f.propose("unknown", deadline("2027-03-01")),
    await f.report(["export_bund"]),
    await f.call("treffer_lesen"),
  ];
  const text = JSON.stringify(answers);
  const cases = f.sqlite.query("SELECT id FROM akte").values().flat() as string[];
  for (const secret of ["Geheime", hidden.id, "Interne", "Noch offen", "giverId", ...cases])
    expect(text).not.toContain(secret);
});

it("takes a new programme from the search only with a page of the funder read by today", async () => {
  const f = await searchFixture();
  const create = (more: object, token = f.search.token) =>
    f.call("treffer_anlegen", { ...funding, ...more }, token);
  for (const sourceUrl of [
    "https://www.foerderdatenbank.de/x",
    "https://foerderung.d-s-e-e.de./x",
    "https://reflecta.network/x",
  ])
    expect(await create({ sourceUrl })).toMatchObject({ error: "aggregator_source" });
  expect(await create({ checkedAt: "2027-01-02" })).toMatchObject({ error: "future_check" });
  expect(f.sqlite.query("SELECT * FROM treffer").all()).toEqual([]);
  expect(await create({ checkedAt: "2027-01-01" })).toHaveProperty("row");
});
