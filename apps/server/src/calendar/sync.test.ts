import { expect, it } from "vitest";
import { calendarEvent, deadlineEntry } from "../db/deadline-schema.ts";
import { openDatabase } from "../db/open.ts";
import { akte } from "../db/schema.ts";
import { reminderStatus } from "../reminders/status.ts";
import { calendarAccess } from "./caldav.ts";
import { calendarSync } from "./sync.ts";

const serverWithCalendar = () => {
  const calls: { method: string; path: string; auth: string | null; body: string }[] = [];
  const mode = { response: 201, destination: "" };
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: async (req) => {
      calls.push({
        method: req.method,
        path: new URL(req.url).pathname,
        auth: req.headers.get("authorization"),
        body: await req.text(),
      });
      return new Response(null, {
        status: mode.response,
        headers: mode.destination ? { Location: mode.destination } : {},
      });
    },
  });
  const access = (path = "calendar") =>
    calendarAccess(`http://test:p%40ss@127.0.0.1:${server.port}/${path}`, "fixture");
  return { server, calls, mode, access };
};

it("puts and updates its all-day events, folds UTF-8 lines and deletes closed events only", async () => {
  const remote = serverWithCalendar();
  const { db, sqlite } = openDatabase(":memory:");
  using _database = sqlite;
  try {
    db.insert(akte)
      .values({
        id: "a",
        name: "Testakte, Nord\nProbe",
        deadlineState: "bekannt",
        deadline: "2027-03-28",
      })
      .run();
    const title = `Überprüfung, Abschnitt; Pfad\\ ${"ü🎉".repeat(26)}`;
    db.insert(deadlineEntry)
      .values([
        { id: "b", akteId: "a", kind: "frist", title, due: "2027-03-29", note: "" },
        {
          id: "c",
          akteId: "a",
          kind: "aufgabe",
          title: "Testaufgabe",
          due: "2027-03-29",
          note: "",
        },
      ])
      .run();
    const now = () => Date.UTC(2027, 2, 28);
    const sync = calendarSync(
      db,
      now,
      "https://verein.example.invalid",
      "fixture",
      remote.access(),
    );
    await sync();
    const [application, added] = remote.calls;
    expect(remote.calls).toHaveLength(2);
    expect(application?.body).toContain("DTSTART;VALUE=DATE:20270328\r\nDTEND;VALUE=DATE:20270329");
    expect(added?.path).toMatch(/^\/calendar\/zuwendung-[a-f0-9]{64}\.ics$/);
    expect(added?.auth).toBe(`Basic ${Buffer.from("test:p@ss").toString("base64")}`);
    const lines = added?.body.split("\r\n") ?? [];
    expect(lines.every((line) => Buffer.byteLength(line) <= 75)).toBe(true);
    expect(lines.some((line) => line.startsWith(" "))).toBe(true);
    expect(added?.body.replaceAll("\r\n ", "")).toContain(
      `SUMMARY:Überprüfung\\, Abschnitt\\; Pfad\\\\ ${"ü🎉".repeat(26)}`,
    );
    expect(added?.body.replaceAll("\r\n ", "")).toContain(
      "DESCRIPTION:Testakte\\, Nord\\nProbe\\nNicht zugeordnet\\nhttps://verein.example.invalid/akten/a",
    );
    await sync();
    expect(remote.calls).toHaveLength(2);
    sqlite.run("UPDATE deadline_entry SET due = '2027-03-30' WHERE id = 'b'");
    await sync();
    expect(remote.calls.at(-1)).toMatchObject({
      path: added?.path,
      method: "PUT",
      body: expect.stringContaining("DTSTART;VALUE=DATE:20270330"),
    });
    sqlite.run("UPDATE deadline_entry SET done_at = 1, done_by = 'Testperson' WHERE id = 'b'");
    await sync();
    expect(remote.calls.at(-1)).toMatchObject({ path: added?.path, method: "DELETE", body: "" });
    sqlite.run("UPDATE akte SET status = 'verworfen', discard_reason = 'Test' WHERE id = 'a'");
    await sync();
    expect(remote.calls.at(-1)).toMatchObject({ path: application?.path, method: "DELETE" });
    sqlite.run("UPDATE akte SET status = 'entwurf', discard_reason = NULL WHERE id = 'a'");
    await sync();
    expect(remote.calls.at(-1)).toMatchObject({ path: application?.path, method: "PUT" });
    const newSync = calendarSync(
      db,
      now,
      "https://verein.example.invalid",
      "fixture",
      remote.access("other"),
    );
    await newSync();
    expect(remote.calls.at(-1)?.path).toBe(application?.path.replace("/calendar/", "/other/"));
  } finally {
    await remote.server.stop(true);
  }
});

it("backs off after outage or redirect, never follows the redirect and recovers", async () => {
  const remote = serverWithCalendar();
  const destination = serverWithCalendar();
  const { db, sqlite } = openDatabase(":memory:");
  using _database = sqlite;
  try {
    db.insert(akte)
      .values({ id: "a", name: "Testakte", deadlineState: "bekannt", deadline: "2027-03-28" })
      .run();
    const time = { now: Date.UTC(2027, 2, 28) };
    const access = remote.access();
    const sync = calendarSync(
      db,
      () => time.now,
      "https://verein.example.invalid",
      "fixture",
      access,
    );
    remote.mode.response = 503;
    await sync();
    expect(reminderStatus(db, time.now, false, access.target).calendar).toBe("problem");
    expect(db.select().from(calendarEvent).all()).toMatchObject([{ fingerprint: null }]);
    await sync();
    expect(remote.calls).toHaveLength(1);
    time.now += 60_000;
    remote.mode.response = 307;
    remote.mode.destination = `${destination.server.url}capture`;
    await sync();
    expect(remote.calls).toHaveLength(2);
    expect(destination.calls).toEqual([]);
    time.now += 60_000;
    await sync();
    expect(remote.calls).toHaveLength(2);
    time.now += 60_000;
    remote.mode.response = 201;
    remote.mode.destination = "";
    await sync();
    expect(remote.calls).toHaveLength(3);
    expect(reminderStatus(db, time.now, false, access.target).calendar).toBe("ok");
    remote.mode.response = 404;
    sqlite.run("UPDATE akte SET deadline = NULL, deadline_state = 'unklar' WHERE id = 'a'");
    await sync();
    expect(remote.calls.at(-1)?.method).toBe("DELETE");
    expect(db.select().from(calendarEvent).all()).toEqual([]);
  } finally {
    await Promise.all([remote.server.stop(true), destination.server.stop(true)]);
  }
});

it("reports malformed or insecure settings without revealing the address", () => {
  for (const value of [
    "http://test:secret@remote.example.invalid/calendar",
    "https://test:secret@calendar.example.invalid/?secret",
  ]) {
    expect(() => calendarAccess(value, "fixture")).toThrow(/^Invalid ZUWENDUNG_CALDAV_URL$/);
  }
});
