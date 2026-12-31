import { type Context, Hono } from "hono";
import type { ApiEnv } from "../api-input.ts";
import { withVersion } from "../application/input.ts";
import type { Mailer } from "../application/mail.ts";
import type { Db } from "../db/open.ts";
import { actor, contentRoutes, dispatchRoutes, handle, respond } from "../dispatch/routes.ts";
import { eligibleCase } from "../payments/common.ts";
import { reportEdits, reportSettings } from "./draft.ts";
import * as input from "./input.ts";
import { obligationService } from "./obligations.ts";
import { findObligation } from "./read.ts";
import { publicObligations, publicReport, reportSubject, watchReports } from "./subject.ts";

const list = "/akten/:id/pflichten";
const one = `${list}/:obligationId`;
const prefix = `${one}/bericht`;
const caseId = (c: Context<ApiEnv>) => c.req.param("id") ?? "";
const obligationId = (c: Context<ApiEnv>) => c.req.param("obligationId") ?? "";
/** Only an obligation of the case in the path, any other id is not found. */
const inCase = (db: Db) => (c: Context<ApiEnv>) =>
  findObligation(db, caseId(c), obligationId(c))?.id ?? "";

const obligationRoutes = (api: Hono<ApiEnv>, db: Db, now: () => number, from: string | null) => {
  const service = obligationService(db, now);
  api.get(list, (c) => {
    const current = eligibleCase(db, caseId(c));
    return respond(
      c,
      "error" in current ? current : { obligations: publicObligations(db, caseId(c), from) },
    );
  });
  api.post(
    list,
    handle(input.createObligation, (c, value) => service.create(actor(c), caseId(c), value), 201),
  );
  api.put(
    one,
    handle(input.changeObligation, (c, value) =>
      service.change(actor(c), caseId(c), obligationId(c), value),
    ),
  );
  api.delete(
    one,
    handle(withVersion, (c, { version }) =>
      service.remove(actor(c), caseId(c), obligationId(c), version),
    ),
  );
  api.post(
    `${one}/erfuellt`,
    handle(input.fulfilObligation, (c, value) =>
      service.fulfil(actor(c), caseId(c), obligationId(c), value),
    ),
  );
  api.post(
    `${one}/oeffnen`,
    handle(withVersion, (c, { version }) =>
      service.reopen(actor(c), caseId(c), obligationId(c), version),
    ),
  );
};

const reportRoutes = (api: Hono<ApiEnv>, db: Db, now: () => number, mailer?: Mailer) => {
  const id = inCase(db);
  const settings = reportSettings(db, now);
  api.get(prefix, async (c) => {
    const result = await publicReport(db, id(c), mailer?.from ?? null);
    return respond(c, "error" in result ? result : { ...result, mailEnabled: Boolean(mailer) });
  });
  api.put(
    `${prefix}/zeitraum`,
    handle(input.setPeriod, (c, value) => settings.setPeriod(actor(c), id(c), value)),
  );
  api.put(
    `${prefix}/erklaerungen`,
    handle(input.explain, (c, value) => settings.explain(actor(c), id(c), value)),
  );
  contentRoutes(api, prefix, id, reportEdits(db, now));
  watchReports(db);
  dispatchRoutes(api, prefix, id, reportSubject, db, now, mailer);
};

export const reportsApi = (db: Db, now: () => number, mailer?: Mailer) => {
  const api = new Hono<ApiEnv>();
  obligationRoutes(api, db, now, mailer?.from ?? null);
  reportRoutes(api, db, now, mailer);
  return api;
};
