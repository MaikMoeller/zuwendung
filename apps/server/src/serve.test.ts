import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { createApp } from "./app.ts";
import {
  CLIENT_IP_HEADER,
  clientIpResolver,
  parseProxies,
  withClientIp,
} from "./auth/client-ip.ts";
import { openDatabase } from "./db/open.ts";
import { readEnv } from "./env.ts";

it("reads forwarded addresses only from trusted proxies and drops a forged client header", () => {
  const resolve = clientIpResolver(parseProxies("10.0.0.0/8"));
  const headers = new Headers({ "x-forwarded-for": "198.51.100.1, 203.0.113.7" });
  expect(resolve(headers, "10.1.2.3")).toBe("203.0.113.7");
  expect(resolve(headers, "192.0.2.9")).toBe("192.0.2.9");
  expect(() => parseProxies("nonsense")).toThrow("ZUWENDUNG_TRUSTED_PROXIES");
  const forged = new Request("http://localhost", { headers: { [CLIENT_IP_HEADER]: "192.0.2.1" } });
  expect(withClientIp(forged, "192.0.2.9").headers.get(CLIENT_IP_HEADER)).toBe("192.0.2.9");
  expect(withClientIp(forged, undefined).headers.has(CLIENT_IP_HEADER)).toBe(false);
});

it("limits sign-in attempts per client address", async () => {
  const { db, sqlite } = openDatabase(":memory:");
  const url = "http://localhost:8210";
  const app = createApp({ db, url, secret: randomBytes(32).toString("base64"), webDir: "" });
  const attempt = async (ip: string) => {
    const request = new Request(`${url}/api/auth/sign-in/email`, {
      method: "POST",
      headers: { origin: url, "content-type": "application/json" },
      body: JSON.stringify({ email: "alpha@example.invalid", password: "wrong-password" }),
    });
    return (await app.fetch(withClientIp(request, ip))).status;
  };
  try {
    const statuses = await Promise.all(Array.from({ length: 21 }, () => attempt("192.0.2.1")));
    expect(statuses).toContain(401);
    expect(statuses).toContain(429);
    expect(await attempt("192.0.2.2")).toBe(401);
  } finally {
    sqlite.close();
  }
});

it("treats an empty setup code as missing and rejects a malformed one", () => {
  const env = {
    ZUWENDUNG_URL: "http://localhost:8210",
    ZUWENDUNG_SECRET_KEY: randomBytes(32).toString("base64"),
  };
  expect(readEnv({ ...env, ZUWENDUNG_SETUP_CODE: "" }).setupCode).toBeUndefined();
  expect(() => readEnv({ ...env, ZUWENDUNG_SETUP_CODE: "short" })).toThrow("ZUWENDUNG_SETUP_CODE");
});
