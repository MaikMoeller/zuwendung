import { expect, it } from "vitest";
import { fixture } from "../app-test-fixture.ts";
import { CLIENT_IP_HEADER, withClientIp } from "./client-ip.ts";

it("isolates login cookies and preserves the baseline client address", async () => {
  const { api, app, setup, sqlite } = fixture();
  using _db = sqlite;
  expect((await api("/api/setup", "POST", setup)).status).toBe(201);

  const origin = "http://localhost:8210";
  const request = new Request(`${origin}/api/auth/sign-in/email`, {
    method: "POST",
    headers: {
      origin,
      "content-type": "application/json",
      [CLIENT_IP_HEADER]: "192.0.2.9",
      "x-forwarded-for": "192.0.2.8",
    },
    body: JSON.stringify({ email: setup.email, password: setup.password }),
  });
  const response = await app.fetch(withClientIp(request, "192.0.2.1"));
  expect(response.status).toBe(200);
  expect(sqlite.query("SELECT ip_address FROM session").all()).toEqual([
    { ip_address: "192.0.2.1" },
  ]);

  const cookies = response.headers.getSetCookie().map((entry) => entry.split(";")[0]);
  expect(cookies).toContainEqual(expect.stringMatching(/^zuwendung\.session_token=/));
  for (const cookie of cookies) expect(cookie).toMatch(/^zuwendung\./);
  const foreign = "better-auth.session_token=foreign-session";
  expect((await api("/api/members", "GET", undefined, foreign)).status).toBe(401);
  expect(
    (await api("/api/members", "GET", undefined, [foreign, ...cookies].join("; "))).status,
  ).toBe(200);
});
