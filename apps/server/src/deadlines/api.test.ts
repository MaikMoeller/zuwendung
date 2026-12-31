import { expect, it } from "vitest";
import { png } from "../application/test-fixture.ts";
import { deadlineShift, reminderMail } from "../db/deadline-schema.ts";
import { configured, funding } from "../mcp-test-fixture.ts";

it("keeps all deadline writes away from search tokens and session-only actions away from MCP", async () => {
  const f = await configured();
  const akteId = await f.makeCase();
  const search = await f.issue("suche");
  const write = await f.issue("schreiben");
  const { kind: _kind, ...editable } = task;
  const searchRestricted = [
    ["fristen_lesen", { akteId }],
    ["frist_anlegen", { akteId, ...task }],
    ["frist_aendern", { akteId, entryId: "test", version: 1, ...editable }],
  ] as const;
  const sessionOnly = [
    "frist_erledigen",
    "frist_oeffnen",
    "frist_loeschen",
    "bescheid_aendern",
    "erinnerungen_lesen",
  ];
  for (const [name, args] of searchRestricted) {
    const result = await (await f.call(search.token, name, args)).json();
    expect(Boolean(result.error || result.result?.isError), name).toBe(true);
  }
  for (const name of sessionOnly) {
    const result = await (await f.call(write.token, name, { akteId })).json();
    expect(Boolean(result.error || result.result?.isError), name).toBe(true);
  }
  expect((await check(await f.api(`/akten/${akteId}`))).entries).toEqual([]);
});

const task = { kind: "aufgabe", title: "Testaufgabe", due: null, note: "", assigneeId: null };
const check = async (response: Response, status = 200) => {
  expect(response.status).toBe(status);
  return response.json();
};

it("serves case details and the open list and enforces versions, state and assignment", async () => {
  const f = await configured();
  const id = await f.makeCase();
  const path = `/akten/${id}`;
  const detail = await check(await f.api(path));
  const person = detail.people[0];
  expect(person).toEqual({ id: expect.any(String), name: "Testperson Alpha" });
  expect(detail).toMatchObject({ entries: [], assignee: null, notice: null });
  await check(await f.api(`${path}/zustaendig`, "PUT", { version: 1, assigneeId: person.id }));
  await check(await f.api(`${path}/fristen`, "POST", { ...task, kind: "frist" }), 400);
  await check(
    await f.api(`${path}/fristen`, "POST", { ...task, title: "a\nB", assigneeId: person.id }),
    400,
  );
  const added = await check(
    await f.api(`${path}/fristen`, "POST", { ...task, assigneeId: person.id }),
    201,
  );
  expect(added.entry).toMatchObject({ akteId: id, kind: "aufgabe", assignee: person, version: 1 });
  const entry = `${path}/fristen/${added.entry.id}`;
  const change = {
    version: 1,
    title: task.title,
    due: "2027-01-08",
    note: "",
    assigneeId: person.id,
  };
  expect((await check(await f.api(entry, "PUT", change))).entry).toMatchObject({
    due: change.due,
    version: 2,
  });
  await check(await f.api(entry, "PUT", change), 409);
  expect((await check(await f.api("/fristen"))).rows).toMatchObject([
    { kind: "antragsfrist", title: null, due: funding.deadline, assignee: person },
    { kind: "aufgabe", title: task.title, due: change.due, assignee: person },
  ]);
  const done = await check(await f.api(`${entry}/erledigt`, "POST", { version: 2, done: true }));
  expect(done.entry).toMatchObject({ version: 3, doneAt: f.time.now, doneBy: person.name });
  await check(await f.api(entry, "DELETE", { version: 3 }), 409);
  await check(await f.api(entry, "PUT", { ...change, version: 3 }), 409);
  await check(await f.api(`${entry}/erledigt`, "POST", { version: 3, done: false }));
  await check(
    await f.api(`${path}/status`, "POST", { version: 2, status: "verworfen", reason: "Test" }),
  );
  expect((await check(await f.api("/fristen"))).rows).toEqual([]);
  await check(await f.api(entry, "DELETE", { version: 4 }), 409);
  await check(await f.api(`${path}/zustaendig`, "PUT", { version: 3, assigneeId: null }));
  await check(await f.api(`${path}/status`, "POST", { version: 4, status: "entwurf" }));
  expect((await check(await f.api(entry, "DELETE", { version: 4 }))).ok).toBe(true);
  const finalDetail = await check(await f.api(path));
  expect(finalDetail.entries).toEqual([]);
  expect(finalDetail.history.map(({ action }: { action: string }) => action)).toEqual(
    expect.arrayContaining([
      "akte_assigned",
      "frist_created",
      "frist_updated",
      "frist_done",
      "frist_reopened",
      "frist_removed",
    ]),
  );
});

