import { expect, it } from "vitest";
import { read } from "../fit/test-fixture.ts";
import { page, searchFixture } from "./test-fixture.ts";

type Row = { id: string; url: string; giverId: string | null; version: number };
const plan = { giverId: null, rhythm: "monatlich", nextCheckOn: null };

it("makes the page of every programme a source of its giver and moves it along", async () => {
  const f = await searchFixture();
  const id = await f.lead();
  await f.lead({ name: "Zweitfonds", sourceUrl: `${page}#zweites` });
  const { sources } = (await f.overview()) as { sources: Row[] };
  expect(sources).toMatchObject([
    { url: page, rhythm: "monatlich", giverName: "Stiftung Testwiese", due: true },
  ]);
  const from = sources[0]?.giverId ?? "";
  expect((await read(f.api(`/foerdergeber/${from}`))).giver.sources).toMatchObject([{ url: page }]);
  const other = await f.lead({
    name: "Drittfonds",
    giver: "Fonds Dünenweg",
    sourceUrl: `${page}3`,
  });
  const { giverId, version } = f.sqlite
    .query(
      "SELECT giver.id AS giverId, giver.version FROM giver JOIN treffer ON giver_id = giver.id WHERE treffer.id = ?",
    )
    .get(other) as { giverId: string; version: number };
  const current = f.sqlite.query("SELECT version FROM giver WHERE id = ?").get(from) as Row;
  const target = { version, sourceId: from, sourceVersion: current.version };
  const merged = await f.api(`/foerdergeber/${giverId}/zusammenfuehren`, "POST", target);
  expect(merged.status, await merged.clone().text()).toBe(200);
  const after = (await read(f.api(`/foerdergeber/${giverId}`))).giver.sources;
  expect(after.map(({ url }: Row) => url)).toEqual([page, `${page}3`]);
  expect((await f.program(id)).row.giverId).toBe(giverId);
});

it("creates, changes and deletes sources with the usual refusals", async () => {
  const f = await searchFixture();
  await f.lead();
  const create = (body: object, status = 201) =>
    read(f.api("/suche/quellen", "POST", { ...plan, ...body }), status);
  const { source } = await create({ url: "https://example.invalid/neu#x" });
  expect(source).toMatchObject({ url: "https://example.invalid/neu", version: 1 });
  expect(await create({ url: page }, 409)).toEqual({ error: "duplicate" });
  expect(await create({ url: "https://a:b@example.invalid" }, 400)).toEqual({
    error: "invalid_input",
  });
  await create({ url: "ftp://example.invalid" }, 400);
  await create({ url: "https://example.invalid/g", giverId: "unknown" }, 404);
  const manual = { url: "https://www.reflecta.org/fonds" };
  expect(await create(manual, 400)).toEqual({ error: "manual_source" });
  await create({ ...manual, rhythm: "aus", nextCheckOn: "2027-01-04" });
  const change = (body: object, status = 200) =>
    read(
      f.api(`/suche/quellen/${source.id}`, "PUT", {
        ...plan,
        url: source.url,
        checkedOn: null,
        version: 1,
        ...body,
      }),
      status,
    );
  await change({ checkedOn: "2027-01-02" }, 400);
  expect((await change({ rhythm: "aus", checkedOn: "2026-12-30" })).source).toMatchObject({
    rhythm: "aus",
    checkedOn: "2026-12-30",
    version: 2,
  });
  await change({}, 409);
  const remove = (id: string, version: number, status = 200) =>
    read(f.api(`/suche/quellen/${id}`, "DELETE", { version }), status);
  await remove(source.id, 1, 409);
  await remove(source.id, 2);
  await remove(source.id, 2, 404);
  const { sources } = (await f.overview()) as { sources: Row[] };
  const used = sources.find(({ url }) => url === page);
  expect(await remove(used?.id ?? "", 1, 409)).toEqual({ error: "source_in_use" });
});

it("keeps every new route behind a session", async () => {
  const f = await searchFixture();
  const routes = [
    ["GET", "/suche"],
    ["PUT", "/suche/pause"],
    ["POST", "/suche/quellen"],
    ["PUT", "/suche/quellen/x"],
    ["DELETE", "/suche/quellen/x"],
    ["POST", "/suche/aenderungen/x/annehmen"],
    ["POST", "/suche/aenderungen/x/verwerfen"],
  ] as const;
  for (const { token } of [f.search, f.write])
    for (const [method, path] of routes) {
      const response = await f.app.request(`/api${path}`, {
        method,
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        ...(method !== "GET" && { body: "{}" }),
      });
      expect(response.status, `${method} ${path}`).toBe(401);
    }
});
