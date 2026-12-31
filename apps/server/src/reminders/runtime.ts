import type { Mailer } from "../application/mail.ts";
import type { CalendarAccess } from "../calendar/caldav.ts";
import { calendarSync } from "../calendar/sync.ts";
import type { Db } from "../db/open.ts";
import { reminderQueue } from "./queue.ts";

export const backgroundTick = (options: {
  db: Db;
  now: () => number;
  url: string;
  secret: string;
  mailer?: Mailer | undefined;
  calendar?: CalendarAccess | undefined;
  uptime?: (() => number) | undefined;
}) => {
  const { db, now, url, secret, mailer, calendar, uptime } = options;
  // let: only a tick that is waiting for its own services may be in flight.
  let current: Promise<void> | undefined;
  const shutdown = new AbortController();
  const runMail = reminderQueue(db, now, url, mailer, uptime);
  const runCalendar = calendarSync(db, now, url, secret, calendar);
  const tick = () => {
    if (shutdown.signal.aborted) return current;
    current ??= Promise.all([
      runMail(shutdown.signal).catch(() => console.error("Reminder tick failed")),
      runCalendar(shutdown.signal).catch(() => console.error("Calendar tick failed")),
    ])
      .then(() => undefined)
      .finally(() => {
        current = undefined;
      });
    return current;
  };
  const stop = async () => {
    shutdown.abort();
    await current;
  };
  return { tick, stop };
};
