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

const funding = {
  name: "Testfonds",
  giver: "Stiftung Testwiese",
  kind: "Stiftung",
  sourceUrl: "https://example.invalid/testfonds",
  checkedAt: "2026-12-31",
  deadlineState: "bekannt",
  deadline: "2027-01-03",
  amountState: "bekannt",
  amountFromCents: 123456,
  amountToCents: null,
  rationale: "Testbegründung",
};

it("requires a session on every funding route", async () => {
  const { api, sqlite } = fixture();
  try {
    for (const group of ["treffer", "akten"]) {
      const path = `/api/${group}`;
      for (const [url, method] of [
        [path, "GET"],
        [path, "POST"],
        [`${path}/unknown`, "GET"],
        [`${path}/unknown`, "PUT"],
        [`${path}/unknown/status`, "POST"],
      ] as const) {
        expect((await api(url, method)).status, `${method} ${url}`).toBe(401);
      }
    }
  } finally {
    sqlite.close();
  }
});

it("validates leads, identifies duplicates and follows exactly once", async () => {
  const { api, sqlite, setup, signIn } = fixture();
  try {
    expect((await api("/api/setup", "POST", setup)).status).toBe(201);
    const cookie = await signIn();
    const create = (input: object) => api("/api/treffer", "POST", input, cookie);
    for (const bad of [
      { sourceUrl: "file:///test" },
      { checkedAt: "2027-02-30" },
      { amountToCents: 10 },
      { amountFromCents: 1.5 },
      { amountFromCents: null },
      { deadline: null },
      { kind: "Zuschuss" },
    ])
      expect((await create({ ...funding, ...bad })).status).toBe(400);
    const created = await create(funding);
    expect(created.status).toBe(201);
    const { row } = await created.json();
    const path = `/api/treffer/${row.id}`;
    const duplicate = await create({
      ...funding,
      name: "Zweiter Testfonds",
      sourceUrl: "https://EXAMPLE.invalid/testfonds/?utm_test=1#test",
    });
    expect(duplicate.status).toBe(409);
    expect(await duplicate.json()).toMatchObject({ error: "duplicate", matches: [{ id: row.id }] });
    expect((await create({ ...funding, confirmDuplicate: true })).status).toBe(201);
    expect(
      (await api(path, "PUT", { ...funding, version: 1, name: "Testfonds bearbeitet" }, cookie))
        .status,
    ).toBe(200);
    expect((await api(path, "PUT", { ...funding, version: 1 }, cookie)).status).toBe(409);
    const change = (version: number, status: string, reason?: string) =>
      api(`${path}/status`, "POST", { version, status, reason }, cookie);
    expect((await change(2, "abgelehnt", "   ")).status).toBe(400);
    expect((await change(2, "abgelehnt", "Testabsage")).status).toBe(200);
    expect((await api(path, "PUT", { ...funding, version: 3 }, cookie)).status).toBe(409);
    expect((await change(3, "neu")).status).toBe(200);
    const responses = await Promise.all([change(4, "verfolgt"), change(4, "verfolgt")]);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
    const lead = await (await api(path, "GET", undefined, cookie)).json();
    expect(lead.row).toMatchObject({
      status: "verfolgt",
      version: 5,
      name: "Testfonds bearbeitet",
    });
    const cases = await (await api("/api/akten", "GET", undefined, cookie)).json();
    expect(cases.rows).toHaveLength(1);
    expect(cases.rows[0]).toMatchObject({
      ...funding,
      name: "Testfonds bearbeitet",
      id: lead.akteId,
      trefferId: row.id,
      external: false,
      status: "entwurf",
    });
    const journal = sqlite
      .query<{ action: string; details: string | null }, [string]>(
        "SELECT action, details FROM protokoll WHERE subject = ? ORDER BY rowid",
      )
      .all(row.id);
    expect(
      journal.map((event) => [event.action, event.details && JSON.parse(event.details)]),
    ).toEqual([
      ["treffer_created", null],
      ["treffer_updated", null],
      ["treffer_status", { status: "abgelehnt", reason: "Testabsage" }],
      ["treffer_status", { status: "neu", reason: "Testabsage" }],
      ["treffer_status", { status: "verfolgt", akteId: lead.akteId }],
    ]);
  } finally {
    sqlite.close();
  }
});

