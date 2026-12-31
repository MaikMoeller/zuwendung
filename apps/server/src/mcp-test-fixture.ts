import { afterEach, expect, vi } from "vitest";
import { fixture } from "./app-test-fixture.ts";
import type { Mailer } from "./application/mail.ts";

export const funding = {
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

const clock = () => Date.UTC(2026, 11, 31, 23, 30);
const state = { current: undefined as ReturnType<typeof fixture> | undefined };

afterEach(() => {
  state.current?.sqlite.close();
  vi.restoreAllMocks();
});

export const configured = async (mailer?: Mailer) => {
  const time = { now: clock() };
  const f = fixture(() => time.now, mailer);
  state.current = f;
  expect((await f.api("/api/setup", "POST", f.setup)).status).toBe(201);
  const cookie = await f.signIn();
  const api = (path: string, method = "GET", body?: object, session = cookie) =>
    f.api(`/api${path}`, method, body, session);
  const issue = async (right: "suche" | "schreiben", session = cookie) => {
    const response = await api("/zugaenge", "POST", { name: "Testzugang", right }, session);
    expect(response.status).toBe(201);
    return (await response.json()) as { id: string; token: string; expiresAt: number };
  };
  const rpc =
    (token?: string, session?: string, headers?: HeadersInit) => (body: object | string) =>
      f.app.request("/mcp", {
        method: "POST",
        headers: {
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
          "mcp-protocol-version": "2025-11-25",
          ...(token && { authorization: `Bearer ${token}` }),
          ...(session && { cookie: session }),
          ...headers,
        },
        body: typeof body === "string" ? body : JSON.stringify(body),
      });
  const call = (token: string, name: string, args: object = {}) =>
    rpc(token)({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } });
  const tool = async (token: string, name: string, args?: object) => {
    const response = await call(token, name, args);
    expect(response.status).toBe(200);
    return (await response.json()).result;
  };
  const makeCase = async (notes = "Vorhandene Notiz") => {
    const response = await api("/akten", "POST", { ...funding, notes, status: "entwurf" });
    expect(response.status).toBe(201);
    return (await response.json()).row.id as string;
  };
  const snapshot = () =>
    ["treffer", "akte", "protokoll"].map((table) => f.sqlite.query(`SELECT * FROM ${table}`).all());
  return { ...f, api, issue, cookie, rpc, tool, call, makeCase, snapshot, time };
};

export const list = { jsonrpc: "2.0", id: 1, method: "tools/list" };
