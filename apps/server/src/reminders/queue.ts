import { randomUUID } from "node:crypto";
import { berlinDay, berlinWeek } from "@zuwendung/foerderung";
import { and, asc, eq, inArray, lte, sql } from "drizzle-orm";
import { composeMail, type Delivery, type Mailer } from "../application/mail.ts";
import { deadlineShift, reminderMail, reminderMark, reminderRun } from "../db/deadline-schema.ts";
import type { Db } from "../db/open.ts";
import { morningMessages, searchMessage, weeklyMessage } from "./messages.ts";
import { searchMark } from "./search.ts";
import type { Message } from "./text.ts";

const berlinHour = new Intl.DateTimeFormat("en", {
  timeZone: "Europe/Berlin",
  hour: "2-digit",
  hourCycle: "h23",
});
type Mail = typeof reminderMail.$inferSelect;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
const retryMs = 15 * 60_000;
const uncertaintyMs = 120_000;
const running = new Set<string>();

export const periodFor = (kind: Mail["kind"], today: string) =>
  kind === "morgen" ? today : berlinWeek(today);
export const expired = (today: string) =>
  // and() and not() add no parentheses of their own around raw SQL.
  sql`((${reminderMail.kind} = 'morgen' AND ${reminderMail.period} < ${today})
    OR (${reminderMail.kind} = 'woche' AND ${reminderMail.period} < ${berlinWeek(today)}))`;

const enqueue = (
  tx: Tx,
  kind: Mail["kind"],
  period: string,
  timestamp: number,
  message: Message,
) => {
  const id = randomUUID();
  tx.insert(reminderMail)
    .values({
      id,
      kind,
      period,
      status: "pending",
      createdAt: timestamp,
      retryAt: timestamp,
      subject: message.subject,
      body: message.body,
    })
    .run();
  for (const key of message.marks) tx.insert(reminderMark).values({ key, mailId: id }).run();
  for (const shift of message.shifts)
    tx.update(deadlineShift).set({ mailId: id }).where(eq(deadlineShift.id, shift)).run();
};

const startRun = (tx: Tx, kind: Mail["kind"], period: string) =>
  Boolean(
    tx
      .insert(reminderRun)
      .values({ kind, period })
      .onConflictDoNothing()
      .returning({ period: reminderRun.period })
      .get(),
  );

/**
 * A mail about the search is written anew right before it goes out: a pause, a run or a decision
 * can make it wrong while it waits. Null when nothing is left to tell.
 */
const refresh = (db: Db, mail: Mail, today: string, url: string) =>
  db.transaction(
    (tx) => {
      const marked = eq(reminderMark.mailId, mail.id);
      const marks = tx.select({ key: reminderMark.key }).from(reminderMark).where(marked).all();
      if (mail.kind === "morgen" && !marks.some(({ key }) => searchMark(key))) return mail;
      const row = and(eq(reminderMail.id, mail.id), eq(reminderMail.status, mail.status));
      if (!tx.select({ id: reminderMail.id }).from(reminderMail).where(row).get()) return null;
      tx.delete(reminderMark).where(marked).run();
      const message =
        mail.kind === "morgen" ? searchMessage(tx, today, url) : weeklyMessage(tx, today, url);
      if (!message) {
        tx.delete(reminderMail).where(row).run();
        return null;
      }
      const { subject, body } = message;
      tx.update(reminderMail).set({ subject, body }).where(row).run();
      for (const key of message.marks)
        tx.insert(reminderMark).values({ key, mailId: mail.id }).run();
      return { ...mail, subject, body };
    },
    { behavior: "immediate" },
  );