it("keeps notes out of case history and prevents draft submission through every write route", async () => {
  const { api, sqlite, setup, signIn } = fixture();
  try {
    expect((await api("/api/setup", "POST", setup)).status).toBe(201);
    const cookie = await signIn();
    const fields = { ...funding, sourceUrl: null, checkedAt: null, notes: "Private Testnotiz" };
    const manual = (status: string) => api("/api/akten", "POST", { ...fields, status }, cookie);
    const response = await manual("entwurf");
    expect(response.status).toBe(201);
    const { row } = await response.json();
    const path = `/api/akten/${row.id}`;
    const change = (url: string, version: number, status: string, reason?: string) =>
      api(`${url}/status`, "POST", { version, status, reason }, cookie);
    expect((await change(path, 1, "eingereicht")).status).toBe(400);
    expect(
      (await api(path, "PUT", { ...fields, version: 1, status: "eingereicht" }, cookie)).status,
    ).toBe(400);
    expect(
      (await api(path, "PUT", { ...fields, notes: "Neue private Testnotiz", version: 1 }, cookie))
        .status,
    ).toBe(200);
    expect((await api(path, "PUT", { ...fields, version: 1 }, cookie)).status).toBe(409);
    expect((await change(path, 2, "verworfen", "Testverwerfen")).status).toBe(200);
    expect((await change(path, 3, "entwurf")).status).toBe(200);
    const detail = await (await api(path, "GET", undefined, cookie)).json();
    expect(detail.row).toMatchObject({
      sourceUrl: null,
      checkedAt: null,
      notes: "Neue private Testnotiz",
      status: "entwurf",
      version: 4,
    });
    expect(
      detail.history.map((entry: { action: string; details: unknown }) => [
        entry.action,
        entry.details,
      ]),
    ).toEqual([
      ["akte_status", { status: "entwurf", reason: "Testverwerfen" }],
      ["akte_status", { status: "verworfen", reason: "Testverwerfen" }],
      ["akte_updated", { notesChanged: true, fieldsChanged: false }],
      ["akte_created", { status: "entwurf", notesChanged: true }],
    ]);
    expect(JSON.stringify(detail.history)).not.toContain("Testnotiz");
    const approved = await (await manual("eingereicht")).json();
    const rejected = await (await manual("eingereicht")).json();
    expect((await change(`/api/akten/${approved.row.id}`, 1, "bewilligt")).status).toBe(200);
    expect((await change(`/api/akten/${approved.row.id}`, 2, "abgeschlossen")).status).toBe(200);
    expect((await change(`/api/akten/${rejected.row.id}`, 1, "abgelehnt")).status).toBe(200);
    expect((await manual("bewilligt")).status).toBe(201);
  } finally {
    sqlite.close();
  }
});

it("rolls back both the lead and the case if writing the case history fails", async () => {
  const { api, sqlite, setup, signIn } = fixture();
  try {
    expect((await api("/api/setup", "POST", setup)).status).toBe(201);
    const cookie = await signIn();
    const { row } = await (await api("/api/treffer", "POST", funding, cookie)).json();
    const { id } = row;
    sqlite.run(`CREATE TRIGGER test_fail_log BEFORE INSERT ON protokoll
      WHEN NEW.action IN ('akte_followed', 'akte_updated')
      BEGIN SELECT RAISE(ABORT, 'test failure'); END`);
    const follow = () =>
      api(`/api/treffer/${id}/status`, "POST", { status: "verfolgt", version: 1 }, cookie);
    expect((await follow()).status).toBe(500);
    expect(sqlite.query("SELECT status, version FROM treffer").get()).toEqual({
      status: "neu",
      version: 1,
    });
    expect(sqlite.query("SELECT count(*) AS count FROM akte").get()).toEqual({ count: 0 });
    expect(sqlite.query("SELECT action FROM protokoll ORDER BY rowid").all()).toEqual([
      { action: "club_created" },
      { action: "treffer_created" },
    ]);
    sqlite.run("DROP TRIGGER test_fail_log");
    const followed = await follow();
    expect(followed.status).toBe(200);
    const { akteId } = await followed.json();
    sqlite.run(`CREATE TRIGGER test_fail_log BEFORE INSERT ON protokoll
      WHEN NEW.action = 'akte_updated' BEGIN SELECT RAISE(ABORT, 'test failure'); END`);
    expect(
      (
        await api(
          `/api/akten/${akteId}`,
          "PUT",
          { ...funding, version: 1, notes: "Testnotiz" },
          cookie,
        )
      ).status,
    ).toBe(500);
    expect(sqlite.query("SELECT notes, version FROM akte").get()).toEqual({
      notes: "",
      version: 1,
    });
  } finally {
    sqlite.close();
  }
});
