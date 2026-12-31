import { expect, it } from "vitest";
import { fitService } from "./conditions.ts";
import { releasedIdeas } from "./ideas.ts";
import { releasedProfile } from "./profile.ts";
import { programService } from "./program.ts";
import { at, fitFixture, read } from "./test-fixture.ts";

it("stores everything written with an access name as a proposal beside the confirmed one", async () => {
  const f = await fitFixture();
  const lead = await f.lead();
  const service = fitService(f.db, at);
  const rule = { kind: "verein" as const, text: "Nur Vereine", source: "Abschnitt 1" };
  const proposed = service.conditions.create(f.userId, lead, rule, "Testzugang");
  expect(proposed).toMatchObject({ condition: { state: "vorschlag" } });
  const condition = await f.condition(lead, "verein");
  const seen = { ideaId: null, conditionVersion: condition.contentVersion };
  const own = { ...seen, rating: "erfuellt" as const, reason: "Selbst", version: null };
  service.assessments.assess(f.userId, lead, condition.id, own);
  const other = { ...own, rating: "nicht_erfuellt" as const, reason: "Vorschlag" };
  service.assessments.assess(f.userId, lead, condition.id, other, "Testzugang");
  const view = await f.passung(lead);
  expect(view.counts).toMatchObject({ erfuellt: 1, ausschluss: 0, vorschlaege: 2 });
  const priority = { priority: "hoch" as const, reason: "Passt", version: null };
  service.priorities.set(f.userId, lead, priority, "Testzugang");
  expect((await f.passung(lead)).priority).toBeNull();
  const { id } = (await f.passung(lead)).priorityProposal;
  await read(f.api(`/treffer/${lead}/prioritaet/bestaetigen`, "POST", { id, version: 1 }));
  expect(await f.passung(lead)).toMatchObject({
    priority: { priority: "hoch" },
    priorityProposal: null,
  });
  const duty = {
    kind: "sonstiges" as const,
    title: "Kurzbericht",
    timing: "Ende",
    source: "Abschnitt 2",
    requirements: "",
    includeReceipts: false,
  };
  const { duties } = programService(f.db, at);
  expect(duties.create(f.userId, lead, duty, "Testzugang")).toMatchObject({
    obligation: { state: "vorschlag" },
  });
});

it("loads only released fields of profile and ideas", async () => {
  const f = await fitFixture();
  const created = await f.idea("Interne Idee");
  const hidden = await f.idea("Noch geheim");
  const update = {
    version: 1,
    title: "Offene Idee",
    problem: "Intern",
    goal: "Sichtbar",
    audience: "",
    measures: "",
    location: "",
    period: "",
    purposes: "",
    totalCostCents: null,
    fundingNeedCents: null,
  };
  await read(f.api(`/ideen/${created.id}`, "PUT", update));
  const release = { version: 2, released: true, field: "goal" };
  await read(f.api(`/ideen/${created.id}/freigabe`, "PUT", release));
  expect(releasedIdeas(f.db)).toEqual([{ id: created.id, goal: "Sichtbar" }]);
  await read(f.api("/profil/felder/taetigkeiten", "PUT", { version: 1, text: "Intern" }));
  expect(releasedProfile(f.db)).toEqual([]);
  await read(f.api(`/ideen/${created.id}`, "PUT", { ...update, version: 3, goal: "Neu" }));
  expect(releasedIdeas(f.db)).toEqual([]);
  expect(hidden.id).not.toBe(created.id);
});
