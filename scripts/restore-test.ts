import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

type RecordResult = { row: { id: string } };
type Credentials = { email: string; password: string };
type State = { credentials: Credentials; hit: RecordResult; case: RecordResult; fileId: string };

const origin = process.env.ZUWENDUNG_URL;
assert(origin, "ZUWENDUNG_URL is required");
const stateFile = "/test/state.json";
const laterFile = "/test/later.json";
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAAAAgAB48LdVAAAAABJRU5ErkJggg==",
  "base64",
);
const funding = {
  giver: "Teststiftung",
  kind: "Stiftung",
  sourceUrl: "https://example.invalid/foerderung",
  checkedAt: "2026-12-31",
  deadlineState: "unklar",
  deadline: null,
  amountState: "unklar",
  amountFromCents: null,
  amountToCents: null,
  rationale: "Ruecksicherungstest",
};

const api = async (path: string, status = 200, body?: object, cookie?: string) => {
  const headers = new Headers({ origin });
  if (cookie) headers.set("cookie", cookie);
  if (body && !(body instanceof FormData)) headers.set("content-type", "application/json");
  const response = await fetch(`${origin}/api${path}`, {
    method: body ? "POST" : "GET",
    headers,
    body: body instanceof FormData ? body : body ? JSON.stringify(body) : null,
    signal: AbortSignal.timeout(3000),
  });
  assert.equal(response.status, status, `Unexpected HTTP status for ${path}`);
  return response;
};

const signIn = async (credentials: Credentials) => {
  const response = await api("/auth/sign-in/email", 200, credentials);
  const cookie = response.headers
    .getSetCookie()
    .map((entry) => entry.split(";")[0])
    .join("; ");
  assert(cookie, "Sign-in issued no session cookie");
  return cookie;
};

const createHit = async (cookie: string, details: { name: string; sourceUrl?: string }) => {
  const { row } = (await (
    await api("/treffer", 201, { ...funding, ...details }, cookie)
  ).json()) as RecordResult;
  return row.id;
};

const record = async (path: string, cookie: string) => {
  const { row } = (await (await api(path, 200, undefined, cookie)).json()) as RecordResult;
  return { row };
};

const seed = async () => {
  const credentials = {
    email: "restore@example.invalid",
    password: randomBytes(24).toString("base64"),
  };
  assert.deepEqual(await (await api("/setup")).json(), { configured: false });
  await api("/setup", 201, {
    ...credentials,
    club: "Testverein",
    name: "Testperson",
    code: process.env.ZUWENDUNG_SETUP_CODE,
  });
  const cookie = await signIn(credentials);
  const hitId = await createHit(cookie, { name: "Testprogramm vor der Sicherung" });
  const { row } = (await (
    await api(
      "/akten",
      201,
      { ...funding, name: "Testakte", notes: "", status: "entwurf", confirmDuplicate: true },
      cookie,
    )
  ).json()) as RecordResult;
  const form = new FormData();
  form.set("file", new File([new Uint8Array(png)], "Probe.png", { type: "image/png" }));
  const { file } = (await (await api("/vereinsunterlagen", 201, form, cookie)).json()) as {
    file: { id: string };
  };
  const state: State = {
    credentials,
    hit: await record(`/treffer/${hitId}`, cookie),
    case: await record(`/akten/${row.id}`, cookie),
    fileId: file.id,
  };
  await Bun.write(stateFile, JSON.stringify(state));
};

const afterBackup = async (phase: "later" | "verify") => {
  const state = (await Bun.file(stateFile).json()) as State;
  const cookie = await signIn(state.credentials);
  if (phase === "later") {
    const id = await createHit(cookie, {
      name: "Testprogramm nach der Sicherung",
      sourceUrl: "https://example.invalid/zweite-foerderung",
    });
    await api(`/treffer/${id}`, 200, undefined, cookie);
    await Bun.write(laterFile, JSON.stringify(id));
    return;
  }
  assert.deepEqual(await (await api("/setup")).json(), { configured: true });
  assert.deepEqual(await record(`/treffer/${state.hit.row.id}`, cookie), state.hit);
  assert.deepEqual(await record(`/akten/${state.case.row.id}`, cookie), state.case);
  const file = await api(`/vereinsunterlagen/${state.fileId}`, 200, undefined, cookie);
  assert(Buffer.from(await file.arrayBuffer()).equals(png), "Restored file bytes differ");
  const laterId = (await Bun.file(laterFile).json()) as string;
  await api(`/treffer/${laterId}`, 404, undefined, cookie);
  console.log("Restored login, hit, case and file; post-backup record is absent");
};

const phase = process.argv[2];
if (phase === "seed") await seed();
else if (phase === "later" || phase === "verify") await afterBackup(phase);
else throw new Error("Usage: restore-test.ts seed|later|verify");
