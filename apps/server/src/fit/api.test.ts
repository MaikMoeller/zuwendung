import { expect, it } from "vitest";
import { fitApi } from "./api.ts";
import { at, emptyKeyData, fitFixture, read } from "./test-fixture.ts";

it("turns away callers without a session and with a token on every route", async () => {
  const f = await fitFixture();
  const { token } = await f.issue("schreiben");
  const { routes } = fitApi(f.db, at);
  expect(routes).toHaveLength(42);
  for (const { method, path } of routes) {
    const url = `/api${path.replace(/:\w+/g, "a")}`;
    const anonymous = await f.app.request(url, {
      method,
      headers: { origin: "http://localhost:8210" },
    });
    expect(anonymous.status, `${method} ${url}`).toBe(401);
    const bearer = await f.app.request(url, {
      method,
      headers: {
        origin: "http://localhost:8210",
        authorization: `Bearer ${token}`,
        cookie: f.cookie,
      },
    });
    expect(bearer.status, `${method} ${url}`).toBe(401);
  }
});

it("lets a release lapse with its text and keeps the other purposes apart", async () => {
  const f = await fitFixture();
  const put = (path: string, body: object, status = 200) =>
    read(f.api(`/profil${path}`, "PUT", body), status);
  await put("/felder/taetigkeiten/freigabe", { version: 1, released: true }, 400);
  await put("/felder/taetigkeiten", { version: 1, text: "Wir zeigen Sterne." });
  await put("/felder/taetigkeiten", { version: 1, text: "Veraltet" }, 409);
  await put("/felder/taetigkeiten/freigabe", { version: 2, released: true });
  const released = await read(f.api("/profil"));
  await put("/felder/taetigkeiten", { version: 3, text: "Wir zeigen Planeten." });
  const changed = await read(f.api("/profil"));
  const short = (profile: { fields: { field: string }[] }) =>
    profile.fields.find(({ field }) => field === "taetigkeiten");
  expect(short(released)).toMatchObject({ released: true });
  expect(short(changed)).toMatchObject({ released: false });
  expect(changed.version).toBe(released.version + 1);
  await put("/satzung-beschlossen", { version: 1, text: "Förderung der Bildung" });
  const registered = { version: 2, purposesVersion: 1, date: "2026-12-30" };
  await read(f.api("/profil/satzung-beschlossen/eingetragen", "POST", registered));
  const after = await read(f.api("/profil"));
  expect(after.purposesRegisteredOn).toBe("2026-12-30");
  expect(after.pendingPurposes.text).toBe("");
  expect(after.fields).toContainEqual(
    expect.objectContaining({ field: "satzungszwecke", released: false }),
  );
  await read(f.api("/profil/felder/unbekannt", "PUT", { version: 1, text: "" }), 404);
});

it("counts unrated conditions as unclear, rates per idea and shows what changed", async () => {
  const f = await fitFixture();
  const lead = await f.lead();
  const first = await f.linked(lead, "Idee A");
  const second = await f.linked(lead, "Idee B");
  const club = await f.condition(lead, "verein");
  const project = await f.condition(lead, "projekt");
  const rate = async (
    condition: string,
    body: { ideaId: string | null; [key: string]: unknown },
    status = 200,
  ) => {
    const full = { ...(await f.seen(lead, condition, body.ideaId)), ...body };
    return read(f.api(`/treffer/${lead}/bedingungen/${condition}/bewertung`, "PUT", full), status);
  };
  const rating = { reason: "Geprüft", version: null };
  expect((await f.passung(lead)).ideas[0].counts).toMatchObject({ unklar: 2, erfuellt: 0 });
  await rate(club.id, { ...rating, ideaId: first.id, rating: "erfuellt" }, 400);
  await rate(project.id, { ...rating, ideaId: null, rating: "erfuellt" }, 400);
  await rate(club.id, { ...rating, ideaId: null, rating: "erfuellt" });
  await rate(project.id, { ...rating, ideaId: first.id, rating: "nicht_erfuellt" });
  await rate(project.id, { ...rating, ideaId: first.id, rating: "erfuellt" }, 409);
  const view = await f.passung(lead);
  expect(view.ideas).toMatchObject([
    { title: "Idee A", counts: { erfuellt: 1, ausschluss: 1, unklar: 0 } },
    { title: "Idee B", counts: { erfuellt: 1, ausschluss: 0, unklar: 1 } },
  ]);
  const update = { text: "Neue Regel", source: "Richtlinie Abschnitt 2", version: 1 };
  await read(f.api(`/treffer/${lead}/bedingungen/${project.id}`, "PUT", update));
  const later = await f.passung(lead);
  const rated = later.conditions.find(({ id }: { id: string }) => id === project.id);
  expect(rated.assessments).toMatchObject([{ changedSince: true }]);
  const list = await read(f.api("/treffer"));
  expect(list.rows[0].fit.ideas).toHaveLength(2);
  expect(second.id).not.toBe(first.id);
});

