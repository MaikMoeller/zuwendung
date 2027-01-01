import { expect, it } from "vitest";
import { fitFixture, read } from "./fit/test-fixture.ts";
import { funding, list } from "./mcp-test-fixture.ts";

type Fixture = Awaited<ReturnType<typeof fitFixture>>;

/** Internal texts, none of them may ever reach the search. */
const markers = {
  profile: "GEHEIM-PROFIL",
  pending: "GEHEIM-SATZUNG",
  proof: "GEHEIM-NACHWEIS",
  idea: "GEHEIM-IDEE",
  hidden: "GEHEIM-ENTWURF",
  contact: "GEHEIM-KONTAKT",
  note: "GEHEIM-AKTE",
  rating: "GEHEIM-BEWERTUNG",
  priority: "GEHEIM-PRIO",
};

const prepare = async () => {
  const f = await fitFixture();
  await read(f.api("/profil/felder/sitz", "PUT", { version: 1, text: markers.profile }));
  await read(f.api("/profil/felder/rechtsform", "PUT", { version: 1, text: "Verein" }));
  const release = { version: 2, released: true };
  await read(f.api("/profil/felder/rechtsform/freigabe", "PUT", release));
  await read(f.api("/profil/satzung-beschlossen", "PUT", { version: 1, text: markers.pending }));
  f.sqlite.run(
    "INSERT INTO application_file (id, name, type, content) VALUES ('proof', ?, 'application/pdf', x'00')",
    [markers.proof],
  );
  await read(f.api("/profil/nachweise/proof", "PUT"));

  const open = await f.idea("Sternwarte");
  await read(
    f.api(`/ideen/${open.id}/freigabe`, "PUT", { version: 1, field: "title", released: true }),
  );
  f.sqlite.run("UPDATE idea SET problem = ? WHERE id = ?", [markers.idea, open.id]);
  const hidden = await f.idea(markers.hidden);

  const lead = await f.lead({ name: "Offener Fonds" });
  const condition = await f.condition(lead, "verein", "Gemeinnützig");
  await read(
    f.api(`/treffer/${lead}/bedingungen/${condition.id}/bewertung`, "PUT", {
      ...(await f.seen(lead, condition.id, null)),
      version: null,
      ideaId: null,
      rating: "erfuellt",
      reason: markers.rating,
    }),
  );
  const priority = { version: null, priority: "hoch", reason: markers.priority };
  await read(f.api(`/treffer/${lead}/prioritaet`, "PUT", priority));
  const { giverId } = f.sqlite
    .query("SELECT giver_id AS giverId FROM treffer WHERE id = ?")
    .get(lead) as { giverId: string };
  f.sqlite.run("UPDATE giver SET focus = ?, contacts = ? WHERE id = ?", [
    markers.contact,
    JSON.stringify([{ date: "2026-12-01", who: markers.contact, what: markers.contact }]),
    giverId,
  ]);
  const manual = { ...funding, name: markers.note, notes: markers.note, status: "entwurf" };
  const external = { ...manual, sourceUrl: "https://example.invalid/intern" };
  const akte = (await read(f.api("/akten", "POST", external), 201)).row;
  const search = await f.issue("suche");
  const write = await f.issue("schreiben");
  return { ...f, leadId: lead, open, hidden, rule: condition, akte, giverId, search, write };
};

const newLead = { ...funding, name: "Neuer Fonds", sourceUrl: "https://example.invalid/neu" };
const parts = (ideaId: string, subjectStamp = "0") => ({
  ...newLead,
  fundingRate: 80,
  conditions: [
    {
      kind: "projekt",
      text: "Nur Bildung",
      source: "Abschnitt 2",
      assessments: [{ ideaId, subjectStamp, rating: "erfuellt", reason: "Passt" }],
    },
  ],
  documents: [{ name: "Satzung", source: "Abschnitt 3" }],
  duties: [
    {
      kind: "verwendungsnachweis",
      title: "Nachweis",
      timing: "Nach Ende",
      source: "Abschnitt 4",
      requirements: "",
      includeReceipts: false,
    },
  ],
});

const tables = (f: Fixture) =>
  ["treffer", "condition", "assessment", "treffer_idea", "program_document", "protokoll"].map(
    (table) => f.sqlite.query(`SELECT * FROM ${table}`).all(),
  );

