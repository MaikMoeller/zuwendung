import { createOriginCheck } from "@speicherstadt/auth-security/origin";
import { checkSetupCode } from "@speicherstadt/auth-security/setup-code";
import { type Context, Hono } from "hono";
import { secureHeaders } from "hono/secure-headers";
import { z } from "zod";
import { acceptInput, accounts, inviteToken, setupInput } from "./accounts.ts";
import { createAuth } from "./auth/auth.ts";
import type { Db } from "./db/open.ts";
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
const authRoutes = new Set([
  "POST /auth/sign-in/email",
  "POST /auth/sign-out",
  "GET /auth/passkey/generate-authenticate-options",
  "POST /auth/passkey/verify-authentication",
  "GET /auth/passkey/generate-register-options",
  "POST /auth/passkey/verify-registration",
  "GET /auth/passkey/list-user-passkeys",
  "POST /auth/passkey/delete-passkey",
]);

type ApiEnv = { Variables: { actor: string } };
type Options = {
  db: Db;
  url: string;
  secret: string;
  webDir: string;
  setupCode?: string | undefined;
  now?: () => number;
  rateLimit?: boolean;
};

const data = async <T>(c: Context, schema: z.ZodType<T>) => {
  const result = schema.safeParse(await c.req.json().catch(() => undefined));
  return result.success ? result.data : null;
};

const accountsApi = (service: ReturnType<typeof accounts>, setupCode: string | undefined) => {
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
  api.get("/session", (c) => c.json({ id: c.get("actor"), club: service.clubInfo()?.name }));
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
  const api = new Hono<ApiEnv>();
  api.use("*", async (c, next) => {
    c.header("Cache-Control", "no-store");
    if (!publicRoutes.has(`${c.req.method} ${c.req.path.slice(4)}`)) {
      const current = await auth.getSession(c.req.raw.headers);
      if (!current) return c.json({ error: "unauthorized" }, 401);
      c.set("actor", current.user.id);
    }
    if (!checkOrigin(c.req.raw).ok) return c.json({ error: "invalid_origin" }, 403);
    await next();
    c.header("Cache-Control", "no-store");
  });
  api.all("/auth/*", (c) => {
    const route = `${c.req.method} ${c.req.path.slice(4)}`;
    if (route === "POST /auth/sign-up/email") return c.json({ error: "registration_closed" }, 403);
    return authRoutes.has(route) ? auth.handler(c.req.raw) : c.notFound();
  });
  api.route("/", accountsApi(accounts(db, now), setupCode));

  const app = new Hono();
  app.onError((error, c) => {
    // Only the kind of error: its message may contain personal data from a query.
    console.error(`Request failed: ${c.req.method} ${c.req.path} (${error.name})`);
    return c.json({ error: "server_error" }, 500);
  });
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
  app.get("/health", (c) => c.json({ ok: true }));
  app.route("/api", api);
  app.all("*", serveWeb(webDir));
  return app;
};
