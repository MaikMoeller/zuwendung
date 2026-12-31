import { expect, it } from "vitest";
import { fitFixture, read } from "./test-fixture.ts";

const setUp = async () => {
  const f = await fitFixture();
  const lead = await f.lead();
  const condition = await f.condition(lead, "verein");
  const { token } = await f.issue("schreiben");
  const propose = async (name: string, args: object) =>
    (await f.tool(token, name, { trefferId: lead, ...args })).structuredContent;
  const one = `/treffer/${lead}/bedingungen/${condition.id}`;
  return { ...f, token, leadId: lead, conditionId: condition.id, one, propose };
};

it("never confirms a rating proposal an old tab has not seen", async () => {
  const f = await setUp();
  const propose = async (reason: string) => {
    const subjectStamp = await f.stamp(f.token, null);
    const read = { conditionId: f.conditionId, conditionVersion: 1, ideaId: null, subjectStamp };
    const args = { ...read, rating: "erfuellt", reason };
    return (await f.propose("bewertung_vorschlagen", args)).assessment;
  };
  const confirm = (proposal: { id: string; version: number }, status = 200) => {
    const body = { ideaId: null, id: proposal.id, version: proposal.version };
    return read(f.api(`${f.one}/bewertung/bestaetigen`, "POST", body), status);
  };
  const seen = await propose("Erster Vorschlag");
  await confirm(seen);
  const unseen = await propose("Zweiter Vorschlag");
  expect(unseen.version).toBe(seen.version);
  await confirm(seen, 409);
  await confirm(unseen);
});

it("never confirms a priority proposal an old tab has not seen", async () => {
  const f = await setUp();
  const propose = async (reason: string) =>
    (await f.propose("prioritaet_vorschlagen", { priority: "hoch", reason })).priority;
  const confirm = (proposal: { id: string; version: number }, status = 200) => {
    const body = { id: proposal.id, version: proposal.version };
    return read(f.api(`/treffer/${f.leadId}/prioritaet/bestaetigen`, "POST", body), status);
  };
  const seen = await propose("Erster Vorschlag");
  await confirm(seen);
  const unseen = await propose("Zweiter Vorschlag");
  expect(unseen.version).toBe(seen.version);
  await confirm(seen, 409);
  await confirm(unseen);
});

it("refuses a rating of contents that have changed since they were read", async () => {
  const f = await setUp();
  const project = await f.condition(f.leadId, "projekt");
  const idea = await f.linked(f.leadId);
  const seen = await f.passung(f.leadId);
  const rate = (conditionId: string, ideaId: string | null, body: object, status = 200) =>
    read(
      f.api(`/treffer/${f.leadId}/bedingungen/${conditionId}/bewertung`, "PUT", {
        version: null,
        ideaId,
        rating: "erfuellt",
        reason: "Gelesen",
        ...body,
      }),
      status,
    );
  const club = { conditionVersion: 1, subjectVersion: seen.profileVersion };
  const projectRead = { conditionVersion: 1, subjectVersion: seen.ideas[0].subjectVersion };
  await rate(f.conditionId, null, {}, 400);

  await read(f.api("/profil/felder/sitz", "PUT", { version: 1, text: "Neuer Sitz" }));
  await rate(f.conditionId, null, club, 409);
  const {
    id: _id,
    released: _released,
    version,
    contentVersion: _content,
    archivedAt: _at,
    ...own
  } = idea;
  const change = { ...own, version, title: "Neuer Titel" };
  await read(f.api(`/ideen/${idea.id}`, "PUT", change));
  await rate(project.id, idea.id, projectRead, 409);
  const now = await f.passung(f.leadId);
  await rate(project.id, idea.id, { ...projectRead, subjectVersion: now.ideas[0].subjectVersion });
  const update = { version: 1, text: "Neue Regel", source: "Abschnitt 9" };
  await read(f.api(f.one, "PUT", update));
  await rate(f.conditionId, null, { ...club, subjectVersion: now.profileVersion }, 409);
  await rate(f.conditionId, null, { conditionVersion: 2, subjectVersion: now.profileVersion });
});

