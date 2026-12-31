import { randomBytes } from "node:crypto";
import { createSetupCode } from "@speicherstadt/auth-security/setup-code";
import { expect } from "vitest";
import { createApp } from "./app.ts";
import type { Mailer } from "./application/mail.ts";
import { openDatabase } from "./db/open.ts";

const origin = "http://localhost:8210";
const secret = () => randomBytes(32).toString("base64");
export const input = () => ({
  club: "Sternwiesenrunde",
  name: "Testperson Alpha",
  email: "alpha@example.invalid",
  password: randomBytes(20).toString("base64"),
});

export const fixture = (now?: () => number, mailer?: Mailer) => {
  const { db, sqlite } = openDatabase(":memory:");
  const code = createSetupCode();
  const app = createApp({
    db,
    url: origin,
    secret: secret(),
    webDir: "",
    setupCode: code,
    rateLimit: false,
    ...(now && { now }),
    ...(mailer && { mailer }),
  });
  const api = (path: string, method = "GET", body?: object, cookie?: string, site = origin) =>
    app.request(path, {
      method,
      headers: {
        origin: site,
        ...(body && { "content-type": "application/json" }),
        ...(cookie && { cookie }),
      },
      ...(body && { body: JSON.stringify(body) }),
    });
  const setup = { ...input(), code };
  const signIn = async () => {
    const response = await api("/api/auth/sign-in/email", "POST", setup);
    expect(response.status).toBe(200);
    return response.headers
      .getSetCookie()
      .map((entry) => entry.split(";")[0])
      .join("; ");
  };
  return { app, api, db, sqlite, setup, signIn };
};
