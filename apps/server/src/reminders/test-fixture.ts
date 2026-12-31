import { vi } from "vitest";
import type { Mailer } from "../application/mail.ts";
import { deadlineEntry, reminderMail } from "../db/deadline-schema.ts";
import { openDatabase } from "../db/open.ts";
import { akte } from "../db/schema.ts";
import { reminderQueue } from "./queue.ts";

export const url = "https://verein.example.invalid";
export const from = "postfach@example.invalid";
export const fixture = (deliver: Mailer["deliver"] = async () => "sent") => {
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
