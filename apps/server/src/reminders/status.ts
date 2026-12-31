import { berlinDay } from "@zuwendung/foerderung";
import { and, desc, eq, max, not, or } from "drizzle-orm";
import { calendarState, reminderMail } from "../db/deadline-schema.ts";
import type { Db } from "../db/open.ts";
import { expired } from "./queue.ts";

export const reminderStatus = (db: Db, now: number, mail: boolean, calendarTarget?: string) => {
  const today = berlinDay(now);
  const mails = db
    .select({
      id: reminderMail.id,
      kind: reminderMail.kind,
      status: reminderMail.status,
      subject: reminderMail.subject,
      body: reminderMail.body,
      createdAt: reminderMail.createdAt,
    })
    .from(reminderMail)
    .where(
      or(
        eq(reminderMail.status, "uncertain"),
        and(eq(reminderMail.status, "failed"), not(expired(today))),
      ),
    )
    .orderBy(desc(reminderMail.createdAt), reminderMail.id)
    .all();
  const last = db
    .select({ time: max(reminderMail.sentAt) })
    .from(reminderMail)
    .get();
  const state = calendarTarget
    ? db
        .select({ failures: calendarState.failures })
        .from(calendarState)
        .where(eq(calendarState.target, calendarTarget))
        .get()
    : undefined;
  return {
    mail: !mail ? "off" : mails.length ? "problem" : "ok",
    lastSentAt: last?.time ?? null,
    calendar: !calendarTarget ? "off" : state?.failures ? "problem" : "ok",
    mails,
  } as const;
};

export const confirmReminder = (db: Db, id: string) =>
  db.transaction(
    (tx) => {
      const result = tx
        .update(reminderMail)
        .set({ status: "confirmed" })
        .where(and(eq(reminderMail.id, id), eq(reminderMail.status, "uncertain")))
        .returning({ id: reminderMail.id })
        .all();
      if (result.length) return { ok: true as const };
      return tx
        .select({ id: reminderMail.id })
        .from(reminderMail)
        .where(eq(reminderMail.id, id))
        .get()
        ? { error: "locked" as const }
        : { error: "not_found" as const };
    },
    { behavior: "immediate" },
  );
