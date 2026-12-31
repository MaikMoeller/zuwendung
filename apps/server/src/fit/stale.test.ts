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
  return { ...f, leadId: lead, conditionId: condition.id, one, propose };
};

it("never confirms a rating proposal an old tab has not seen", async () => {
  const f = await setUp();
  const propose = async (reason: string) => {
    const args = { conditionId: f.conditionId, ideaId: null, rating: "erfuellt", reason };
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
