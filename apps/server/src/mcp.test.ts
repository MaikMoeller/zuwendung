import { expect, it, vi } from "vitest";
import { configured, funding, list } from "./mcp-test-fixture.ts";

const searchTools = [
  "aenderung_vorschlagen",
  "ideen_lesen",
  "neubewertung_vorschlagen",
  "profil_lesen",
  "quellen_melden",
  "suchauftrag_lesen",
  "suchlauf_melden",
  "treffer_anlegen",
  "treffer_lesen",
];
const writeTools = [
  "akte_angaben_aendern",
  "akte_lesen",
  "akte_notiz_anhaengen",
  "akten_lesen",
  "antrag_anschreiben_aendern",
  "antrag_frage_stellen",
  "antrag_kostenplan_schreiben",
  "antrag_lesen",
  "antrag_text_schreiben",
  "antrag_unterlage_anhaengen",
  "ausgaben_lesen",
  "bericht_anschreiben_aendern",
  "bericht_frage_stellen",
  "bericht_lesen",
  "bericht_text_schreiben",
  "frist_aendern",
  "frist_anlegen",
  "fristen_lesen",
  "pflicht_anlegen",
  "pflichten_lesen",
  "portalpaket_lesen",
  ...searchTools,
  "bedingung_vorschlagen",
  "bewertung_vorschlagen",
  "neubewertungen_lesen",
  "passung_lesen",
  "prioritaet_vorschlagen",
  "programmpflicht_anlegen",
  "zuordnung_vorschlagen",
].sort();
const publicRoutes = new Set([
  "GET /api/setup",
  "POST /api/setup",
  "POST /api/invitations/check",
  "POST /api/invitations/accept",
  "POST /api/auth/sign-in/email",
  "POST /api/auth/sign-up/email",
  "GET /api/auth/passkey/generate-authenticate-options",
  "POST /api/auth/passkey/verify-authentication",
]);

it("lists exactly the allowed tools and rejects every forbidden direct call without changing records", async () => {
  const f = await configured();
  const id = await f.makeCase();
  const search = await f.issue("suche");
  const write = await f.issue("schreiben");
  const before = f.snapshot();
  for (const [access, allowed] of [
    [search, searchTools],
    [write, writeTools],
  ] as const) {
    const result = await (await f.rpc(access.token)(list)).json();
    expect(result.result.tools.map((tool: { name: string }) => tool.name).sort()).toEqual(allowed);
    const restricted: [string, object][] = [
      ["akte_lesen", { id }],
      ["akten_lesen", {}],
      ["akte_angaben_aendern", { id, version: 1, name: "Neuer Testname" }],
      ["akte_notiz_anhaengen", { id, note: "Zusatz" }],
      ["pflichten_lesen", { akteId: id }],
      ["pflicht_anlegen", { akteId: id }],
      ["ausgaben_lesen", {}],
      ["zuordnung_vorschlagen", { akteId: id }],
      ["bericht_lesen", { pflichtId: id }],
      ["bericht_text_schreiben", { pflichtId: id }],
      ["bericht_anschreiben_aendern", { pflichtId: id }],
      ["bericht_frage_stellen", { pflichtId: id }],
    ];
    const unavailable: [string, object][] = [
      ["akte_anlegen", { ...funding, notes: "", status: "entwurf" }],
      ["akte_status_aendern", { id, version: 1, status: "verworfen", reason: "Test" }],
      ["treffer_status_aendern", { id, version: 1, status: "verfolgt" }],
      ["freigeben", { id }],
      ["absenden", { id }],
      ["pflicht_erfuellen", { id }],
      ["zuordnung_bestaetigen", { id }],
      ["ausgabe_begruenden", { id }],
      ["bericht_abweichung_erklaeren", { id }],
      ["bericht_freigeben", { id }],
      ["bericht_absenden", { id }],
    ];
    const forbidden = [...restricted.filter(([name]) => !allowed.includes(name)), ...unavailable];
    for (const [name, args] of forbidden) {
      const result = await (await f.call(access.token, name, args)).json();
      expect(Boolean(result.error || result.result?.isError), name).toBe(true);
    }
  }
  expect(f.snapshot()).toEqual(before);
});