it("refuses an assistant's rating of contents that have changed since it read them", async () => {
  const f = await setUp();
  const project = await f.condition(f.leadId, "projekt");
  const idea = await f.linked(f.leadId);
  const rate = (conditionId: string, ideaId: string | null, seen: object) =>
    f.propose("bewertung_vorschlagen", {
      conditionId,
      ideaId,
      rating: "erfuellt",
      reason: "Gelesen",
      ...seen,
    });
  const { conditions } = await f.propose("passung_lesen", {});
  expect(conditions[0]).toMatchObject({ contentVersion: 1 });
  const club = { conditionVersion: 1, subjectStamp: await f.stamp(f.token, null) };
  const own = { conditionVersion: 1, subjectStamp: await f.stamp(f.token, idea.id) };
  const stale = { error: "stale_version" };

  await read(f.api("/profil/felder/sitz", "PUT", { version: 1, text: "Neuer Sitz" }));
  expect(await rate(f.conditionId, null, club)).toMatchObject(stale);
  f.sqlite.run("UPDATE idea SET goal = 'Neues Ziel' WHERE id = ?", [idea.id]);
  expect(await rate(project.id, idea.id, own)).toMatchObject(stale);
  const update = { version: 1, text: "Neue Regel", source: "Abschnitt 9" };
  await read(f.api(f.one, "PUT", update));
  const now = { ...club, subjectStamp: await f.stamp(f.token, null) };
  expect(await rate(f.conditionId, null, now)).toMatchObject(stale);
  expect(f.sqlite.query("SELECT * FROM assessment").all()).toEqual([]);

  const fresh = await rate(f.conditionId, null, { ...now, conditionVersion: 2 });
  expect(fresh.assessment).toMatchObject({ state: "vorschlag" });
  const again = { ...own, subjectStamp: await f.stamp(f.token, idea.id) };
  expect((await rate(project.id, idea.id, again)).assessment).toMatchObject({ state: "vorschlag" });
});

it("does not link an idea when it refuses the rating of a changed condition", async () => {
  const f = await setUp();
  const project = await f.condition(f.leadId, "projekt");
  const idea = await f.idea();
  const subjectStamp = await f.stamp(f.token, idea.id);
  const update = { version: 1, text: "Neue Regel", source: "Abschnitt 9" };
  await read(f.api(`/treffer/${f.leadId}/bedingungen/${project.id}`, "PUT", update));
  const stored = () =>
    ["treffer", "treffer_idea", "assessment", "protokoll"].map((table) =>
      f.sqlite.query(`SELECT * FROM ${table}`).all(),
    );
  const before = stored();
  const rate = (conditionVersion: number) =>
    f.propose("bewertung_vorschlagen", {
      conditionId: project.id,
      conditionVersion,
      ideaId: idea.id,
      subjectStamp,
      rating: "erfuellt",
      reason: "Gelesen",
    });
  expect(await rate(1)).toMatchObject({ error: "stale_version" });
  expect(stored()).toEqual(before);
  expect((await f.passung(f.leadId)).ideas).toEqual([]);

  expect((await rate(2)).assessment).toMatchObject({ state: "vorschlag" });
  expect((await f.passung(f.leadId)).ideas).toHaveLength(1);
});

it("does not let a registration overwrite statute purposes changed meanwhile", async () => {
  const f = await setUp();
  await read(f.api("/profil/satzung-beschlossen", "PUT", { version: 1, text: "Beschlossen" }));
  const seen = { version: 2, purposesVersion: 1, date: "2026-12-30" };
  const changed = { version: 1, text: "Inzwischen geändert" };
  await read(f.api("/profil/felder/satzungszwecke", "PUT", changed));
  const register = (body: object, status = 200) =>
    read(f.api("/profil/satzung-beschlossen/eingetragen", "POST", body), status);
  await register(seen, 409);
  const profile = await read(f.api("/profil"));
  expect(profile.pendingPurposes.text).toBe("Beschlossen");
  await register({ ...seen, purposesVersion: 2 });
});
