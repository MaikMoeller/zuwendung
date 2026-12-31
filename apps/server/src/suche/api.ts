import { berlinDay } from "@zuwendung/foerderung";
import { type Context, Hono } from "hono";
import type { ApiEnv } from "../api-input.ts";
import { withVersion } from "../application/input.ts";
import type { Db } from "../db/open.ts";
import { actor, handle } from "../deadlines/api.ts";
import { changeService, openChanges } from "./changes.ts";
import { giverNames } from "./givers.ts";
import * as input from "./input.ts";
import { missingSince, pauseService, recentRuns } from "./run.ts";
import { settingOf } from "./setting.ts";
import { sourceRows, sourceService } from "./sources.ts";

const param = (c: Context<ApiEnv>) => c.req.param("id") ?? "";

const overview = (db: Db, today: string) => {
  const runs = recentRuns(db);
  const { paused, version } = settingOf(db);
  const missing = missingSince(db, today);
  const names = giverNames(db);
  return {
    today,
    paused,
    version,
    overdue: missing !== null,
    lastRun: runs[0] ?? null,
    changes: openChanges(db),
    sources: sourceRows(db, today).map((row) => ({
      ...row,
      giverName: row.giverId === null ? null : (names.get(row.giverId) ?? null),
    })),
    runs,
  };
};

/** Signed-in people only, the guard in app.ts turns tokens away. */
export const searchApi = (db: Db, now: () => number) => {
  const api = new Hono<ApiEnv>();
  const sources = sourceService(db, now);
  const changes = changeService(db, now);
  const pause = pauseService(db, now);
  api.get("/suche", (c) => c.json(overview(db, berlinDay(now()))));
  api.put(
    "/suche/pause",
    handle(input.setPause, (c, value) => pause(actor(c), value)),
  );
  api.post(
    "/suche/quellen",
    handle(input.createSource, (c, value) => sources.create(actor(c), value), 201),
  );
  api.put(
    "/suche/quellen/:id",
    handle(input.updateSource, (c, value) => sources.update(actor(c), param(c), value)),
  );
  api.delete(
    "/suche/quellen/:id",
    handle(withVersion, (c, { version }) => sources.remove(actor(c), param(c), version)),
  );
  api.post(
    "/suche/aenderungen/:id/annehmen",
    handle(withVersion, (c, { version }) => changes.accept(actor(c), param(c), version)),
  );
  api.post(
    "/suche/aenderungen/:id/verwerfen",
    handle(input.rejectChange, (c, { version, reason }) =>
      changes.reject(actor(c), param(c), version, reason),
    ),
  );
  return api;
};
