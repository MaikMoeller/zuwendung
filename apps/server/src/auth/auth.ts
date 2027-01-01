import { passkey } from "@better-auth/passkey";
import { withBaseline } from "@speicherstadt/auth-baseline";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import * as schema from "../db/auth-schema.ts";
import type { Db } from "../db/open.ts";
import { CLIENT_IP_HEADER } from "./client-ip.ts";

export const createAuth = (db: Db, url: string, secret: string, rateLimit: boolean) => {
  const auth = betterAuth({
    ...withBaseline(
      {
        baseURL: url,
        secret,
        database: drizzleAdapter(db, { provider: "sqlite", schema }),
        emailAndPassword: { enabled: true, disableSignUp: true },
        advanced: { cookiePrefix: "zuwendung" },
        session: { freshAge: 300 },
        telemetry: { enabled: false },
      },
      { clientIpHeader: CLIENT_IP_HEADER, rateLimit },
    ),
    plugins: [
      passkey({
        rpID: new URL(url).hostname,
        rpName: "Zuwendung",
        origin: url,
        authenticatorSelection: { residentKey: "required", userVerification: "required" },
      }),
    ],
  });
  return {
    handler: auth.handler,
    getSession: (headers: Headers) =>
      auth.api.getSession({ headers, query: { disableRefresh: true } }),
  };
};
