import { addDays } from "@zuwendung/foerderung";
import { expect, it, vi } from "vitest";
import { type Delivery, type Mailer, smtpMailer } from "../application/mail.ts";
import { smtpTestServer } from "../application/smtp-test.ts";
import {
  deadlineEntry,
  deadlineShift,
  reminderMail,
  reminderMark,
  reminderRun,
} from "../db/deadline-schema.ts";
import { openDatabase } from "../db/open.ts";
import { akte, treffer } from "../db/schema.ts";
import { changeDeadline, createDeadline } from "../deadlines/service.ts";
import { reminderQueue } from "./queue.ts";
import { backgroundTick } from "./runtime.ts";
import { confirmReminder, reminderStatus } from "./status.ts";

const url = "https://verein.example.invalid";
const from = "postfach@example.invalid";
const fixture = (deliver: Mailer["deliver"] = async () => "sent") => {
  const { db, sqlite } = openDatabase(":memory:");
  const clock = { wall: Date.parse("2027-01-05T07:00:00Z"), uptime: 0 };
  const now = () => clock.wall;
  const mailer = { from, deliver: vi.fn(deliver) };
  db.insert(akte).values({ id: "a", name: "Testakte" }).run();
  sqlite.run(`INSERT INTO user (id, name, email, email_verified, created_at, updated_at)
    VALUES ('u', 'Testperson', 'person@example.invalid', 0, 1, 1)`);
  const queue = () => reminderQueue(db, now, url, mailer, () => clock.uptime);
  const day = (date: string, time = "07:00") => {
    clock.wall = Date.parse(`${date}T${time}:00Z`);
  };
  const insert = (id: string, due: string | null, kind: "frist" | "aufgabe" = "frist") =>
    db.insert(deadlineEntry).values({ id, akteId: "a", kind, title: id, due, note: "" }).run();
  const morning = () =>
    db
      .select()
      .from(reminderMail)
      .all()
      .filter(({ kind }) => kind === "morgen");
  return { db, sqlite, now, clock, mailer, queue, day, insert, morning };
};

it("delivers each stage once, skips missed stages, and picks up entries created after the run", async () => {
  const f = fixture();
  using _sqlite = f.sqlite;
  const tick = f.queue();
  f.insert("Testfrist", "2027-02-04");
  f.insert("Testaufgabe", "2027-02-04", "aufgabe");
  for (const [date, count] of [
    ["2027-01-05", 1],
    ["2027-01-06", 1],
    ["2027-01-21", 2],
    ["2027-01-22", 2],
    ["2027-01-28", 3],
    ["2027-02-03", 4],
    ["2027-02-04", 4],
    ["2027-02-05", 5],
    ["2027-02-07", 5],
  ] as const) {
    f.day(date);
    await tick();
    await tick();
    expect(f.morning(), date).toHaveLength(count);
  }
  expect(f.morning().map(({ subject }) => subject)).toEqual([
    "Nicht zugeordnet: 1 Frist",
    "Nicht zugeordnet: 1 Frist",
    "Nicht zugeordnet: 1 Frist, 1 Aufgabe",
    "Nicht zugeordnet: 1 Frist, 1 Aufgabe",
    "Nicht zugeordnet: 1 Frist, 1 Aufgabe",
  ]);
  f.insert("Verspätet", "2027-02-03");
  await tick();
  expect(f.morning()).toHaveLength(5);
  f.day("2027-02-10");
  await tick();
  expect(f.morning().at(-1)?.body).toContain("Verspätet · Testakte · 03.02.2027 · seit 7 Tagen abgelaufen");
  f.day("2027-02-11");
  await tick();
  expect(f.morning()).toHaveLength(6);
  expect(f.db.select().from(reminderMark).all()).toHaveLength(9);
});

it("uses the current date after an outage and does not reserve anything when SMTP is off", async () => {
  const f = fixture();
  using _sqlite = f.sqlite;
  f.insert("Testfrist", "2027-01-24");
  await reminderQueue(f.db, f.now, url)();
  expect(f.db.select().from(reminderRun).all()).toEqual([]);
  f.day("2027-01-22");
  await f.queue()();
  const keys = f.db
    .select()
    .from(reminderMark)
    .all()
    .map(({ key }) => JSON.parse(key));
  expect(keys).toEqual([["Testfrist", "2027-01-24", 0, 7]]);
});

it("uses 7 AM in Berlin across the clock change, including the same-day catch-up", async () => {
  const f = fixture();
  using _sqlite = f.sqlite;
  f.insert("Testfrist", "2027-03-29");
  const tick = f.queue();
  f.day("2027-03-27", "05:59");
  await tick();
  expect(f.morning()).toHaveLength(0);
  f.day("2027-03-27", "06:00");
  await tick();
  expect(f.morning()).toHaveLength(1);
  f.day("2027-03-28", "04:59");
  await tick();
  expect(f.morning()).toHaveLength(1);
  f.day("2027-03-28", "05:00");
  await tick();
  expect(f.morning()).toHaveLength(2);
  f.day("2027-03-30", "20:00");
  await tick();
  expect(f.morning()).toHaveLength(3);
});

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

