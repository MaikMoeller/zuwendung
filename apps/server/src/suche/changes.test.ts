import { expect, it } from "vitest";
import { read } from "../fit/test-fixture.ts";
import { funding } from "../mcp-test-fixture.ts";
import { deadline, searchFixture } from "./test-fixture.ts";

it("keeps a changed deadline as a proposal until a person accepts it", async () => {
  const f = await searchFixture();
  const id = await f.lead();
  const akteId = await f.pursue(id);
  const { change } = await f.propose(id, deadline("2027-03-01"));
  expect(change.old).toMatchObject({ deadline: "2027-01-03" });
  const before = await f.program(id);
  expect(before.row.deadline).toBe("2027-01-03");
  expect(before.changes).toMatchObject([
    {
      id: change.id,
      group: "frist",
      new: { deadline: "2027-03-01" },
      outdated: false,
      cases: [{ id: akteId, deadline: "2027-01-03" }],
    },
  ]);
  const accepted = await f.accept(change.id);
  expect(accepted.row).toMatchObject({ deadline: "2027-03-01", checkedAt: "2027-01-01" });
  expect(accepted.cases).toMatchObject([{ id: akteId }]);
  // The case is a decision of its own.
  const kept = f.sqlite.query("SELECT deadline FROM akte WHERE id = ?").values(akteId);
  expect(kept).toEqual([["2027-01-03"]]);
  expect(await f.accept(change.id, 409)).toEqual({ error: "stale_version" });
  expect((await f.overview()).changes).toEqual([]);
  const actions = f.sqlite.query("SELECT action FROM protokoll").values().flat();
  expect(actions).toEqual(expect.arrayContaining(["aenderung_proposed", "aenderung_accepted"]));
});

it("refuses to accept a proposal whose old value is no longer true", async () => {
  const f = await searchFixture();
  const id = await f.lead();
  const { change } = await f.propose(id, deadline("2027-03-01"));
  f.sqlite.run("UPDATE treffer SET deadline = '2027-02-02' WHERE id = ?", [id]);
  expect((await f.overview()).changes).toMatchObject([{ outdated: true }]);
  expect(await f.accept(change.id, 409)).toEqual({ error: "stale_version" });
  expect((await f.program(id)).row.deadline).toBe("2027-02-02");
});

it("replaces an open proposal and does not take a rejected value again", async () => {
  const f = await searchFixture();
  const id = await f.lead();
  const first = (await f.propose(id, deadline("2027-03-01"))).change;
  // The same finding again stays the same proposal, so nobody is told twice.
  expect((await f.propose(id, deadline("2027-03-01"))).change.id).toBe(first.id);
  const second = (await f.propose(id, deadline("2027-04-01"))).change;
  expect((await f.overview()).changes.map((row: { id: string }) => row.id)).toEqual([second.id]);
  expect(await f.accept(first.id, 409)).toEqual({ error: "stale_version" });
  await f.reject(second.id, { reason: "Gilt nur für Schulen" });
  expect(await f.propose(id, deadline("2027-04-01"))).toMatchObject({ error: "already_rejected" });
  expect(await f.propose(id, deadline("2027-05-01"))).toHaveProperty("change");
  // With another old value the question is a new one.
  f.sqlite.run("UPDATE treffer SET deadline = '2027-02-02' WHERE id = ?", [id]);
  expect(await f.propose(id, deadline("2027-04-01"))).toHaveProperty("change");
});

it("takes only differences with a proof from the funder and leaves nothing behind otherwise", async () => {
  const f = await searchFixture();
  const id = await f.lead();
  const refused = async (change: object, error: string, more: object = {}, trefferId = id) =>
    expect(await f.propose(trefferId, change, more)).toMatchObject({ error });
  await refused(deadline("2027-01-03"), "unchanged");
  await refused(deadline("2027-03-01"), "not_found", {}, "unknown");
  await refused(deadline("2027-03-01"), "future_check", { checkedAt: "2027-01-02" });
  await refused(deadline("2027-03-01"), "aggregator_source", {
    sourceUrl: "https://www.foerderdatenbank.de/programm",
  });
  const invalid = { ...deadline("2027-03-01").value, deadlineState: "unklar" };
  const answer = await f.call("aenderung_vorschlagen", {
    trefferId: id,
    change: { group: "frist", value: invalid },
    passage: "S. 1",
    sourceUrl: "https://example.invalid",
    checkedAt: "2027-01-01",
  });
  expect(answer?.change).toBeUndefined();
  f.turnDown(id);
  await refused(deadline("2027-03-01"), "program_rejected");
  expect(f.sqlite.query("SELECT * FROM change_proposal").all()).toEqual([]);
});

