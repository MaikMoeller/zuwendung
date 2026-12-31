import { expect, it } from "vitest";
import { match, portal, timestamp } from "../application/test-fixture.ts";
import { configured } from "../mcp-test-fixture.ts";
import { duty, reportFixture } from "./test-fixture.ts";

type Fixture = Awaited<ReturnType<typeof reportFixture>>;
const entries = async (f: Fixture, id = "a") => (await match(await f.api(`/akten/${id}`))).entries;

it("keeps the deadline of an obligation in step with it", async () => {
  const f = await reportFixture();
  const person = (await match(await f.api("/fristen"))).people[0];
  await match(await f.api("/akten/a/zustaendig", "PUT", { version: 1, assigneeId: person.id }));
  const row = await f.addDuty();
  expect(await entries(f)).toMatchObject([
    { title: duty.title, due: duty.due, obligationId: row.id, assignee: person, doneAt: null },
  ]);
  const change = (version: number, fields: object) =>
    f.api(row.path, "PUT", { ...duty, version, ...fields });
  await match(await change(1, { title: "Nachweis Wiese", due: "2027-04-30" }));
  expect(await entries(f)).toMatchObject([
    { id: row.entryId, title: "Nachweis Wiese", due: "2027-04-30", assignee: person },
  ]);
  expect(await match(await change(1, {}), 409)).toEqual({ error: "stale_version" });

  const { obligation } = await match(await change(2, { due: null }));
  expect(obligation).toMatchObject({ entryId: null, due: null, version: 3 });
  expect(await entries(f)).toEqual([]);
  await match(await change(3, {}));
  expect(await entries(f)).toMatchObject([{ title: duty.title, due: duty.due }]);

  await match(await f.api(row.path, "DELETE", { version: 4 }));
  expect(await entries(f)).toEqual([]);
  expect((await match(await f.api("/akten/a/pflichten"))).obligations).toEqual([]);
});

it("fulfils an obligation with a reason, reopens it and locks it in between", async () => {
  const f = await reportFixture();
  const row = await f.addDuty();
  const post = (suffix: string, data: object) => f.api(`${row.path}${suffix}`, "POST", data);
  await match(await post("/erfuellt", { version: 1, note: "" }), 400);
  const { obligation } = await match(
    await post("/erfuellt", { version: 1, note: "Telefonisch geklärt" }),
  );
  expect(obligation).toMatchObject({
    fulfilledAt: timestamp,
    fulfilledBy: f.setup.name,
    fulfilledNote: "Telefonisch geklärt",
  });
  expect(await entries(f)).toMatchObject([{ doneAt: timestamp, doneBy: f.setup.name }]);
  await match(await f.api(row.path, "PUT", { ...duty, version: 2, title: "Anders" }), 409);
  const report = f.report(row.path);
  await match(await report.request("/weg", "PUT", { version: 1, way: portal }), 409);
  await match(await post("/oeffnen", { version: 2 }));
  expect(await entries(f)).toMatchObject([{ doneAt: null, doneBy: null }]);
  await match(await post("/oeffnen", { version: 3 }), 409);
  await match(await report.request("/weg", "PUT", { version: 1, way: portal }));
});

it("leaves only assignee and note of a linked deadline editable, also for assistants", async () => {
  const f = await configured();
  const akteId = await f.makeCase();
  f.sqlite.run("UPDATE akte SET status = 'bewilligt'");
  const { obligation } = await match(await f.api(`/akten/${akteId}/pflichten`, "POST", duty), 201);
  const path = `/akten/${akteId}/fristen/${obligation.entryId}`;
  const fields = { title: duty.title, due: duty.due, note: "Unterlagen", assigneeId: null };
  await match(await f.api(path, "PUT", { version: 1, ...fields }));
  const forbidden = [
    { ...fields, title: "Anderer Titel" },
    { ...fields, due: "2027-05-01" },
  ];
  const { token } = await f.issue("schreiben");
  const args = { akteId, entryId: obligation.entryId, version: 2 };
  for (const change of forbidden) {
    expect(await match(await f.api(path, "PUT", { version: 2, ...change }), 409)).toEqual({
      error: "locked",
    });
    const result = await f.tool(token, "frist_aendern", { ...args, ...change });
    expect(result).toMatchObject({ isError: true, structuredContent: { error: "locked" } });
  }
  await match(await f.api(`${path}/erledigt`, "POST", { version: 2, done: true }), 409);
  await match(await f.api(path, "DELETE", { version: 2 }), 409);
  const noted = await f.tool(token, "frist_aendern", { ...args, ...fields, note: "Neu" });
  expect(noted.structuredContent.entry).toMatchObject({ note: "Neu", obligationId: obligation.id });
});

it("allows obligations only once a grant exists and names open ones when a case is closed", async () => {
  const f = await reportFixture();
  const { id } = await f.makeCase();
  await match(await f.api(`/akten/${id}/pflichten`, "POST", duty), 409);
  await match(await f.api("/akten/fehlt/pflichten", "POST", duty), 404);
  const open = await f.addDuty({ due: null });
  const done = await f.addDuty({ title: "Zwischenstand", kind: "zwischenbericht" });
  await match(await f.api(`${done.path}/erfuellt`, "POST", { version: 1, note: "Entfällt" }));
  await match(await f.api(open.path.replace("/a/", "/b/"), "PUT", { ...duty, version: 1 }), 404);
  await match(await f.api(`${open.path.replace("/a/", "/b/")}/bericht`), 404);
  const { row } = await match(await f.api("/akten/a"));
  const closed = await match(
    await f.api("/akten/a/status", "POST", { version: row.version, status: "abgeschlossen" }),
  );
  expect(closed.row.status).toBe("abgeschlossen");
  expect(closed.openObligations).toEqual([{ id: open.id, title: duty.title, due: null }]);
});
