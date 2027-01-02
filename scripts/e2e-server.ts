import { randomBytes } from "node:crypto";
import { createApp } from "../apps/server/src/app.ts";
import { maxUploadBody } from "../apps/server/src/application/api.ts";
import { smtpMailer } from "../apps/server/src/application/mail.ts";
import { smtpTestServer } from "../apps/server/src/application/smtp-test.ts";
import { withClientIp } from "../apps/server/src/auth/client-ip.ts";
import { openDatabase } from "../apps/server/src/db/open.ts";

const setupCode = process.env.ZUWENDUNG_E2E_SETUP;
if (!setupCode) throw new Error("Missing test setup code");

const clock = { advance: 0 };
// The recipient address picks what the test mail server does with a message.
const smtp = await smtpTestServer((recipient) =>
  recipient.startsWith("unklar@") ? "close_after_data" : "accept",
);
const application = () => {
  const { db, sqlite } = openDatabase(":memory:");
  const api = createApp({
    db,
    url: `http://localhost:${process.env.ZUWENDUNG_E2E_WEB_PORT ?? "5188"}`,
    secret: randomBytes(32).toString("base64"),
    setupCode,
    webDir: "",
    // Several sign-ins within seconds exceed the limit; apps/server/src/serve.test.ts covers it.
    rateLimit: false,
    now: () => Date.now() + clock.advance,
    mailer: smtpMailer(smtp.url, "antrag@example.invalid"),
  });
  return { api, sqlite };
};
const state = { current: application() };

const server = Bun.serve({
  hostname: "127.0.0.1",
  port: Number(process.env.ZUWENDUNG_E2E_API_PORT ?? "28210"),
  maxRequestBodySize: maxUploadBody,
  async fetch(request, server) {
    if (
      new URL(request.url).pathname === "/__e2e/expire-invitations" &&
      request.method === "POST"
    ) {
      clock.advance += 48 * 60 * 60 * 1000;
      return new Response(null, { status: 204 });
    }
    if (new URL(request.url).pathname === "/__e2e/mails")
      return Response.json({ recipients: smtp.received.map((mail) => mail.recipient) });
    if (new URL(request.url).pathname === "/__e2e/reset" && request.method === "POST") {
      const previous = state.current;
      clock.advance = 0;
      smtp.received.length = 0;
      state.current = application();
      previous.sqlite.close();
      return new Response(null, { status: 204 });
    }
    return state.current.api.fetch(withClientIp(request, server.requestIP(request)?.address));
  },
});

const stop = async () => {
  await server.stop(true);
  await smtp.close();
  state.current.sqlite.close();
  process.exit(0);
};
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
