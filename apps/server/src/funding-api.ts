import { akteStatuses, berlinDay, trefferStatuses } from "@zuwendung/foerderung";
import { type Context, Hono } from "hono";
import { z } from "zod";
import { aktenService } from "./akten.ts";
import { type ApiEnv, data } from "./api-input.ts";
import type { Db } from "./db/open.ts";
import { caseExtras } from "./deadlines/api.ts";
import { fitSummary } from "./fit/read.ts";
import {
  createAkte,
  createTreffer,
  reason,
  updateAkte,
  updateTreffer,
  version,
} from "./funding-input.ts";
import { openChanges } from "./suche/changes.ts";
import { experienceWith } from "./suche/experience.ts";
import { trefferService } from "./treffer.ts";

const errorStatus = {
  unauthorized: 401,
  not_found: 404,
  stale_version: 409,
  duplicate: 409,
  invalid_transition: 409,
  locked: 409,
  invalid_input: 400,
} as const;
type Failure = { error: keyof typeof errorStatus };
const respond = (c: Context<ApiEnv>, result: Failure | object, status: 200 | 201 = 200) =>
  "error" in result
    ? c.json(result, errorStatus[(result as Failure).error])
    : c.json(result, status);

const trefferFilter = z.enum([...trefferStatuses, "all"]).default("neu");
const aktenFilter = z.enum([...akteStatuses, "active", "all"]).default("active");
const trefferAction = z.discriminatedUnion("status", [
  z.strictObject({ version, status: z.literal("abgelehnt"), reason }),
  z.strictObject({ version, status: z.literal("neu") }),
]);
const akteAction = z.discriminatedUnion("status", [
  z.strictObject({ version, status: z.literal("verworfen"), reason }),
  z.strictObject({
    version,
    status: z.enum(["entwurf", "bewilligt", "abgelehnt", "abgeschlossen"]),
  }),
]);

export const fundingApi = (db: Db, now: () => number) => {
  const api = new Hono<ApiEnv>();
  const treffer = trefferService(db, now);
  const akten = aktenService(db, now);

  api.get("/treffer", (c) => {
    const filter = trefferFilter.safeParse(c.req.query("status"));
    if (!filter.success) return c.json({ error: "invalid_input" }, 400);
    const rows = treffer.list(filter.data).map((row) => ({ ...row, fit: fitSummary(db, row.id) }));
    return c.json({ rows, today: berlinDay(now()) });
  });
  api.get("/treffer/:id", (c) => {
    const entry = treffer.get(c.req.param("id"));
    if (!entry) return c.json({ error: "not_found" }, 404);
    const { id, giverId } = entry.row;
    return c.json({
      ...entry,
      changes: openChanges(db, id),
      experience: experienceWith(db, giverId, id),
      today: berlinDay(now()),
    });
  });
  api.post("/treffer", async (c) => {
    const input = await data(c, createTreffer);
    return input
      ? respond(c, treffer.create(c.get("actor"), input), 201)
      : c.json({ error: "invalid_input" }, 400);
  });
  api.put("/treffer/:id", async (c) => {
    const input = await data(c, updateTreffer);
    return input
      ? respond(c, treffer.update(c.get("actor"), c.req.param("id"), input))
      : c.json({ error: "invalid_input" }, 400);
  });
  api.post("/treffer/:id/status", async (c) => {
    const input = await data(c, trefferAction);
    if (!input) return c.json({ error: "invalid_input" }, 400);
    return respond(
      c,
      treffer.changeStatus(
        c.get("actor"),
        c.req.param("id"),
        input.version,
        input.status,
        "reason" in input ? input.reason : undefined,
      ),
    );
  });

  api.get("/akten", (c) => {
    const filter = aktenFilter.safeParse(c.req.query("status"));
    if (!filter.success) return c.json({ error: "invalid_input" }, 400);
    return c.json({ rows: akten.list(filter.data), today: berlinDay(now()) });
  });
  api.get("/akten/:id", (c) => {
    const id = c.req.param("id");
    const entry = akten.get(id);
    return entry
      ? c.json({ ...entry, ...caseExtras(db, id, entry.row.status), today: berlinDay(now()) })
      : c.json({ error: "not_found" }, 404);
  });
  api.post("/akten", async (c) => {
    const input = await data(c, createAkte);
    return input
      ? respond(c, akten.create(c.get("actor"), input), 201)
      : c.json({ error: "invalid_input" }, 400);
  });
  api.put("/akten/:id", async (c) => {
    const input = await data(c, updateAkte);
    return input
      ? respond(c, akten.update(c.get("actor"), c.req.param("id"), input))
      : c.json({ error: "invalid_input" }, 400);
  });
  api.post("/akten/:id/status", async (c) => {
    const input = await data(c, akteAction);
    if (!input) return c.json({ error: "invalid_input" }, 400);
    return respond(
      c,
      akten.changeStatus(
        c.get("actor"),
        c.req.param("id"),
        input.version,
        input.status,
        "reason" in input ? input.reason : undefined,
      ),
    );
  });
  return api;
};
