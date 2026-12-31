import { berlinDay, profileFields } from "@zuwendung/foerderung";
import { type Context, Hono } from "hono";
import { z } from "zod";
import type { ApiEnv } from "../api-input.ts";
import { withVersion } from "../application/input.ts";
import type { Db } from "../db/open.ts";
import { actor, handle, respond } from "../deadlines/api.ts";
import { reason } from "../funding-input.ts";
import { historyFor } from "../protocol.ts";
import { createObligation } from "../reports/input.ts";
import { fitService } from "./conditions.ts";
import { giverService } from "./givers.ts";
import { ideaService } from "./ideas.ts";
import * as input from "./input.ts";
import { matchingService, readCaseFit } from "./matching.ts";
import { profileService, readProfile } from "./profile.ts";
import { programService } from "./program.ts";
import { pursueService } from "./pursue.ts";
import { readFit } from "./read.ts";

const param = (c: Context<ApiEnv>, name: string) => c.req.param(name) ?? "";
const notFound = (c: Context<ApiEnv>) => c.json({ error: "not_found" }, 404);

const profileRoutes = (api: Hono<ApiEnv>, db: Db, now: () => number) => {
  const service = profileService(db, now);
  const field = z.enum(profileFields);
  // The history stays out of readProfile, which also feeds the MCP tools.
  api.get("/profil", (c) => c.json({ ...readProfile(db), history: historyFor(db, "profil") }));
  api.put("/profil/felder/:field", async (c: Context<ApiEnv>) => {
    const name = field.safeParse(c.req.param("field"));
    if (!name.success) return notFound(c);
    return handle(input.profileText, (c, value) => service.setField(actor(c), name.data, value))(c);
  });
  api.put("/profil/felder/:field/freigabe", async (c: Context<ApiEnv>) => {
    const name = field.safeParse(c.req.param("field"));
    if (!name.success) return notFound(c);
    return handle(input.release, (c, value) => service.release(actor(c), name.data, value))(c);
  });
  api.put(
    "/profil/satzung-beschlossen",
    handle(input.profileText, (c, value) => service.setPending(actor(c), value)),
  );
  api.post(
    "/profil/satzung-beschlossen/eingetragen",
    handle(input.registered, (c, value) => service.register(actor(c), value)),
  );
  api.put("/profil/nachweise/:fileId", (c) =>
    respond(c, service.setProof(actor(c), param(c, "fileId"), true)),
  );
  api.delete("/profil/nachweise/:fileId", (c) =>
    respond(c, service.setProof(actor(c), param(c, "fileId"), false)),
  );
};

const ideaRoutes = (api: Hono<ApiEnv>, db: Db, now: () => number) => {
  const service = ideaService(db, now);
  api.get("/ideen", (c) => c.json({ rows: service.list() }));
  api.get("/ideen/:id", (c) => {
    const entry = service.get(param(c, "id"));
    return entry ? c.json(entry) : notFound(c);
  });
  api.post(
    "/ideen",
    handle(input.createIdea, (c, value) => service.create(actor(c), value), 201),
  );
  api.put(
    "/ideen/:id",
    handle(input.updateIdea, (c, value) => service.update(actor(c), param(c, "id"), value)),
  );
  api.put(
    "/ideen/:id/freigabe",
    handle(input.releaseIdea, (c, value) => service.release(actor(c), param(c, "id"), value)),
  );
  api.post(
    "/ideen/:id/archivieren",
    handle(input.archiveIdea, (c, { version, archived }) =>
      service.archive(actor(c), param(c, "id"), version, archived),
    ),
  );
};

const giverRoutes = (api: Hono<ApiEnv>, db: Db, now: () => number) => {
  const service = giverService(db, now);
  api.get("/foerdergeber", (c) => c.json({ rows: service.list(berlinDay(now())) }));
  api.get("/foerdergeber/:id", (c) => {
    const entry = service.get(param(c, "id"), berlinDay(now()));
    return entry ? c.json(entry) : notFound(c);
  });
  api.put(
    "/foerdergeber/:id",
    handle(input.updateGiver, (c, value) => service.update(actor(c), param(c, "id"), value)),
  );
  api.post(
    "/foerdergeber/:id/zusammenfuehren",
    handle(input.mergeGivers, (c, value) => service.merge(actor(c), param(c, "id"), value)),
  );
};

const program = "/treffer/:id";
const trefferId = (c: Context<ApiEnv>) => param(c, "id");
const entryId = (c: Context<ApiEnv>) => param(c, "entryId");