const clean = (f: Awaited<ReturnType<typeof prepare>>, answer: unknown) => {
  const text = JSON.stringify(answer);
  for (const secret of [...Object.values(markers), f.akte.id, f.giverId, f.hidden.id, "giverId"])
    expect(text).not.toContain(secret);
};

it("never tells the search anything internal, also not in errors and duplicates", async () => {
  const f = await prepare();
  const call = (name: string, args?: object) => f.tool(f.search.token, name, args);
  const stamp = expect.any(String);
  const profile = await call("profil_lesen");
  expect(profile.structuredContent).toEqual({
    stamp,
    fields: [{ field: "rechtsform", text: "Verein" }],
  });
  const ideas = await call("ideen_lesen");
  expect(ideas.structuredContent).toEqual({
    rows: [{ id: f.open.id, stamp, title: "Sternwarte" }],
  });
  const listed = await call("treffer_lesen");
  const [row] = listed.structuredContent.rows;
  expect(row.conditions).toEqual([
    {
      id: f.rule.id,
      contentVersion: 1,
      kind: "verein",
      text: "Gemeinnützig",
      source: "Richtlinie Abschnitt 1",
      state: "bestaetigt",
    },
  ]);
  for (const key of ["giverId", "assessments", "priority", "ideas", "akten"])
    expect(row).not.toHaveProperty(key);
  const seen = await f.stamp(f.search.token, f.open.id);
  const answers = [
    profile,
    ideas,
    listed,
    await call("treffer_anlegen", { ...funding, name: "Offener Fonds" }),
    await call("treffer_anlegen", { ...newLead, documents: [{ name: "A", fileId: "proof" }] }),
    await call("treffer_anlegen", parts("unknown")),
    await call("treffer_anlegen", parts(f.open.id, seen)),
    await call("treffer_anlegen", parts(f.open.id, seen)),
    await call("treffer_lesen"),
  ];
  for (const answer of answers) clean(f, answer);
  const created = answers[6].structuredContent.row;
  expect(created).toMatchObject({ fundingRate: 80, conditions: [{ state: "vorschlag" }] });
  expect(JSON.stringify(created)).not.toContain("Passt");
  expect(JSON.stringify(answers[8])).not.toContain(f.open.id);
});

it("writes a new programme with all its parts or nothing and only as proposals", async () => {
  const f = await prepare();
  const call = (args: object) => f.tool(f.search.token, "treffer_anlegen", args);
  const before = tables(f);
  const refusals = await Promise.all(["unknown", f.hidden.id].map((ideaId) => call(parts(ideaId))));
  expect(refusals[0].structuredContent).toMatchObject({ error: "not_found" });
  expect(refusals[1]).toEqual(refusals[0]);
  await read(f.api(`/ideen/${f.open.id}/archivieren`, "POST", { version: 2, archived: true }));
  const archived = tables(f);
  expect(await call(parts(f.open.id))).toEqual(refusals[0]);
  expect(tables(f)).toEqual(archived);
  expect(archived.slice(0, 5)).toEqual(before.slice(0, 5));
  await read(f.api(`/ideen/${f.open.id}/archivieren`, "POST", { version: 3, archived: false }));
  const seen = await f.stamp(f.search.token, f.open.id);
  // What the search cannot see does not concern it, a released text it has not read does.
  f.sqlite.run("UPDATE idea SET goal = 'Intern' WHERE id = ?", [f.open.id]);
  expect(await f.stamp(f.search.token, f.open.id)).toBe(seen);
  f.sqlite.run("UPDATE idea SET title = 'Neue Sternwarte' WHERE id = ?", [f.open.id]);
  const unread = tables(f);
  expect((await call(parts(f.open.id, seen))).structuredContent).toMatchObject({
    error: "stale_version",
  });
  expect(tables(f)).toEqual(unread);
  const current = await f.stamp(f.search.token, f.open.id);
  const { id } = (await call(parts(f.open.id, current))).structuredContent.row;
  const fit = await f.passung(id);
  expect(fit.ideas).toMatchObject([{ id: f.open.id }]);
  expect(fit.conditions[0]).toMatchObject({
    state: "vorschlag",
    accessName: "Testzugang",
    assessments: [{ state: "vorschlag" }],
  });
  expect(fit.documents).toMatchObject([{ fileId: null, status: "fehlt" }]);
  expect(fit.obligations).toMatchObject([{ state: "vorschlag" }]);
});

