import { expect, it } from "vitest";
import { read } from "../fit/test-fixture.ts";
import { deadline, searchFixture } from "./test-fixture.ts";

it("a delayed older observation cannot displace a more recent deadline", async () => {
  const f = await searchFixture();
  const id = await f.lead();
  const first = await f.propose(id, deadline("2027-04-01"));
  await f.propose(id, deadline("2027-03-01"), { checkedAt: "2026-12-31" });
  expect((await f.overview()).changes).toMatchObject([
    { id: first.change.id, checkedAt: "2027-01-01" },
  ]);
});

it("the remaining fact groups support replacement, rejection, acceptance and a stale decision", async () => {
  const f = await searchFixture();
  const id = await f.lead();
  for (const [group, key, a, b] of [
    ["foerderart", "fundingType", "Zuschuss", "Darlehen"],
    ["foerderfaehige_kosten", "eligibleCosts", "Sachkosten", "Miete"],
    ["beginn_vor_bewilligung", "earlyStart", "ja", "nein"],
  ] as const) {
    const propose = (v: string) => f.propose(id, { group, value: { [key]: v } });
    const one = (await propose(a)).change;
    expect(one.old).toEqual({ [key]: null });
    const two = (await propose(b)).change;
    expect(await f.accept(one.id, 409)).toHaveProperty("error", "stale_version");
    await f.reject(two.id);
    expect(await propose(b)).toHaveProperty("error", "already_rejected");
    const fresh = (await propose(a)).change;
    expect((await f.accept(fresh.id)).row).toMatchObject({ [key]: a, checkedAt: "2027-01-01" });
    expect(await f.reject(fresh.id, {}, 409)).toHaveProperty("error", "stale_version");
  }
});

it("concurrent decisions have a single winner and one decision in history", async () => {
  const f = await searchFixture();
  const id = await f.lead();
  const { change } = await f.propose(id, deadline("2027-05-01"));
  const path = `/suche/aenderungen/${change.id}/`;
  const results = await Promise.all(
    ["annehmen", "verwerfen"].map((step) => f.api(path + step, "POST", { version: 1 })),
  );
  expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  expect(
    f.sqlite
      .query(
        "SELECT action FROM protokoll WHERE action IN ('aenderung_accepted','aenderung_rejected')",
      )
      .all(),
  ).toHaveLength(1);
});

it("the confirmed rating survives a new proposal after release", async () => {
  const f = await searchFixture();
  const id = await f.lead();
  const c = await f.condition(id, "verein");
  await read(
    f.api(`/treffer/${id}/bedingungen/${c.id}/bewertung`, "PUT", {
      ...(await f.seen(id, c.id, null)),
      ideaId: null,
      rating: "erfuellt",
      reason: "Test",
      version: null,
    }),
  );
  await read(f.api("/profil/felder/rechtsform", "PUT", { version: 1, text: "Verein" }));
  await read(f.api("/profil/felder/rechtsform/freigabe", "PUT", { version: 2, released: true }));
  expect(
    await f.call("neubewertung_vorschlagen", {
      trefferId: id,
      conditionId: c.id,
      conditionVersion: 1,
      ideaId: null,
      rating: "unklar",
      reason: "Offen",
      subjectStamp: await f.stamp(f.search.token, null),
    }),
  ).toEqual({ saved: 1 });
  expect(f.sqlite.query("SELECT state,rating FROM assessment ORDER BY state").values()).toEqual([
    ["bestaetigt", "erfuellt"],
    ["vorschlag", "unklar"],
  ]);
});

it("a released field reopens a pair for the search but not for a writer", async () => {
  const f = await searchFixture();
  const id = await f.lead();
  const c = await f.condition(id, "verein");
  await read(f.api("/profil/felder/rechtsform", "PUT", { version: 1, text: "Verein" }));
  await read(
    f.api(`/treffer/${id}/bedingungen/${c.id}/bewertung`, "PUT", {
      ...(await f.seen(id, c.id, null)),
      ideaId: null,
      rating: "erfuellt",
      reason: "Test",
      version: null,
    }),
  );
  await read(f.api("/profil/felder/rechtsform/freigabe", "PUT", { version: 2, released: true }));
  // Only the view of the search changed. The writer saw the text before, so nothing is open there.
  expect((await f.order()).ratings).toMatchObject([{ conditionId: c.id }]);
  expect((await f.order(f.write.token)).ratings).toEqual([]);
});

it("a released idea edit reopens only its own pair and stale stamps are refused", async () => {
  const f = await searchFixture();
  const id = await f.lead();
  const idea = await f.linked(id, "Beispiel");
  const c = await f.condition(id, "projekt");
  const release = (version: number) =>
    read(f.api(`/ideen/${idea.id}/freigabe`, "PUT", { version, field: "title", released: true }));
  await release(1);
  const rating = {
    trefferId: id,
    conditionId: c.id,
    conditionVersion: 1,
    ideaId: idea.id,
    rating: "unklar",
    reason: "Test",
    subjectStamp: await f.stamp(f.search.token, idea.id),
  };
  expect(await f.call("neubewertung_vorschlagen", rating)).toEqual({ saved: 1 });
  await read(
    f.api(`/ideen/${idea.id}`, "PUT", {
      title: "Geändert",
      problem: "",
      goal: "",
      audience: "",
      measures: "",
      location: "",
      period: "",
      purposes: "",
      totalCostCents: null,
      fundingNeedCents: null,
      version: 2,
    }),
  );
  expect((await f.order()).ratings).toEqual([]);
  await release(3);
  expect((await f.order()).ratings).toMatchObject([{ conditionId: c.id, idea: { id: idea.id } }]);
  expect(await f.call("neubewertung_vorschlagen", rating)).toHaveProperty("error", "stale_version");
});
