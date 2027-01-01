import { expect, it } from "vitest";
import type { Delivery } from "../application/mail.ts";
import { deadlineShift, reminderMail, reminderMark } from "../db/deadline-schema.ts";
import { akte, treffer } from "../db/schema.ts";
import { changeDeadline, createDeadline } from "../deadlines/service.ts";
import { fixture, url } from "./test-fixture.ts";

it("consolidates changes, suppresses round trips and starts stages again for a new date", async () => {
  const f = fixture();
  using _sqlite = f.sqlite;
  const tick = f.queue();
  const fields = { title: "Testfrist", note: "", assigneeId: null, due: "2027-01-10" };
  const created = createDeadline(f.db, f.now)("u", "a", { ...fields, kind: "frist" });
  if (!("entry" in created)) throw new Error("Missing entry");
  const id = created.entry.id;
  f.insert("Testaufgabe", "2027-02-03", "aufgabe");
  await tick();
  const change = changeDeadline(f.db, f.now);
  expect(change("u", "a", id, { ...fields, version: 1, due: "2027-01-11" })).toHaveProperty(
    "entry",
  );
  expect(change("u", "a", id, { ...fields, version: 2, due: "2027-01-12" })).toHaveProperty(
    "entry",
  );
  const task = { ...fields, title: "Testaufgabe", due: null };
  expect(change("u", "a", "Testaufgabe", { ...task, version: 1 })).toHaveProperty("entry");
  expect(
    change("u", "a", "Testaufgabe", { ...task, version: 2, due: "2027-02-03" }),
  ).toHaveProperty("entry");
  f.day("2027-01-06");
  await tick();
  expect(f.morning().at(-1)?.body).toContain("Verschoben: 10.01.2027 → 12.01.2027");
  expect(f.morning().at(-1)?.body).not.toContain("Testaufgabe");
  expect(f.db.select().from(reminderMark).all()).toHaveLength(2);
  expect(change("u", "a", id, { ...fields, version: 3, due: "2027-01-13" })).toHaveProperty(
    "entry",
  );
  expect(change("u", "a", id, { ...fields, version: 4, due: "2027-01-12" })).toHaveProperty(
    "entry",
  );
  expect(change("u", "a", "Testaufgabe", { ...task, version: 3 })).toHaveProperty("entry");
  f.day("2027-01-07");
  await tick();
  expect(f.morning().at(-1)?.body).toContain("Verschoben: 03.02.2027 → unklar");
  expect(f.morning().at(-1)?.body).not.toContain("Testfrist");
  expect(f.db.select().from(reminderMark).all()).toHaveLength(2);
});

it("reports shifts only while the entry is open and the application is a draft", async () => {
  const f = fixture();
  using sqlite = f.sqlite;
  const change = changeDeadline(f.db, f.now);
  for (const id of ["Offen", "Erledigt", "Entfernt"]) {
    f.insert(id, "2027-05-01");
    const fields = { version: 1, title: id, note: "", assigneeId: null, due: "2027-05-02" };
    expect(change("u", "a", id, fields)).toHaveProperty("entry");
  }
  sqlite.run("UPDATE deadline_entry SET done_at = 1, done_by = 'Testperson' WHERE id = 'Erledigt'");
  sqlite.run("DELETE FROM deadline_entry WHERE id = 'Entfernt'");
  f.db
    .insert(akte)
    .values([
      { id: "draft", name: "Entwurfsakte" },
      { id: "sent", name: "Eingereichte Akte", status: "eingereicht" },
    ])
    .run();
  f.db
    .insert(deadlineShift)
    .values(
      ["draft", "sent"].map((id) => ({
        key: `application:${id}`,
        akteId: id,
        kind: "antragsfrist" as const,
        oldDue: "2027-05-01",
        newDue: null,
      })),
    )
    .run();
  await f.queue()();
  expect(f.morning()).toHaveLength(1);
  expect(f.morning()[0]?.subject).toBe("Nicht zugeordnet: 2 Fristen");
  expect(f.morning()[0]?.body).toContain("Offen · Testakte · 02.05.2027");
  expect(f.morning()[0]?.body).toContain("Antragsfrist · Entwurfsakte · unklar");
  expect(f.morning()[0]?.body).not.toMatch(/Erledigt|Entfernt|Eingereichte/);
});

it("describes the remaining days in words", async () => {
  const f = fixture();
  using _sqlite = f.sqlite;
  for (const due of ["2027-01-03", "2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07"])
    f.insert(due, due);
  await f.queue()();
  const body = f.morning()[0]?.body.split("\n") ?? [];
  expect(body.map((line) => line.split(" · ")[3])).toEqual([
    "seit 2 Tagen abgelaufen",
    "seit gestern abgelaufen",
    "heute",
    "morgen",
    "noch 2 Tage",
  ]);
});

it("catches up the weekly mail, uses the horizon, and reports each new lead only once", async () => {
  const f = fixture();
  using _sqlite = f.sqlite;
  const tick = f.queue();
  f.day("2027-08-31");
  f.insert("Monatsende", "2027-11-30");
  f.insert("Außerhalb", "2027-12-01");
  f.insert("Nur Aufgabe", "2027-09-01", "aufgabe");
  f.db
    .insert(treffer)
    .values({
      id: "t",
      name: "Neuer Testtreffer",
      giver: "Testgeber",
      kind: "Stiftung",
      sourceUrl: url,
      checkedAt: "2027-08-31",
      rationale: "Test",
      deadlineState: "bekannt",
      deadline: "2028-01-01",
    })
    .run();
  await tick();
  await tick();
  const weekly = () =>
    f.db
      .select()
      .from(reminderMail)
      .all()
      .filter(({ kind }) => kind === "woche");
  expect(weekly()).toHaveLength(1);
  expect(weekly()[0]?.body).toContain("Neuer Testtreffer · Frist: 01.01.2028");
  expect(weekly()[0]?.body).toContain("Monatsende");
  expect(weekly()[0]?.body).not.toMatch(/Außerhalb|Nur Aufgabe/);
  const sent = weekly();
  f.sqlite.run("DELETE FROM deadline_entry");
  f.day("2027-09-07");
  await f.queue()();
  expect(weekly()).toEqual(sent);
});

it("releases a failed weekly lead mark after the week changes", async () => {
  const result = { status: "failed" as Delivery };
  const f = fixture(async () => result.status);
  using _sqlite = f.sqlite;
  f.db
    .insert(treffer)
    .values({
      id: "t",
      name: "Testtreffer",
      giver: "Testgeber",
      kind: "Stiftung",
      sourceUrl: url,
      checkedAt: "2027-01-05",
      rationale: "Test",
    })
    .run();
  await f.queue()();
  result.status = "sent";
  f.day("2027-01-11");
  await f.queue()();
  expect(f.db.select().from(reminderMail).all()).toMatchObject([
    {
      kind: "woche",
      status: "sent",
      period: "2027-01-11",
      body: expect.stringContaining("Testtreffer"),
    },
  ]);
});