it("requires a session on every nonpublic API route registered in the app", async () => {
  const f = await configured();
  for (const right of ["suche", "schreiben"] as const) {
    const { token } = await f.issue(right);
    const routes = f.app.routes.filter(
      ({ path, method }) => path.startsWith("/api/") && !publicRoutes.has(`${method} ${path}`),
    );
    expect(routes.map(({ method, path }) => `${method} ${path}`)).toEqual(
      expect.arrayContaining([
        "POST /api/treffer/:id/status",
        "POST /api/akten/:id/status",
        "POST /api/zugaenge",
        "GET /api/zugaenge",
        "DELETE /api/zugaenge/:id",
        "POST /api/auth/sign-out",
        "GET /api/auth/passkey/list-user-passkeys",
      ]),
    );
    const mixed = await f.app.request("/api/zugaenge", {
      headers: { cookie: f.cookie, authorization: `Bearer ${token}` },
    });
    expect(mixed.status).toBe(401);
    for (const { path, method } of routes) {
      const concrete = path.replace(/:[\w]+\??|\*/g, "example");
      const response = await f.app.request(concrete, {
        method: method === "ALL" ? "GET" : method,
        headers: { origin: "http://localhost:8210", authorization: `Bearer ${token}` },
      });
      expect(response.status, `${method} ${path}`).toBe(401);
    }
  }
});

it("rejects sessions, unknown, expired, revoked and removed-person tokens with the same response", async () => {
  const f = await configured();
  const expired = await f.issue("suche");
  f.time.now = expired.expiresAt;
  const revoked = await f.issue("suche");
  const invitation = await (await f.api("/invitations", "POST")).json();
  const person = { ...f.setup, name: "Testperson Beta", email: "beta@example.invalid" };
  expect(
    (await f.api("/invitations/accept", "POST", { ...person, token: invitation.token })).status,
  ).toBe(201);
  const signIn = await f.api("/auth/sign-in/email", "POST", person);
  const otherCookie = signIn.headers
    .getSetCookie()
    .map((entry) => entry.split(";")[0])
    .join("; ");
  const removed = await f.issue("schreiben", otherCookie);
  const { id } = await (await f.api("/session", "GET", undefined, otherCookie)).json();
  const listing = await (await f.api("/zugaenge")).json();
  expect(listing.rows).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ id: removed.id, personName: person.name, expired: false }),
      expect.objectContaining({ id: expired.id, expired: true }),
    ]),
  );
  expect(JSON.stringify(listing)).not.toContain(removed.token);
  expect(JSON.stringify(listing)).not.toContain("hash");
  expect(removed.token).toMatch(/^zw_[A-Za-z0-9_-]{43}$/);
  expect(expired.expiresAt).toBe(Date.UTC(2027, 11, 31, 23, 30));
  expect(removed.expiresAt).toBe(Date.UTC(2028, 11, 31, 23, 30));
  const stored = f.sqlite
    .query("SELECT hash, display FROM mcp_access WHERE id = ?")
    .get(removed.id);
  expect(stored).toMatchObject({
    hash: expect.stringMatching(/^[a-f0-9]{64}$/),
    display: removed.token.slice(0, 7),
  });
  expect(JSON.stringify(stored)).not.toContain(removed.token);
  expect((await f.api(`/zugaenge/${revoked.id}`, "DELETE", undefined, otherCookie)).status).toBe(
    204,
  );
  expect((await f.api(`/members/${id}`, "DELETE")).status).toBe(204);
  expect(
    f.sqlite.query("SELECT id FROM mcp_access WHERE id IN (?, ?)").all(revoked.id, removed.id),
  ).toEqual([]);
  expect(
    f.sqlite.query("SELECT action FROM protokoll WHERE subject = ? ORDER BY rowid").all(revoked.id),
  ).toEqual([{ action: "access_created" }, { action: "access_revoked" }]);
  for (const response of await Promise.all([
    f.rpc(undefined, f.cookie)(list),
    ...[expired.token, revoked.token, removed.token, "zw_unknown"].map((token) =>
      f.rpc(token)(list),
    ),
  ])) {
    expect(response.status).toBe(401);
    expect(response.headers.get("WWW-Authenticate")).toBe("Bearer");
    expect(await response.json()).toEqual({ error: "unauthorized" });
  }
});

