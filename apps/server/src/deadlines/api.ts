import { berlinDay } from "@zuwendung/foerderung";
import { type Context, Hono } from "hono";
import { z } from "zod";
import { type ApiEnv, data } from "../api-input.ts";
import { withVersion } from "../application/input.ts";
import type { Db } from "../db/open.ts";
import { canReadNotice, readNotice } from "../notice/service.ts";
import { confirmReminder, reminderStatus } from "../reminders/status.ts";
import * as input from "./input.ts";
import { assignmentFor, entriesFor, openRows, peopleFor } from "./read.ts";
import {
  caseAssignment,
  changeDeadline,
  createDeadline,
  removeDeadline,
  toggleDeadline,
} from "./service.ts";

const statuses = {
  unauthorized: 401,
  not_found: 404,
  stale_version: 409,
  locked: 409,
  duplicate: 409,
  invalid_transition: 409,
  running_case: 409,
  exclusion: 409,
  invalid_input: 400,
  merge_text_too_long: 400,
  manual_source: 400,
  source_in_use: 409,
} as const;
type Failure = { error: keyof typeof statuses };

export const respond = (c: Context<ApiEnv>, result: Failure | object, status: 200 | 201 = 200) =>
  "error" in result ? c.json(result, statuses[(result as Failure).error]) : c.json(result, status);

export const invalid = (c: Context<ApiEnv>) => c.json({ error: "invalid_input" }, 400);
export const handle =
  <T>(
    schema: z.ZodType<T>,
    action: (c: Context<ApiEnv>, value: T) => object,
    status: 200 | 201 = 200,
  ) =>
  async (c: Context<ApiEnv>) => {
    const value = await data(c, schema);
    return value ? respond(c, action(c, value), status) : invalid(c);
  };
export const caseId = (c: Context<ApiEnv>) => c.req.param("id") ?? "";
const entryId = (c: Context<ApiEnv>) => c.req.param("entryId") ?? "";
export const actor = (c: Context<ApiEnv>) => c.get("actor");

export const caseExtras = (db: Db, id: string, status: string) => {
  const people = peopleFor(db);
  return {
    entries: entriesFor(db, people, id),
    assignee: assignmentFor(db, id),
    people,
    notice: canReadNotice(status) ? readNotice(db, id) : null,
  };
};

export const deadlinesApi = (db: Db, now: () => number, mail: boolean, calendarTarget?: string) => {
  const api = new Hono<ApiEnv>();
  const assign = caseAssignment(db, now);
  const create = createDeadline(db, now);
  const change = changeDeadline(db, now);
  const toggle = toggleDeadline(db, now);
  const remove = removeDeadline(db, now);
  const prefix = "/akten/:id/fristen";
  api.put(
    "/akten/:id/zustaendig",
    handle(input.assignment, (c, data) => assign(actor(c), caseId(c), data)),
  );
  api.post(
    prefix,
    handle(input.createEntry, (c, data) => create(actor(c), caseId(c), data), 201),
  );
  api.put(
    `${prefix}/:entryId`,
    handle(input.updateEntry, (c, data) => change(actor(c), caseId(c), entryId(c), data)),
  );
  api.post(
    `${prefix}/:entryId/erledigt`,
    handle(input.toggleEntry, (c, data) => toggle(actor(c), caseId(c), entryId(c), data)),
  );
  api.delete(
    `${prefix}/:entryId`,
    handle(withVersion, (c, data) => remove(actor(c), caseId(c), entryId(c), data.version)),
  );
  api.get("/fristen", (c) => {
    const timestamp = now();
    return c.json({
      today: berlinDay(timestamp),
      people: peopleFor(db),
      rows: openRows(db),
      status: reminderStatus(db, timestamp, mail, calendarTarget),
    });
  });
  api.post(
    "/erinnerungen/:mailId/bestaetigen",
    handle(z.strictObject({}), (c) => confirmReminder(db, c.req.param("mailId") ?? "")),
  );
  return api;
};