it("lets the writing right propose without touching confirmed entries", async () => {
  const f = await prepare();
  const call = async (name: string, args: object = {}) =>
    (await f.tool(f.write.token, name, args)).structuredContent;
  const trefferId = f.leadId;
  const profile = await call("profil_lesen");
  expect(JSON.stringify(profile)).toContain(markers.profile);
  expect(JSON.stringify(profile)).not.toContain(markers.proof);
  expect(JSON.stringify(await call("ideen_lesen"))).toContain(markers.hidden);
  const change = { trefferId, conditionId: f.rule.id, version: 1, text: "Neu", source: "S" };
  expect(await call("bedingung_vorschlagen", change)).toMatchObject({ error: "confirmed" });
  const fresh = { trefferId, kind: "projekt", text: "Jugend", source: "Abschnitt 5" };
  const { condition } = await call("bedingung_vorschlagen", fresh);
  expect(condition).toMatchObject({ state: "vorschlag", accessName: "Testzugang" });
  const edit = { ...change, conditionId: condition.id };
  expect((await call("bedingung_vorschlagen", edit)).condition).toMatchObject({ text: "Neu" });
  const rating = {
    trefferId,
    conditionId: condition.id,
    conditionVersion: 2,
    subjectStamp: await f.stamp(f.write.token, f.hidden.id),
    rating: "unklar",
    reason: "Offen",
  };
  expect(await call("bewertung_vorschlagen", { ...rating, ideaId: "unknown" })).toMatchObject({
    error: "not_found",
  });
  const proposed = await call("bewertung_vorschlagen", { ...rating, ideaId: f.hidden.id });
  expect(proposed.assessment).toMatchObject({ state: "vorschlag" });
  const priority = { trefferId, priority: "niedrig", reason: "Aufwand" };
  expect((await call("prioritaet_vorschlagen", priority)).priority.state).toBe("vorschlag");
  const fit = await call("passung_lesen", { trefferId });
  expect(fit.priority).toMatchObject({ priority: "hoch" });
  for (const secret of ["fileId", "fileName", markers.proof, "authorName", "giverId"])
    expect(JSON.stringify(fit)).not.toContain(secret);
  const caseRead = await call("akte_lesen", { id: f.akte.id });
  expect(caseRead.row).not.toHaveProperty("giverId");
  expect(caseRead.row).not.toHaveProperty("ideaId");
});

it("tells nothing about the state of a linked proof", async () => {
  const f = await prepare();
  f.sqlite.run("UPDATE application_file SET valid_until = '2020-01-01' WHERE id = 'proof'");
  f.sqlite.run(
    "INSERT INTO application_file (id, name, type, content, valid_until) VALUES ('plain', 'Satzung', 'application/pdf', x'01', '2020-01-01')",
  );
  for (const fileId of ["proof", "plain"]) {
    const body = { name: `Unterlage ${fileId === "proof" ? "A" : "B"}`, source: "S", fileId };
    await read(f.api(`/treffer/${f.leadId}/unterlagen`, "POST", body), 201);
  }
  const args = { trefferId: f.leadId };
  const { documents } = (await f.tool(f.write.token, "passung_lesen", args)).structuredContent;
  expect(documents).toEqual([
    { name: "Unterlage A", source: "S", status: null },
    { name: "Unterlage B", source: "S", status: "abgelaufen" },
  ]);
});

it("offers no tool for contacts, proofs, release, confirmation, pursuit or matching", async () => {
  const f = await prepare();
  const { result } = await (await f.rpc(f.write.token)(list)).json();
  const names = result.tools.map((tool: { name: string }) => tool.name).join(" ");
  expect(names).not.toMatch(
    /kontakt|nachweis_|freigeb|bestaetig|verfolg|zusammen|abgleich|erwartet/,
  );
  for (const path of ["/akten/a/passung", "/akten/a/erwartete-pflichten"])
    expect(
      (
        await f.app.request(`/api${path}`, {
          headers: { authorization: `Bearer ${f.write.token}` },
        })
      ).status,
    ).toBe(401);
});