it("rejects foreign origins, batches and excessive bodies and limits each token separately", async () => {
  const f = await configured();
  const { token } = await f.issue("suche");
  const accepted = f.rpc(token, undefined, { origin: "http://localhost:8210" });
  expect((await f.rpc(token, undefined, { origin: "https://foreign.invalid" })(list)).status).toBe(
    403,
  );
  expect((await accepted([list])).status).toBe(400);
  // Written out, so that a changed limit shows up here.
  const limit = 4 * 1024 * 1024;
  expect((await accepted(JSON.stringify(list).padEnd(limit))).status).toBe(200);
  expect((await accepted(" ".repeat(limit + 1))).status).toBe(413);
  const bytes = new Uint8Array(limit + 1);
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(bytes.subarray(0, limit));
      controller.enqueue(bytes.subarray(limit));
      controller.close();
    },
  });
  const streamed = await f.app.request("/mcp", {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-length": "10" },
    body,
  });
  expect(streamed.status).toBe(413);
  expect(
    (await f.rpc(token, undefined, { "content-length": String(limit + 1) })(list)).status,
  ).toBe(413);

  const other = await f.issue("suche");
  const limited = await f.issue("suche");
  for (const _ of Array.from({ length: 120 })) {
    expect((await f.rpc(limited.token)(list)).status).toBe(200);
  }
  expect((await f.rpc(limited.token)(list)).status).toBe(429);
  expect((await f.rpc(other.token)(list)).status).toBe(200);
  f.time.now += 60_000;
  expect((await f.rpc(limited.token)(list)).status).toBe(200);
  const { rows } = await (await f.api("/zugaenge")).json();
  expect(rows.find((row: { id: string }) => row.id === limited.id).lastUsedAt).toBe(f.time.now);
});

it("withholds case matches and case identifiers from search and forbids duplicate overrides", async () => {
  const f = await configured();
  const id = await f.makeCase();
  const search = await f.issue("suche");
  const write = await f.issue("schreiben");
  const before = f.snapshot();
  const hidden = await f.tool(search.token, "treffer_anlegen", funding);
  expect(hidden).toMatchObject({
    isError: true,
    structuredContent: { error: "duplicate", matches: [] },
  });
  for (const secret of [id, funding.name, funding.sourceUrl, "akten"]) {
    expect(JSON.stringify(hidden)).not.toContain(secret);
  }
  expect(await f.tool(write.token, "treffer_anlegen", funding)).toMatchObject({
    isError: true,
    structuredContent: { matches: [{ id, group: "akten" }] },
  });
  const newLead = {
    ...funding,
    name: "Zweiter Fonds",
    sourceUrl: "https://example.invalid/zweiter",
  };
  for (const rejected of [
    { ...funding, confirmDuplicate: true },
    { ...newLead, status: "verfolgt" },
  ]) {
    expect(await f.tool(search.token, "treffer_anlegen", rejected)).toMatchObject({
      isError: true,
    });
  }
  expect(f.snapshot()).toEqual(before);

  const result = await f.tool(search.token, "treffer_anlegen", newLead);
  const leadId = result.structuredContent.row.id;
  expect(await f.tool(search.token, "treffer_anlegen", newLead)).toMatchObject({
    isError: true,
    structuredContent: { matches: [{ id: leadId, group: "treffer" }] },
  });
  const followed = await (
    await f.api(`/treffer/${leadId}/akten`, "POST", {
      version: 1,
      ideaId: null,
      deadlineState: "bekannt",
      deadline: funding.deadline,
    })
  ).json();
  const visible = await f.tool(search.token, "treffer_lesen", { status: "verfolgt" });
  expect(visible.structuredContent.rows).toMatchObject([{ id: leadId, status: "verfolgt" }]);
  expect(JSON.stringify(visible)).not.toContain(followed.akteId);
});

