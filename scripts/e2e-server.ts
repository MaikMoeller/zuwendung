import { randomBytes } from "node:crypto";
import { createApp } from "../apps/server/src/app.ts";
import { withClientIp } from "../apps/server/src/auth/client-ip.ts";
import { openDatabase } from "../apps/server/src/db/open.ts";
import { maxMcpBodyBytes } from "../apps/server/src/mcp/routes.ts";

const setupCode = process.env.ZUWENDUNG_E2E_SETUP;
if (!setupCode) throw new Error("Missing test setup code");

const clock = { advance: 0 };
const application = () => {
  const { db, sqlite } = openDatabase(":memory:");
  const api = createApp({
    db,
    url: "http://localhost:5188",
    secret: randomBytes(32).toString("base64"),
    setupCode,
    webDir: "",
    // Several sign-ins within seconds exceed the limit; apps/server/src/serve.test.ts covers it.
    rateLimit: false,
    now: () => Date.now() + clock.advance,
  });
  return { api, sqlite };
};
const state = { current: application() };

const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 28210,
  maxRequestBodySize: maxMcpBodyBytes,
  async fetch(request, server) {
    if (
      new URL(request.url).pathname === "/__e2e/expire-invitations" &&
      request.method === "POST"
    ) {
      clock.advance += 48 * 60 * 60 * 1000;
      return new Response(null, { status: 204 });
    }
    if (new URL(request.url).pathname === "/__e2e/reset" && request.method === "POST") {
      const previous = state.current;
      clock.advance = 0;
      state.current = application();
      previous.sqlite.close();
      return new Response(null, { status: 204 });
    }
    return state.current.api.fetch(withClientIp(request, server.requestIP(request)?.address));
  },
});

const stop = async () => {
  await server.stop(true);
  state.current.sqlite.close();
  process.exit(0);
};
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
