import { randomBytes } from "node:crypto";
import { createSetupCode } from "@speicherstadt/auth-security/setup-code";
import { expect, it } from "vitest";
import { createApp } from "./app.ts";
import { openDatabase } from "./db/open.ts";

const origin = "http://localhost:8210";
const secret = () => randomBytes(32).toString("base64");
const input = () => ({
  club: "Sternwiesenrunde",
  name: "Testperson Alpha",
  email: "alpha@example.invalid",
  password: randomBytes(20).toString("base64"),
});

const fixture = () => {
  const { db, sqlite } = openDatabase(":memory:");
  const code = createSetupCode();
  const app = createApp({
    db,
    url: origin,
    secret: secret(),
    webDir: "",
    setupCode: code,
    rateLimit: false,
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
  return { api, sqlite, setup, signIn };
};

it("protects the entire API except the explicit public routes", async () => {
  const { api, sqlite } = fixture();
  try {
    for (const [path, method] of [
      ["/api", "GET"],
      ["/api/missing", "GET"],
      ["/api/session", "GET"],
      ["/api/members", "GET"],
      ["/api/members/unknown", "DELETE"],
      ["/api/invitations", "POST"],
      ["/api/auth/sign-out", "POST"],
      ["/api/auth/get-session", "GET"],
      ["/api/auth/passkey/generate-register-options", "GET"],
      ["/api/auth/passkey/verify-registration", "POST"],
      ["/api/auth/passkey/list-user-passkeys", "GET"],
      ["/api/auth/passkey/delete-passkey", "POST"],
    ] as const) {
      expect((await api(path, method)).status, `${method} ${path}`).toBe(401);
    }
    const health = await api("/health");
    expect(await health.json()).toEqual({ ok: true });
    expect(health.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect((await api("/api/setup")).headers.get("cache-control")).toBe("no-store");
  } finally {
    sqlite.close();
  }
});

it("allows only one setup even under concurrent requests, and blocks direct signup", async () => {
  const { api, sqlite, setup, signIn } = fixture();
  try {
    expect(
      (await api("/api/setup", "POST", setup, undefined, "https://foreign.example.invalid")).status,
    ).toBe(403);
    expect((await api("/api/setup", "POST", { ...setup, code: createSetupCode() })).status).toBe(
      403,
    );
    const responses = await Promise.all([
      api("/api/setup", "POST", setup),
      api("/api/setup", "POST", { ...setup, email: "beta@example.invalid" }),
    ]);
    expect(responses.map((response) => response.status).sort()).toEqual([201, 403]);
    expect((await api("/api/auth/sign-up/email", "POST", setup)).status).toBe(403);
    expect(sqlite.query("SELECT count(*) AS count FROM protokoll").get()).toEqual({ count: 1 });
    const winningEmail = responses[0]?.status === 201 ? setup.email : "beta@example.invalid";
    const cookie =
      winningEmail === setup.email
        ? await signIn()
        : (await api("/api/auth/sign-in/email", "POST", { ...setup, email: winningEmail })).headers
            .getSetCookie()[0]
            ?.split(";")[0];
    const session = await api("/api/session", "GET", undefined, cookie);
    expect(session.status).toBe(200);
    const { id } = await session.json();
    expect((await api(`/api/members/${id}`, "DELETE", undefined, cookie)).status).toBe(409);
  } finally {
    sqlite.close();
  }
});

it("consumes an invitation atomically and revokes sessions when a member is removed", async () => {
  const { api, sqlite, setup, signIn } = fixture();
  try {
    expect((await api("/api/setup", "POST", setup)).status).toBe(201);
    const cookie = await signIn();
    const invitation = await api("/api/invitations", "POST", {}, cookie);
    expect(invitation.status).toBe(201);
    const { token } = await invitation.json();
    expect(sqlite.query("SELECT hash FROM invitation").get()).not.toEqual({ hash: token });
    expect((await api("/api/invitations/accept", "POST", { ...setup, token })).status).toBe(409);
    const member = { ...input(), name: "Testperson Beta", email: "beta@example.invalid", token };
    const accepted = await Promise.all([
      api("/api/invitations/accept", "POST", member),
      api("/api/invitations/accept", "POST", member),
    ]);
    expect(accepted.map((response) => response.status).sort()).toEqual([201, 410]);
    const login = await api("/api/auth/sign-in/email", "POST", member);
    expect(login.status).toBe(200);
    const memberCookie = login.headers
      .getSetCookie()
      .map((entry) => entry.split(";")[0])
      .join("; ");
    const { id } = await (await api("/api/session", "GET", undefined, memberCookie)).json();
    const kept = await (await api("/api/invitations", "POST", {}, memberCookie)).json();
    const check = () => api("/api/invitations/check", "POST", { token: kept.token });
    expect((await check()).status).toBe(200);
    expect((await api(`/api/members/${id}`, "DELETE", undefined, cookie)).status).toBe(204);
    expect((await check()).status).toBe(410);
    expect(
      (await api("/api/invitations/accept", "POST", { ...member, token: kept.token })).status,
    ).toBe(410);
    const entries = sqlite
      .query<{ action: string; actor_name: string; subject: string }, []>(
        "SELECT action, actor_name, subject FROM protokoll ORDER BY rowid",
      )
      .all();
    expect(entries.map((entry) => entry.action)).toEqual([
      "club_created",
      "invitation_created",
      "invitation_accepted",
      "invitation_created",
      "user_removed",
    ]);
    expect(entries[2]).toMatchObject({ actor_name: member.name, subject: entries[1]?.subject });
    expect((await api("/api/session", "GET", undefined, memberCookie)).status).toBe(401);
  } finally {
    sqlite.close();
  }
});