it("validates partial edits and versions, appends notes and rolls writes back if protocol logging fails", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const f = await configured();
  const id = await f.makeCase();
  const { token } = await f.issue("schreiben");
  const edit = (args: object) => f.tool(token, "akte_angaben_aendern", { id, version: 1, ...args });
  const before = f.snapshot();
  for (const bad of [
    { version: 2, name: "Veraltet" },
    { deadline: "2027-02-01" },
    { deadline: null, deadlineState: "unklar", sourceUrl: null, checkedAt: null },
    { amountFromCents: 1 },
    { status: "bewilligt", name: "Anderer Name" },
    { notes: "Überschreiben", name: "Anderer Name" },
  ]) {
    expect(await edit(bad)).toMatchObject({ isError: true });
  }
  expect(f.snapshot()).toEqual(before);
  expect(
    await edit({
      rationale: null,
      deadline: "2027-02-01",
      sourceUrl: funding.sourceUrl,
      checkedAt: funding.checkedAt,
    }),
  ).toMatchObject({
    structuredContent: {
      row: {
        name: funding.name,
        rationale: null,
        deadline: "2027-02-01",
        notes: "Vorhandene Notiz",
        version: 2,
      },
    },
  });
  const append = (note: string) => f.tool(token, "akte_notiz_anhaengen", { id, note });
  expect(await append("Neue Testnotiz")).toMatchObject({
    structuredContent: {
      row: { notes: "Vorhandene Notiz\n\n2027-01-01 · Testzugang\nNeue Testnotiz", version: 3 },
    },
  });
  const parallel = await Promise.all([append("Absatz eins"), append("Absatz zwei")]);
  expect(parallel.map((result) => result.structuredContent.row.version).sort()).toEqual([4, 5]);
  const read = await f.tool(token, "akte_lesen", { id });
  expect(read.structuredContent.row.notes).toContain("Absatz eins");
  expect(read.structuredContent.row.notes).toContain("Absatz zwei");
  const cases = await f.tool(token, "akten_lesen", { status: "entwurf" });
  expect(cases.structuredContent.rows).toMatchObject([{ id, version: 5 }]);
  expect(
    (await f.tool(token, "akten_lesen", { status: "bewilligt" })).structuredContent.rows,
  ).toEqual([]);
  const after = f.snapshot();
  expect(await append("a".repeat(2500))).toMatchObject({
    isError: true,
    structuredContent: { error: "note_too_long" },
  });
  expect(await edit({ name: "Veraltet" })).toMatchObject({
    isError: true,
    structuredContent: { error: "stale_version" },
  });
  const detail = await (await f.api(`/akten/${id}`)).json();
  expect(detail.history.slice(2, 4)).toMatchObject([
    { actorName: f.setup.name, details: { accessName: "Testzugang", notesChanged: true } },
    { actorName: f.setup.name, details: { accessName: "Testzugang", fieldsChanged: true } },
  ]);
  expect(JSON.stringify(detail.history)).not.toContain("Neue Testnotiz");
  f.sqlite.run(
    "CREATE TRIGGER fail_log BEFORE INSERT ON protokoll BEGIN SELECT RAISE(ABORT, 'private test data'); END",
  );
  expect(await append("Wird zurückgesetzt")).toMatchObject({
    isError: true,
    content: [{ type: "text", text: "Internal error" }],
  });
  expect(await edit({ version: 5, name: "Wird zurückgesetzt" })).toMatchObject({
    isError: true,
    content: [{ type: "text", text: "Internal error" }],
  });
  expect(
    await f.tool(token, "treffer_anlegen", {
      ...funding,
      name: "Anderer Fonds",
      sourceUrl: "https://example.invalid/anders",
    }),
  ).toMatchObject({ isError: true, content: [{ type: "text", text: "Internal error" }] });
  expect(f.snapshot()).toEqual(after);
});
