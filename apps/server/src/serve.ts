import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { accounts } from "./accounts.ts";
import { createApp } from "./app.ts";
import { maxReceiptUploadBody } from "./application/api.ts";
import { smtpMailer } from "./application/mail.ts";
import { clientIpResolver, parseProxies, withClientIp } from "./auth/client-ip.ts";
import { openDatabase } from "./db/open.ts";
import type { readEnv } from "./env.ts";
import { backgroundTick } from "./reminders/runtime.ts";
import { loadSkin } from "./skin.ts";

export const serve = (env: ReturnType<typeof readEnv>) => {
  const clientIp = clientIpResolver(parseProxies(env.proxies));
  const skin = loadSkin(env.skinDir);
  mkdirSync(env.dataDir, { recursive: true });
  const { sqlite, db } = openDatabase(join(env.dataDir, "zuwendung.sqlite"));
  try {
    if (!env.setupCode && !accounts(db, Date.now).clubInfo())
      throw new Error("ZUWENDUNG_SETUP_CODE is required for initial setup");
    const mailer = env.mail && smtpMailer(env.mail.url, env.mail.from);
    const app = createApp({
      ...env,
      db,
      skin,
      ...(mailer && { mailer }),
      ...(env.calendar && { calendarTarget: env.calendar.target }),
    });
    const background = backgroundTick({ ...env, db, now: Date.now, mailer });
    const server = Bun.serve({
      hostname: env.host,
      port: env.port,
      maxRequestBodySize: maxReceiptUploadBody,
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
    const interval = setInterval(background.tick, 60_000);
    interval.unref();
    void background.tick();
    return {
      server,
      close: async () => {
        clearInterval(interval);
        await Promise.all([server.stop(true), background.stop()]);
        sqlite.close();
      },
    };
  } catch (error) {
    sqlite.close();
    throw error;
  }
};