const conditionRoutes = (api: Hono<ApiEnv>, db: Db, now: () => number) => {
  const { conditions, assessments, priorities } = fitService(db, now);
  const list = `${program}/bedingungen`;
  const one = `${list}/:entryId`;
  api.post(
    list,
    handle(
      input.createCondition,
      (c, value) => conditions.create(actor(c), trefferId(c), value),
      201,
    ),
  );
  api.put(
    one,
    handle(input.updateCondition, (c, value) =>
      conditions.update(actor(c), trefferId(c), entryId(c), value),
    ),
  );
  api.delete(
    one,
    handle(withVersion, (c, { version }) =>
      conditions.remove(actor(c), trefferId(c), entryId(c), version),
    ),
  );
  api.post(
    `${one}/bestaetigen`,
    handle(withVersion, (c, { version }) =>
      conditions.confirm(actor(c), trefferId(c), entryId(c), version),
    ),
  );
  api.put(
    `${one}/bewertung`,
    handle(input.assess, (c, value) =>
      assessments.assess(actor(c), trefferId(c), entryId(c), value),
    ),
  );
  api.post(
    `${one}/bewertung/bestaetigen`,
    handle(input.confirmAssessment, (c, value) =>
      assessments.confirm(actor(c), trefferId(c), entryId(c), value),
    ),
  );
  api.put(
    `${program}/prioritaet`,
    handle(input.priority, (c, value) => priorities.set(actor(c), trefferId(c), value)),
  );
  api.post(
    `${program}/prioritaet/bestaetigen`,
    handle(input.confirmPriority, (c, value) => priorities.confirm(actor(c), trefferId(c), value)),
  );
};

const programRoutes = (api: Hono<ApiEnv>, db: Db, now: () => number) => {
  const { keyData, ideas, documents, duties } = programService(db, now);
  api.get(`${program}/passung`, (c) => {
    const entry = readFit(db, trefferId(c), now());
    return entry ? c.json(entry) : notFound(c);
  });
  api.put(
    `${program}/eckdaten`,
    handle(input.keyData, (c, value) => keyData(actor(c), trefferId(c), value)),
  );
  api.put(`${program}/ideen/:entryId`, (c) =>
    respond(c, ideas.link(actor(c), trefferId(c), entryId(c))),
  );
  api.delete(`${program}/ideen/:entryId`, (c) =>
    respond(c, ideas.unlink(actor(c), trefferId(c), entryId(c))),
  );
  const documentList = `${program}/unterlagen`;
  api.post(
    documentList,
    handle(
      input.createDocument,
      (c, value) => documents.create(actor(c), trefferId(c), value),
      201,
    ),
  );
  api.put(
    `${documentList}/:entryId`,
    handle(input.updateDocument, (c, value) =>
      documents.update(actor(c), trefferId(c), entryId(c), value),
    ),
  );
  api.delete(
    `${documentList}/:entryId`,
    handle(withVersion, (c, { version }) =>
      documents.remove(actor(c), trefferId(c), entryId(c), version),
    ),
  );
  const dutyList = `${program}/programmpflichten`;
  api.post(
    dutyList,
    handle(input.createDuty, (c, value) => duties.create(actor(c), trefferId(c), value), 201),
  );
  api.put(
    `${dutyList}/:entryId`,
    handle(input.updateDuty, (c, value) =>
      duties.update(actor(c), trefferId(c), entryId(c), value),
    ),
  );
  api.delete(
    `${dutyList}/:entryId`,
    handle(withVersion, (c, { version }) =>
      duties.remove(actor(c), trefferId(c), entryId(c), version),
    ),
  );
  api.post(
    `${dutyList}/:entryId/bestaetigen`,
    handle(withVersion, (c, { version }) =>
      duties.confirm(actor(c), trefferId(c), entryId(c), version),
    ),
  );
};

const discardInput = z.strictObject({ reason });

const caseRoutes = (api: Hono<ApiEnv>, db: Db, now: () => number) => {
  const pursue = pursueService(db, now);
  const matching = matchingService(db, now);
  const akteId = trefferId;
  api.post(
    `${program}/akten`,
    handle(input.pursue, (c, value) => pursue(actor(c), trefferId(c), value), 201),
  );
  api.get("/akten/:id/passung", (c) => {
    const entry = readCaseFit(db, akteId(c), now());
    return entry ? c.json(entry) : notFound(c);
  });
  const list = "/akten/:id/erwartete-pflichten";
  const one = `${list}/:entryId`;
  api.get(list, (c) => respond(c, matching.list(akteId(c))));
  api.post(
    `${one}/uebernehmen`,
    handle(
      createObligation,
      (c, value) => matching.adopt(actor(c), akteId(c), entryId(c), value),
      201,
    ),
  );
  api.post(
    `${one}/verwerfen`,
    handle(discardInput, (c, value) =>
      matching.discard(actor(c), akteId(c), entryId(c), value.reason),
    ),
  );
  api.post(`${one}/oeffnen`, (c) => respond(c, matching.reopen(actor(c), akteId(c), entryId(c))));
};

/** Signed-in people only, the guard in app.ts turns tokens away. */
export const fitApi = (db: Db, now: () => number) => {
  const api = new Hono<ApiEnv>();
  for (const routes of [
    profileRoutes,
    ideaRoutes,
    giverRoutes,
    conditionRoutes,
    programRoutes,
    caseRoutes,
  ])
    routes(api, db, now);
  return api;
};