it("clears assignments when a person is removed and logs the changes in the case", async () => {
  const f = await configured();
  const id = await f.makeCase();
  const path = `/akten/${id}`;
  f.sqlite.run(`INSERT INTO user (id, name, email, email_verified, created_at, updated_at)
    VALUES ('removed', 'Testperson Beta', 'removed@example.invalid', 0, 1, 1)`);
  await check(await f.api(`${path}/zustaendig`, "PUT", { version: 1, assigneeId: "removed" }));
  await check(await f.api(`${path}/fristen`, "POST", { ...task, assigneeId: "removed" }), 201);
  expect((await f.api("/members/removed", "DELETE")).status).toBe(204);
  const updated = await check(await f.api(path));
  expect(updated).toMatchObject({
    row: { version: 3 },
    assignee: null,
    entries: [{ assignee: null, version: 2 }],
  });
  expect(updated.history.slice(0, 2).map(({ action }: { action: string }) => action)).toEqual([
    "frist_updated",
    "akte_assigned",
  ]);
});

it("records full and partial application date changes and MCP entry edits with the access name", async () => {
  const f = await configured();
  const id = await f.makeCase();
  await check(
    await f.api(`/akten/${id}`, "PUT", {
      ...funding,
      version: 1,
      notes: "",
      deadline: "2027-01-04",
    }),
  );
  const { token } = await f.issue("schreiben");
  const patch = await f.tool(token, "akte_angaben_aendern", {
    id,
    version: 2,
    deadlineState: "unklar",
    deadline: null,
    sourceUrl: funding.sourceUrl,
    checkedAt: funding.checkedAt,
  });
  expect(patch.structuredContent.row).toMatchObject({ deadline: null, version: 3 });
  const created = await f.tool(token, "frist_anlegen", { akteId: id, ...task });
  const entryId = created.structuredContent.entry.id;
  const { kind: _kind, ...editable } = task;
  const edited = await f.tool(token, "frist_aendern", {
    ...editable,
    due: "2027-01-07",
    akteId: id,
    entryId,
    version: 1,
  });
  expect(edited.structuredContent.entry).toMatchObject({ version: 2, due: "2027-01-07" });
  const result = await f.tool(token, "fristen_lesen", { akteId: id });
  expect(result.structuredContent.people).toEqual([
    { id: expect.any(String), name: "Testperson Alpha" },
  ]);
  expect(result.structuredContent.entries).toMatchObject([{ id: entryId, version: 2 }]);
  expect(f.db.select().from(deadlineShift).orderBy(deadlineShift.id).all()).toMatchObject([
    { kind: "antragsfrist", oldDue: funding.deadline, newDue: "2027-01-04" },
    { kind: "antragsfrist", oldDue: "2027-01-04", newDue: null },
    { kind: "aufgabe", oldDue: null, newDue: "2027-01-07" },
  ]);
  expect((await check(await f.api(`/akten/${id}`))).history).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        action: "frist_updated",
        details: { title: task.title, accessName: "Testzugang" },
      }),
    ]),
  );
});