it("changes the other facts of a programme by the same way", async () => {
  const f = await searchFixture();
  const id = await f.lead();
  const amount = { amountState: "bekannt", amountFromCents: 50000, amountToCents: 900000 };
  for (const [group, value] of [
    ["foerderhoehe", amount],
    ["foerderquote", { fundingRate: 80 }],
    ["eigenanteil", { ownShare: "20 Prozent" }],
    ["berichtspflichten", { reportingDuties: "Nachweis nach Ende" }],
  ] as const) {
    const { change } = await f.propose(id, { group, value });
    expect((await f.accept(change.id)).row).toMatchObject(value);
  }
});

it("proposes new, changed and dropped conditions and rates them again after accepting", async () => {
  const f = await searchFixture();
  const id = await f.lead();
  const fresh = { kind: "verein", text: "Sitz im Land", source: "Abschnitt 2" };
  const added = (await f.propose(id, { group: "bedingung_neu", value: fresh })).change;
  await f.accept(added.id);
  const [row] = (await f.passung(id)).conditions;
  expect(row).toMatchObject({ ...fresh, state: "bestaetigt" });
  expect(await f.propose(id, { group: "bedingung_neu", value: fresh })).toMatchObject({
    error: "unchanged",
  });
  await read(
    f.api(`/treffer/${id}/bedingungen/${row.id}/bewertung`, "PUT", {
      ...(await f.seen(id, row.id, null)),
      version: null,
      ideaId: null,
      rating: "erfuellt",
      reason: "Test",
    }),
  );
  expect((await f.order()).ratings).toEqual([]);
  const known = { conditionId: row.id, conditionVersion: row.contentVersion };
  const value = { text: "Sitz im Landkreis", source: "Abschnitt 2" };
  const changed = (await f.propose(id, { group: "bedingung_geaendert", value, ...known })).change;
  await f.accept(changed.id);
  expect((await f.order()).ratings).toMatchObject([
    { conditionId: row.id, conditionVersion: row.contentVersion + 1, text: value.text },
  ]);
  const dropped = { group: "bedingung_entfallen", ...known };
  expect(await f.propose(id, dropped)).toMatchObject({ error: "stale_version" });
  const removal = await f.propose(id, { ...dropped, conditionVersion: row.contentVersion + 1 });
  await f.accept(removal.change.id);
  expect((await f.passung(id)).conditions).toEqual([]);
});

it("points a duplicate to the known programme, where the new deadline becomes a change", async () => {
  const f = await searchFixture();
  const id = await f.lead();
  const answer = await f.call("treffer_anlegen", { ...funding, deadline: "2027-06-01" });
  expect(answer).toMatchObject({ error: "duplicate" });
  expect(JSON.stringify(answer)).toContain(id);
  expect(await f.propose(id, deadline("2027-06-01"))).toHaveProperty("change");
  expect(f.sqlite.query("SELECT count(*) FROM treffer").values()).toEqual([[1]]);
});

it("shows earlier experience with the giver to people and the writing right only", async () => {
  const f = await searchFixture();
  const old = await f.lead({ name: "Früherer Fonds", sourceUrl: "https://example.invalid/alt" });
  await f.pursue(old);
  const refused = await f.lead({ name: "Nein-Fonds", sourceUrl: "https://example.invalid/nein" });
  f.turnDown(refused);
  const id = await f.lead();
  const experience = {
    cases: [{ status: "entwurf" }],
    rejected: [{ id: refused, name: "Nein-Fonds", reason: "Zu klein" }],
  };
  expect((await f.program(id)).experience).toMatchObject(experience);
  const fit = await f.call("passung_lesen", { trefferId: id }, f.write.token);
  expect(fit.experience).toMatchObject(experience);
  const listed = (await f.call("treffer_lesen")).rows.find((row: { id: string }) => row.id === id);
  expect(listed).not.toHaveProperty("experience");
});
