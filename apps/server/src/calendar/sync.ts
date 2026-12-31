import { createHmac, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { calendarEvent, calendarState } from "../db/deadline-schema.ts";
import type { Db } from "../db/open.ts";
import { openRows } from "../deadlines/read.ts";
import type { CalendarAccess } from "./caldav.ts";
import { eventCalendar } from "./ical.ts";

const digest = (secret: string, input: string) =>
  createHmac("sha256", secret).update(input).digest("hex");

const desiredEvents = (db: Db, url: string, secret: string) =>
  new Map(
    openRows(db)
      .filter((row) => row.kind !== "aufgabe" && row.due !== null)
      .map((row) => {
        const uid = `zuwendung-${digest(secret, row.id)}`;
        const due = row.due ?? "";
        const title = row.title ?? "Antragsfrist";
        const description = `${row.akteName}\n${row.assignee?.name ?? "Nicht zugeordnet"}\n${url}/akten/${encodeURIComponent(row.akteId)}`;
        return [
          uid,
          {
            due,
            title,
            description,
            fingerprint: digest(secret, JSON.stringify([due, title, description])),
          },
        ];
      }),
  );

const claimCalendar = (db: Db, target: string, now: number) =>
  db.transaction(
    (tx) => {
      const state = tx.select().from(calendarState).where(eq(calendarState.id, 1)).get();
      if (state && state.leaseUntil > now) return null;
      const sameTarget = state?.target === target;
      if (sameTarget && state.retryAt > now) return null;
      if (!sameTarget) tx.delete(calendarEvent).run();
      const settings = {
        target,
        failures: sameTarget ? state.failures : 0,
        retryAt: 0,
        owner: randomUUID(),
        leaseUntil: now + 60_000,
      };
      tx.insert(calendarState)
        .values({ id: 1, ...settings })
        .onConflictDoUpdate({ target: calendarState.id, set: settings })
        .run();
      return settings;
    },
    { behavior: "immediate" },
  );

const applyEvents = async (
  db: Db,
  now: () => number,
  url: string,
  secret: string,
  access: CalendarAccess,
  owner: string,
  signal?: AbortSignal,
) => {
  const desired = desiredEvents(db, url, secret);
  const known = new Map(
    db
      .select()
      .from(calendarEvent)
      .all()
      .map(({ uid, fingerprint }) => [uid, fingerprint]),
  );
  const stopAt = performance.now() + 30_000;
  const stillOwned = () =>
    db
      .select({ owner: calendarState.owner })
      .from(calendarState)
      .where(eq(calendarState.id, 1))
      .get()?.owner === owner;

  for (const uid of new Set([...known.keys(), ...desired.keys()])) {
    if (signal?.aborted || performance.now() > stopAt || !stillOwned()) break;
    const event = desired.get(uid);
    if (event?.fingerprint === known.get(uid)) continue;
    // A lost response leaves the remote state unknown, even when the desired value reverts.
    db.insert(calendarEvent)
      .values({ uid })
      .onConflictDoUpdate({
        target: calendarEvent.uid,
        set: { fingerprint: null },
      })
      .run();
    const body = event
      ? eventCalendar(uid, event.due, event.title, event.description, now())
      : null;
    if (!(await access.write(uid, body))) return false;
    if (!stillOwned()) break;
    if (event)
      db.update(calendarEvent)
        .set({ fingerprint: event.fingerprint })
        .where(eq(calendarEvent.uid, uid))
        .run();
    else db.delete(calendarEvent).where(eq(calendarEvent.uid, uid)).run();
  }
  return true;
};

export const calendarSync =
  (db: Db, now: () => number, url: string, secret: string, access?: CalendarAccess) =>
  async (signal?: AbortSignal) => {
    if (!access || signal?.aborted) return;
    const claim = claimCalendar(db, access.target, now());
    if (!claim) return;
    const ok = await applyEvents(db, now, url, secret, access, claim.owner, signal).catch(
      () => false,
    );
    const failures = ok ? 0 : claim.failures + 1;
    db.update(calendarState)
      .set({
        owner: null,
        leaseUntil: 0,
        failures,
        retryAt: failures ? now() + Math.min(60, 2 ** (failures - 1)) * 60_000 : 0,
      })
      .where(eq(calendarState.owner, claim.owner))
      .run();
  };
