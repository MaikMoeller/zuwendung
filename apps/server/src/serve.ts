import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { accounts } from "./accounts.ts";
import { createApp } from "./app.ts";
import { clientIpErmittler, mitClientIp, proxysLesen } from "./auth/client-ip.ts";
import { openDatabase } from "./db/open.ts";
import type { readEnv } from "./env.ts";

export const serve = (env: ReturnType<typeof readEnv>, test?: { now: () => number }) => {
  const clientIp = clientIpErmittler(proxysLesen(env.proxies));
  mkdirSync(env.dataDir, { recursive: true });
  const { sqlite, db } = openDatabase(join(env.dataDir, "zuwendung.sqlite"));
  try {
    if (!env.setupCode && !accounts(db, Date.now).clubInfo())
      throw new Error("ZUWENDUNG_SETUP_CODE is required for initial setup");
    const app = createApp({ ...env, db, ...(test && { now: test.now, rateLimit: false }) });
    const server = Bun.serve({
      hostname: env.host,
      port: env.port,
      maxRequestBodySize: 16_384,
      fetch: (request, server) =>
        app.fetch(
          mitClientIp(request, clientIp(request.headers, server.requestIP(request)?.address)),
        ),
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