it("retries after 15 minutes then releases a failed daily message and its shifts next day", async () => {
  const result = { status: "failed" as Delivery };
  const f = fixture(async () => result.status);
  using _sqlite = f.sqlite;
  f.insert("Testaufgabe", "2027-01-05", "aufgabe");
  expect(
    changeDeadline(f.db, f.now)("u", "a", "Testaufgabe", {
      version: 1,
      title: "Testaufgabe",
      note: "",
      assigneeId: null,
      due: "2027-01-06",
    }),
  ).toHaveProperty("entry");
  const tick = f.queue();
  await tick();
  f.day("2027-01-05", "07:14");
  await tick();
  expect(f.mailer.deliver).toHaveBeenCalledTimes(1);
  f.day("2027-01-05", "07:15");
  await tick();
  expect(f.mailer.deliver).toHaveBeenCalledTimes(2);
  const failed = f.morning()[0];
  expect(failed?.status).toBe("failed");
  expect(failed?.body).toContain("Verschoben: 05.01.2027 → 06.01.2027");
  result.status = "sent";
  f.day("2027-01-06");
  await f.queue()();
  expect(f.morning()).toHaveLength(1);
  expect(f.morning()[0]).toMatchObject({ status: "sent", period: "2027-01-06" });
  expect(f.morning()[0]?.body).toContain("Verschoben: 05.01.2027 → 06.01.2027");
  expect(f.mailer.deliver).toHaveBeenCalledTimes(3);
});

it("claims mail once across simultaneous queues and locks overlapping scheduler ticks", async () => {
  const release = Promise.withResolvers<Delivery>();
  const started = Promise.withResolvers<void>();
  const f = fixture(() => {
    started.resolve();
    return release.promise;
  });
  using _sqlite = f.sqlite;
  f.insert("Testaufgabe", "2027-01-05", "aufgabe");
  const options = { db: f.db, now: f.now, url, secret: "test", mailer: f.mailer };
  const background = backgroundTick(options);
  const first = background.tick();
  expect(background.tick()).toBe(first);
  const concurrent = backgroundTick(options).tick();
  await started.promise;
  release.resolve("sent");
  await Promise.all([first, concurrent]);
  expect(f.mailer.deliver).toHaveBeenCalledTimes(1);
  expect(f.morning()).toHaveLength(1);
  expect(background.tick()).not.toBe(first);
  await background.stop();
});

it("finishes an active delivery on shutdown and leaves reserved mail for restart", async () => {
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<Delivery>();
  const f = fixture(() => {
    started.resolve();
    return release.promise;
  });
  using _sqlite = f.sqlite;
  f.insert("Testaufgabe", "2027-01-05", "aufgabe");
  f.insert("Testfrist", "2027-01-05");
  const background = backgroundTick({
    db: f.db,
    now: f.now,
    url,
    secret: "test",
    mailer: f.mailer,
  });
  void background.tick();
  await started.promise;
  const stopped = background.stop();
  release.resolve("sent");
  await stopped;
  expect(background.tick()).toBeUndefined();
  expect(
    f.db
      .select()
      .from(reminderMail)
      .all()
      .map(({ status }) => status)
      .sort(),
  ).toEqual(["pending", "sent"]);
  await f.queue()();
  expect(f.mailer.deliver).toHaveBeenCalledTimes(2);
  expect(
    f.db
      .select()
      .from(reminderMail)
      .all()
      .every(({ status }) => status === "sent"),
  ).toBe(true);
});

it("uses elapsed runtime for abandoned claims after restart and never repeats uncertain mail", async () => {
  const f = fixture(async () => "uncertain");
  using _sqlite = f.sqlite;
  f.insert("Testaufgabe", "2027-01-05", "aufgabe");
  await f.queue()();
  expect(f.morning()[0]?.status).toBe("uncertain");
  const id = f.morning()[0]?.id ?? "";
  f.sqlite.run("UPDATE reminder_mail SET status = 'sending' WHERE id = ?", [id]);
  const restarted = f.queue();
  await restarted();
  f.day("2027-01-05", "15:00");
  f.clock.uptime = 119_999;
  await restarted();
  expect(f.morning()[0]?.status).toBe("sending");
  f.clock.uptime = 120_000;
  await restarted();
  expect(reminderStatus(f.db, f.now(), true).mails).toMatchObject([
    {
      id,
      status: "uncertain",
      subject: "Nicht zugeordnet: 1 Aufgabe",
      body: expect.stringContaining("Testaufgabe"),
    },
  ]);
  expect(confirmReminder(f.db, id)).toEqual({ ok: true });
  await restarted();
  expect(reminderStatus(f.db, f.now(), true).mails).toEqual([]);
  expect(f.mailer.deliver).toHaveBeenCalledTimes(1);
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
  f.sqlite.run("DELETE FROM deadline_entry");
  f.day("2027-09-07");
  await f.queue()();
  expect(weekly()).toHaveLength(1);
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

it("hands only the club address to SMTP even with attempted header injection in a person name", async () => {
  const f = fixture();
  using sqlite = f.sqlite;
  const smtp = await smtpTestServer();
  try {
    sqlite.run("UPDATE user SET name = ? WHERE id = 'u'", [
      "Testperson\r\nBcc: other@example.invalid",
    ]);
    f.db
      .insert(deadlineEntry)
      .values({
        id: "b",
        akteId: "a",
        kind: "aufgabe",
        title: "Testaufgabe",
        due: addDays("2027-01-05", 1),
        note: "",
        assigneeId: "u",
      })
      .run();
    await reminderQueue(f.db, f.now, url, smtpMailer(smtp.url, from))();
    expect(smtp.recipients).toEqual([from]);
    expect(smtp.received[0]?.raw.toString()).toContain(`From: ${from}`);
    expect(smtp.received[0]?.raw.toString()).not.toMatch(/^Bcc:/im);
  } finally {
    await smtp.close();
  }
});