const schedule = (db: Db, timestamp: number, url: string) => {
  const today = berlinDay(timestamp);
  if (Number(berlinHour.format(timestamp)) < 7) return [];
  return db.transaction(
    (tx) => {
      tx.delete(reminderMail)
        .where(and(inArray(reminderMail.status, ["failed", "pending"]), expired(today)))
        .run();
      if (startRun(tx, "morgen", today)) {
        const { messages, suppressed } = morningMessages(tx, today, url);
        for (const shift of suppressed)
          tx.update(deadlineShift)
            .set({ suppressed: true })
            .where(eq(deadlineShift.id, shift))
            .run();
        for (const message of messages) enqueue(tx, "morgen", today, timestamp, message);
      }
      const week = berlinWeek(today);
      if (startRun(tx, "woche", week)) {
        const message = weeklyMessage(tx, today, url);
        if (message) enqueue(tx, "woche", week, timestamp, message);
      }
      return tx
        .select({ id: reminderMail.id })
        .from(reminderMail)
        .where(
          and(
            inArray(reminderMail.status, ["pending", "failed"]),
            lte(reminderMail.retryAt, timestamp),
          ),
        )
        .orderBy(asc(reminderMail.createdAt), asc(reminderMail.id))
        .all();
    },
    { behavior: "immediate" },
  );
};

const send = async (
  db: Db,
  mailer: Mailer,
  now: () => number,
  id: string,
  url: string,
  signal?: AbortSignal,
) => {
  const timestamp = now();
  const today = berlinDay(timestamp);
  const waiting = db.select().from(reminderMail).where(eq(reminderMail.id, id)).get();
  if (!waiting || waiting.period !== periodFor(waiting.kind, today)) return;
  if (waiting.status !== "pending" && waiting.status !== "failed") return;
  const mail = refresh(db, waiting, today, url);
  if (!mail) return;
  const envelope = { from: mailer.from, to: mailer.from };
  // Composition can fail before the envelope reaches the transport.
  const mime = await composeMail(
    { recipient: envelope.to, subject: mail.subject, body: mail.body },
    envelope.from,
    mail.createdAt,
    [],
  ).then(
    (result) => result.mime,
    () => null,
  );
  if (signal?.aborted || !awaitingClaim(db, mail, timestamp)) return;
  running.add(id);
  try {
    const status: Delivery = mime
      ? await Promise.resolve()
          .then(() => mailer.deliver(envelope, mime))
          .catch(() => "uncertain" as const)
      : "failed";
    const finishedAt = now();
    db.update(reminderMail)
      .set({
        status,
        sentAt: status === "sent" ? finishedAt : null,
        retryAt: finishedAt + retryMs,
      })
      .where(and(eq(reminderMail.id, id), eq(reminderMail.status, "sending")))
      .run();
  } finally {
    running.delete(id);
  }
};

const awaitingClaim = (db: Db, mail: Mail, timestamp: number) =>
  db
    .update(reminderMail)
    .set({ status: "sending" })
    .where(
      and(
        eq(reminderMail.id, mail.id),
        eq(reminderMail.status, mail.status),
        lte(reminderMail.retryAt, timestamp),
      ),
    )
    .returning({ id: reminderMail.id })
    .all().length > 0;

// The mail transport has a 40 second limit. Use elapsed process time for claims left by crashes.
export const reminderQueue = (
  db: Db,
  now: () => number,
  url: string,
  mailer?: Mailer,
  uptime = () => performance.now(),
) => {
  const firstSeen = new Map<string, number>();
  const watch = () => {
    const timestamp = uptime();
    const rows = db
      .select({ id: reminderMail.id })
      .from(reminderMail)
      .where(eq(reminderMail.status, "sending"))
      .all();
    const observed = new Set(rows.map(({ id }) => id));
    for (const id of firstSeen.keys()) if (!observed.has(id)) firstSeen.delete(id);
    for (const { id } of rows) {
      if (running.has(id)) continue;
      const since = firstSeen.get(id) ?? timestamp;
      firstSeen.set(id, since);
      if (timestamp - since < uncertaintyMs) continue;
      db.update(reminderMail)
        .set({ status: "uncertain" })
        .where(and(eq(reminderMail.id, id), eq(reminderMail.status, "sending")))
        .run();
      firstSeen.delete(id);
    }
  };
  return async (signal?: AbortSignal) => {
    if (!mailer || signal?.aborted) return;
    watch();
    const candidates = schedule(db, now(), url);
    for (const { id } of candidates) {
      if (signal?.aborted) break;
      await send(db, mailer, now, id, url, signal);
    }
  };
};
