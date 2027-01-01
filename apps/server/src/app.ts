import { createOriginCheck } from "@speicherstadt/auth-security/origin";
import { checkSetupCode } from "@speicherstadt/auth-security/setup-code";
import { createHealth } from "@speicherstadt/operations/health";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { secureHeaders } from "hono/secure-headers";
import { z } from "zod";
import { accessApi } from "./access-api.ts";
import { accessBearer, accesses } from "./accesses.ts";
import { acceptInput, accounts, inviteToken, setupInput } from "./accounts.ts";
import { type ApiEnv, data } from "./api-input.ts";
import { applicationApi, applicationBodyLimit } from "./application/api.ts";
import type { Mailer } from "./application/mail.ts";
import { createAuth } from "./auth/auth.ts";
import { checkReadable, type Db } from "./db/open.ts";
import { deadlinesApi } from "./deadlines/api.ts";
import { fitApi } from "./fit/api.ts";
import { fundingApi } from "./funding-api.ts";
import { logoAddress, logoApi, logoHeaders } from "./logo/api.ts";
import { logoService } from "./logo/service.ts";
import { fundingTools } from "./mcp/funding-tools.ts";
import { mcpRoutes } from "./mcp/routes.ts";
import { noticeApi } from "./notice/api.ts";
import { paymentsApi } from "./payments/api.ts";
import { reportsApi } from "./reports/api.ts";
import { loadSkin, type Skin, serveSkin } from "./skin.ts";
import { searchApi } from "./suche/api.ts";
import { serveWeb } from "./web.ts";

const publicRoutes = new Set([
  "GET /setup",
  "POST /setup",
  "POST /invitations/check",
  "POST /invitations/accept",
  "POST /auth/sign-in/email",
  "POST /auth/sign-up/email",
  "GET /auth/passkey/generate-authenticate-options",
  "POST /auth/passkey/verify-authentication",
]);
const authRoutes = [
  ["POST", "/auth/sign-in/email"],
  ["POST", "/auth/sign-out"],
  ["GET", "/auth/passkey/generate-authenticate-options"],
  ["POST", "/auth/passkey/verify-authentication"],
  ["GET", "/auth/passkey/generate-register-options"],
  ["POST", "/auth/passkey/verify-registration"],
  ["GET", "/auth/passkey/list-user-passkeys"],
  ["POST", "/auth/passkey/delete-passkey"],
] as const;

type Options = {
  db: Db;
  url: string;
  secret: string;
  webDir: string;
  setupCode?: string | undefined;
  now?: () => number;
  rateLimit?: boolean;
  mailer?: Mailer;
  calendarTarget?: string;
  skin?: Skin;
};

const accountsApi = (
  service: ReturnType<typeof accounts>,
  logoVersion: () => string | null,
  setupCode: string | undefined,
) => {
  const api = new Hono<ApiEnv>();
  api.get("/setup", (c) => c.json({ configured: Boolean(service.clubInfo()) }));
  api.post("/setup", async (c) => {
    if (service.clubInfo()) return c.json({ error: "setup_closed" }, 403);
    const input = await data(c, setupInput);
    if (!input) return c.json({ error: "invalid_input" }, 400);
    if (!setupCode || !checkSetupCode(input.code, setupCode))
      return c.json({ error: "setup_code" }, 403);
    return (await service.setup(input))
      ? c.json({ ok: true }, 201)
      : c.json({ error: "setup_closed" }, 403);
  });
  api.post("/invitations/check", async (c) => {
    const input = await data(c, z.object({ token: inviteToken }));
    return input && service.isInvited(input.token)
      ? c.json({ valid: true })
      : c.json({ error: "invalid_invitation" }, 410);
  });
  api.post("/invitations/accept", async (c) => {
    const input = await data(c, acceptInput);
    if (!input) return c.json({ error: "invalid_input" }, 400);
    const result = await service.accept(input);
    if (result === "invalid") return c.json({ error: "invalid_invitation" }, 410);
    if (result === "duplicate") return c.json({ error: "email_in_use" }, 409);
    return c.json({ ok: true }, 201);
  });
  api.get("/session", (c) =>
    c.json({ id: c.get("actor"), club: service.clubInfo()?.name, logo: logoVersion() }),
  );
  api.get("/members", (c) => c.json({ members: service.list() }));
  api.post("/invitations", (c) => {
    const invite = service.invite(c.get("actor"));
    return invite ? c.json(invite, 201) : c.json({ error: "unauthorized" }, 401);
  });
  api.delete("/members/:id", (c) => {
    const result = service.remove(c.get("actor"), c.req.param("id"));
    if (result === "last") return c.json({ error: "last_member" }, 409);
    if (result === "missing") return c.json({ error: "not_found" }, 404);
    if (result === "unauthorized") return c.json({ error: "unauthorized" }, 401);
    return c.body(null, 204);
  });
  return api;
};

