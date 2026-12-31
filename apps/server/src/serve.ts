import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { accounts } from "./accounts.ts";
import { createApp } from "./app.ts";
import { maxUploadBody } from "./application/api.ts";
import { smtpMailer } from "./application/mail.ts";
import { recoverSubmissions } from "./application/submit.ts";
import { clientIpResolver, parseProxies, withClientIp } from "./auth/client-ip.ts";
import { openDatabase } from "./db/open.ts";
import type { readEnv } from "./env.ts";

export const serve = (env: ReturnType<typeof readEnv>) => {
  const clientIp = clientIpResolver(parseProxies(env.proxies));
  mkdirSync(env.dataDir, { recursive: true });
  const { sqlite, db } = openDatabase(join(env.dataDir, "zuwendung.sqlite"));
  try {
    if (!env.setupCode && !accounts(db, Date.now).clubInfo())
      throw new Error("ZUWENDUNG_SETUP_CODE is required for initial setup");
    recoverSubmissions(db);
    const mailer = env.mail && smtpMailer(env.mail.url, env.mail.from);
    const app = createApp({ ...env, db, ...(mailer && { mailer }) });
    const server = Bun.serve({
      hostname: env.host,
      port: env.port,
      maxRequestBodySize: maxUploadBody,
      fetch: (request, server) => {
        if (
          request.method === "POST" &&
          /^\/api\/akten\/[^/]+\/antrag\/versand(?:\/klaerung)?$/.test(
            new URL(request.url).pathname,
          )
        )
          server.timeout(request, 90);
        return app.fetch(
          withClientIp(request, clientIp(request.headers, server.requestIP(request)?.address)),
        );
      },
    });
    return {
      server,
      close: async () => {
        await server.stop(true);
        sqlite.close();
      },
    };
  } catch (error) {
    sqlite.close();
    throw error;
  }
};