it("edits versioned notices only in granted and closed cases and stores the checked file separately", async () => {
  const f = await configured();
  const id = await f.makeCase();
  const base = `/akten/${id}`;
  const path = `${base}/bescheid`;
  const fields = {
    version: 0,
    grantedCents: 10_099,
    date: "2027-01-05",
    reference: "TEST-7",
    periodFrom: "2027-02-01",
    periodTo: "2027-03-01",
  };
  await check(await f.api(path, "PUT", fields), 409);
  f.sqlite.run("UPDATE akte SET status = 'bewilligt' WHERE id = ?", [id]);
  expect((await check(await f.api(base))).notice).toEqual({
    version: 0,
    grantedCents: null,
    date: null,
    reference: null,
    periodFrom: null,
    periodTo: null,
    file: null,
  });
  await check(await f.api(path, "PUT", { ...fields, periodTo: "2027-01-01" }), 400);
  expect((await check(await f.api(path, "PUT", fields))).notice).toEqual({
    ...fields,
    version: 1,
    file: null,
  });
  await check(await f.api(path, "PUT", fields), 409);
  const file = (version: string, name: string) => {
    const form = new FormData();
    form.set("version", version);
    form.set("file", new File([new Uint8Array(png)], name));
    return f.app.request(`/api${path}/datei`, {
      method: "POST",
      headers: { cookie: f.cookie, origin: "http://localhost:8210" },
      body: form,
    });
  };
  await check(await file("1", "Test.pdf"), 400);
  const uploaded = await check(await file("1", "Test.png"), 201);
  expect(uploaded.notice).toMatchObject({
    version: 2,
    file: { name: "Test.png", type: "image/png", size: png.length },
  });
  await check(await file("2", "Ersatz.png"), 201);
  const download = await f.api(`${path}/datei`);
  expect(download.headers.get("content-disposition")).toBe(
    "attachment; filename*=UTF-8''Ersatz.png",
  );
  expect(Buffer.from(await download.arrayBuffer())).toEqual(png);
  expect(f.sqlite.query("SELECT COUNT(*) AS count FROM application_file").get()).toEqual({
    count: 0,
  });
  await check(await f.api(`${path}/datei`, "DELETE", { version: 2 }), 409);
  f.sqlite.run("UPDATE akte SET status = 'abgeschlossen' WHERE id = ?", [id]);
  expect(
    (await check(await f.api(`${path}/datei`, "DELETE", { version: 3 }))).notice,
  ).toMatchObject({ version: 4, file: null });
  await check(await f.api(`${path}/datei`), 404);
  expect((await check(await f.api(base))).history[0]).toMatchObject({ action: "bescheid_updated" });
});

it("exposes and acknowledges only unresolved uncertain mails", async () => {
  const f = await configured();
  const fields = {
    kind: "morgen" as const,
    period: "2027-01-01",
    subject: "Test",
    body: "Testinhalt",
    createdAt: 1,
    retryAt: 1,
  };
  f.db
    .insert(reminderMail)
    .values([
      { ...fields, id: "u", status: "uncertain" },
      { ...fields, id: "f", status: "failed", period: "2026-12-31" },
      { ...fields, id: "s", status: "sent", sentAt: 2 },
    ])
    .run();
  expect((await check(await f.api("/fristen"))).status).toMatchObject({
    lastSentAt: 2,
    mails: [{ id: "u", body: "Testinhalt", status: "uncertain" }],
  });
  await check(await f.api("/erinnerungen/f/bestaetigen", "POST", {}), 409);
  await check(await f.api("/erinnerungen/s/bestaetigen", "POST", {}), 409);
  expect(await check(await f.api("/erinnerungen/u/bestaetigen", "POST", {}))).toEqual({ ok: true });
  expect((await check(await f.api("/fristen"))).status.mails).toEqual([]);
});