export const createApp = (options: Options) => {
  const { db, url, secret, webDir, setupCode, now = Date.now, rateLimit = true } = options;
  const auth = createAuth(db, url, secret, rateLimit);
  const checkOrigin = createOriginCheck({ allowed: [url], withoutOrigin: "deny" });
  const access = accesses(db, now);
  const api = new Hono<ApiEnv>();
  api.use("*", async (c, next) => {
    c.header("Cache-Control", "no-store");
    if (!publicRoutes.has(`${c.req.method} ${c.req.path.slice(4)}`)) {
      if (accessBearer(c.req.raw.headers)) return c.json({ error: "unauthorized" }, 401);
      const current = await auth.getSession(c.req.raw.headers);
      if (!current) return c.json({ error: "unauthorized" }, 401);
      c.set("actor", current.user.id);
    }
    if (!checkOrigin(c.req.raw).ok) return c.json({ error: "invalid_origin" }, 403);
    await next();
    // The logo decides itself, its address changes with the content.
    if (c.req.path !== logoAddress || !c.res.ok) c.header("Cache-Control", "no-store");
  });
  api.use("*", (c, next) =>
    bodyLimit({
      maxSize: applicationBodyLimit(c.req.method, c.req.path),
      onError: (c) => c.text("Payload Too Large", 413),
    })(c, next),
  );
  api.post("/auth/sign-up/email", (c) => c.json({ error: "registration_closed" }, 403));
  for (const [method, path] of authRoutes) {
    api.on(method, path, (c) => auth.handler(c.req.raw));
  }
  api.all("/auth/*", (c) => c.notFound());
  api.route("/", accountsApi(accounts(db, now), logoService(db, now).version, setupCode));
  api.route("/", fundingApi(db, now));
  api.route("/", applicationApi(db, now, options.mailer));
  api.route("/", accessApi(access));
  api.route("/", deadlinesApi(db, now, Boolean(options.mailer), options.calendarTarget));
  api.route("/", noticeApi(db, now));
  api.route("/", paymentsApi(db, now));
  api.route("/", reportsApi(db, now, options.mailer));
  api.route("/", fitApi(db, now));
  api.route("/", searchApi(db, now));
  api.route("/", logoApi(db, now));

  const app = new Hono();
  app.onError((error, c) => {
    // Only the kind of error: its message may contain personal data from a query.
    console.error(`Request failed: ${c.req.method} ${c.req.path} (${error.name})`);
    return c.json({ error: "server_error" }, 500);
  });
  app.use(logoAddress, logoHeaders);
  app.use(
    "*",
    secureHeaders({
      contentSecurityPolicy: {
        defaultSrc: ["'self'"],
        baseUri: ["'none'"],
        frameAncestors: ["'none'"],
        formAction: ["'self'"],
        objectSrc: ["'none'"],
      },
      referrerPolicy: "no-referrer",
      permissionsPolicy: { camera: [], microphone: [], geolocation: [] },
    }),
  );
  const health = createHealth({
    checks: { database: () => checkReadable(db) },
  });
  app.get("/livez", () => health.live());
  for (const path of ["/readyz", "/health"]) app.get(path, () => health.ready());
  app.route("/api", api);
  app.route("/mcp", mcpRoutes(access, fundingTools(db, now), url, now));
  // Public like the web app itself: the sign-in page needs the look before there is a session.
  app.all("/skin/:name", serveSkin(options.skin ?? loadSkin(undefined)));
  app.all("/skin/*", (c) => c.notFound());
  app.all("*", serveWeb(webDir));
  return app;
};