it("stores one giver for two spellings with umlauts and merges two givers", async () => {
  const f = await fitFixture();
  await f.lead({ giver: "Stiftung Möwenfeld", name: "Fonds Eins" });
  await f.lead({ giver: "STIFTUNG MÖWENFELD", name: "Fonds Zwei" });
  await f.lead({ giver: "Möwenfeld Fonds", name: "Fonds Drei" });
  const { rows } = await read(f.api("/foerdergeber"));
  expect(rows).toHaveLength(2);
  const target = rows.find(({ name }: { name: string }) => name === "Stiftung Möwenfeld");
  const other = rows.find(({ id }: { id: string }) => id !== target.id);
  const body = { version: 1, sourceId: other.id, sourceVersion: 1 };
  await read(f.api(`/foerdergeber/${target.id}/zusammenfuehren`, "POST", body));
  await read(f.api(`/foerdergeber/${target.id}/zusammenfuehren`, "POST", body), 404);
  const merged = await read(f.api(`/foerdergeber/${target.id}`));
  expect(merged.programs).toHaveLength(3);
  expect(merged.aliases).toEqual(["Möwenfeld Fonds"]);
  await f.lead({ giver: "möwenfeld fonds", name: "Fonds Vier" });
  expect((await read(f.api("/foerdergeber"))).rows).toHaveLength(1);
});

it("keeps a linked idea that a case rests on and accepts a fitting deadline rule only", async () => {
  const f = await fitFixture();
  const lead = await f.lead();
  const idea = await f.linked(lead);
  const keyData = {
    ...emptyKeyData,
    version: 1,
    deadlineState: "bekannt",
    deadline: "2027-03-31",
    deadlineRule: "fenster",
    deadlineFrom: "2027-01-01",
  };
  const save = (body: object, status = 200) =>
    read(f.api(`/treffer/${lead}/eckdaten`, "PUT", body), status);
  await save({ ...keyData, deadlineRule: "pausiert" }, 400);
  await save(keyData);
  await save(keyData, 409);
  const pursuit = {
    version: 2,
    ideaId: idea.id,
    deadlineState: "bekannt",
    deadline: "2027-03-31",
  };
  await read(f.api(`/treffer/${lead}/akten`, "POST", pursuit), 201);
  await read(f.api(`/treffer/${lead}/ideen/${idea.id}`, "DELETE"), 409);
  expect((await f.passung(lead)).akten).toHaveLength(1);
});

it("tells the history of the profile with its statute entries", async () => {
  const f = await fitFixture();
  const put = (path: string, body: object) => read(f.api(`/profil${path}`, "PUT", body));
  expect((await read(f.api("/profil"))).history).toEqual([]);
  await put("/felder/sitz", { version: 1, text: "Testsee" });
  await put("/satzung-beschlossen", { version: 1, text: "Förderung der Bildung" });
  const registered = { version: 2, purposesVersion: 1, date: "2026-12-30" };
  await read(f.api("/profil/satzung-beschlossen/eingetragen", "POST", registered));
  const { history } = await read(f.api("/profil"));
  expect(history.map(({ action }: { action: string }) => action)).toEqual([
    "satzung_eingetragen",
    "satzung_beschlossen",
    "profil_updated",
  ]);
});
