import { expect, it } from "vitest";
import { fitFixture, read } from "./test-fixture.ts";

const pursuit = { version: 1, ideaId: null, deadlineState: "bekannt", deadline: "2027-03-31" };

const rate = async (
  f: Awaited<ReturnType<typeof fitFixture>>,
  lead: string,
  conditionId: string,
  ideaId: string | null,
  rating: string,
) =>
  read(
    f.api(`/treffer/${lead}/bedingungen/${conditionId}/bewertung`, "PUT", {
      ...(await f.seen(lead, conditionId, ideaId)),
      version: null,
      ideaId,
      rating,
      reason: "Testgrund",
    }),
  );

const questions = (f: Awaited<ReturnType<typeof fitFixture>>, akteId: string) => {
  const stored = f.sqlite.query("SELECT content FROM application WHERE akte_id = ?").get(akteId);
  return JSON.parse((stored as { content: string }).content).questions as { question: string }[];
};

it("asks for a reason on exclusion and turns every open point into a question", async () => {
  const f = await fitFixture();
  const lead = await f.lead();
  const idea = await f.linked(lead);
  const excluded = await f.condition(lead, "verein", "Nur Vereine mit Sitz am Testsee");
  const met = await f.condition(lead, "verein", "Gemeinnützig");
  await f.condition(lead, "projekt", "x".repeat(1000));
  await rate(f, lead, excluded.id, null, "nicht_erfuellt");
  await rate(f, lead, met.id, null, "erfuellt");
  const path = `/treffer/${lead}/akten`;
  const body = { ...pursuit, ideaId: idea.id };
  const before = f.snapshot();
  const refused = await read(f.api(path, "POST", body), 409);
  expect(refused).toMatchObject({ error: "exclusion", conditions: [{ id: excluded.id }] });
  await read(f.api(path, "POST", { ...body, reason: "  " }), 400);
  expect(f.snapshot()).toEqual(before);
  const done = await read(f.api(path, "POST", { ...body, reason: "Sitz zieht um" }), 201);
  expect(done.row).toMatchObject({ status: "verfolgt", version: 2 });
  const asked = questions(f, done.akteId);
  expect(asked).toHaveLength(2);
  expect(asked[0]?.question).toBe(
    "Ausschlussgrund klären: Nur Vereine mit Sitz am Testsee (Fundstelle: Richtlinie Abschnitt 1)",
  );
  expect(asked[1]?.question).toHaveLength(1000);
  expect(asked[1]?.question).toMatch(/^Ungeklärte.*\(Fundstelle: Richtlinie Abschnitt 1\)$/);
  const detail = await read(f.api(`/treffer/${lead}`));
  expect(detail.akten).toMatchObject([{ id: done.akteId, ideaId: idea.id }]);
  expect(detail.history[0].details).toMatchObject({ reason: "Sitz zieht um" });
});

it("asks about proposed conditions and ratings and blocks the approval until answered", async () => {
  const f = await fitFixture();
  const lead = await f.lead();
  const idea = await f.linked(lead);
  const { token } = await f.issue("schreiben");
  const propose = async (name: string, args: object) =>
    (await f.tool(token, name, { trefferId: lead, ...args })).structuredContent;
  const { condition } = await propose("bedingung_vorschlagen", {
    kind: "projekt",
    text: "Vorgeschlagene Regel",
    source: "Abschnitt 2",
  });
  expect(condition).toMatchObject({ state: "vorschlag" });
  // Even a proposed exclusion rules nothing out before a person has confirmed it.
  const { assessment } = await propose("bewertung_vorschlagen", {
    conditionId: condition.id,
    conditionVersion: condition.contentVersion,
    ideaId: idea.id,
    subjectStamp: await f.stamp(token, idea.id),
    rating: "nicht_erfuellt",
    reason: "Passt nicht",
  });
  expect(assessment).toMatchObject({ state: "vorschlag" });
  const body = { ...pursuit, ideaId: idea.id };
  const { akteId } = await read(f.api(`/treffer/${lead}/akten`, "POST", body), 201);
  expect(questions(f, akteId).map(({ question }) => question)).toEqual([
    "Ungeklärte Bedingung klären: Vorgeschlagene Regel (Fundstelle: Abschnitt 2)",
  ]);
  // Everything else is complete, the open question alone holds the approval back.
  const draft = `/akten/${akteId}/antrag`;
  const { version } = await read(f.api(draft));
  const text = { heading: "Ziel", instruction: "", text: "Text", limit: null };
  const written = await read(f.api(`${draft}/texte`, "PUT", { version, ...text }));
  const waiver = { version: written.version, waived: true };
  const waived = await read(f.api(`${draft}/kostenplan/bestaetigung`, "PUT", waiver));
  const way = { kind: "portal", url: "https://example.invalid" };
  await read(f.api(`${draft}/weg`, "PUT", { version: waived.version, way }));
  const preview = await read(f.api(`${draft}/vorschau`));
  expect(preview.openPoints).toMatchObject([{ code: "question_open" }]);
  const approval = { checksum: preview.checksum };
  await read(f.api(`${draft}/freigabe`, "POST", approval), 409);
});

it("confirms a second running case and counts a missing idea as unclear", async () => {
  const f = await fitFixture();
  const lead = await f.lead();
  await f.condition(lead, "projekt", "Projektregel");
  const path = `/treffer/${lead}/akten`;
  const first = await read(f.api(path, "POST", pursuit), 201);
  expect(questions(f, first.akteId)).toHaveLength(1);
  const again = { ...pursuit, version: 2 };
  expect(await read(f.api(path, "POST", again), 409)).toMatchObject({
    error: "running_case",
    akten: [{ id: first.akteId }],
  });
  await read(f.api(path, "POST", { ...again, confirmRunning: true }), 201);
  f.sqlite.run("UPDATE akte SET status = 'abgelehnt'");
  await read(f.api(path, "POST", { ...pursuit, version: 3, deadlineState: "unklar" }), 400);
  await read(
    f.api(path, "POST", { ...pursuit, version: 3, deadlineState: "unklar", deadline: null }),
    201,
  );
});

it("refuses rejected programmes and ideas that are not linked or archived", async () => {
  const f = await fitFixture();
  const lead = await f.lead();
  const path = `/treffer/${lead}/akten`;
  const loose = await f.idea("Lose Idee");
  await read(f.api(path, "POST", { ...pursuit, ideaId: loose.id }), 404);
  const linked = await f.linked(lead);
  await read(
    f.api(`/ideen/${linked.id}/archivieren`, "POST", { version: linked.version, archived: true }),
  );
  await read(f.api(path, "POST", { ...pursuit, ideaId: linked.id }), 409);
  const rejection = { version: 1, status: "abgelehnt", reason: "Test" };
  await read(f.api(`/treffer/${lead}/status`, "POST", rejection));
  await read(f.api(path, "POST", { ...pursuit, version: 2 }), 409);
  expect(f.sqlite.query("SELECT count(*) AS count FROM akte").get()).toEqual({ count: 0 });
});

const duty = {
  kind: "verwendungsnachweis",
  title: "Nachweis einreichen",
  timing: "Drei Monate nach Ende",
  source: "Richtlinie 7",
  requirements: "Sachbericht",
  includeReceipts: true,
};
const adopted = {
  kind: duty.kind,
  title: duty.title,
  due: "2027-06-30",
  source: "Bescheid Seite 2",
  requirements: duty.requirements,
  includeReceipts: true,
  version: 1,
};

const granted = async () => {
  const f = await fitFixture();
  const lead = await f.lead();
  const add = async (title: string) =>
    (await read(f.api(`/treffer/${lead}/programmpflichten`, "POST", { ...duty, title }), 201))
      .obligation;
  const duties = [await add(duty.title), await add("Zwischenbericht"), await add("Plakette")];
  const { akteId } = await read(f.api(`/treffer/${lead}/akten`, "POST", pursuit), 201);
  const path = `/akten/${akteId}/erwartete-pflichten`;
  f.sqlite.run("UPDATE akte SET status = 'bewilligt' WHERE id = ?", [akteId]);
  return { ...f, lead, akteId, path, duties };
};

it("matches every expected duty exactly once and reopens it with its obligation", async () => {
  const f = await granted();
  const [first, second, third] = f.duties;
  const adopt = (id: string, body: object, status = 201) =>
    read(f.api(`${f.path}/${id}/uebernehmen`, "POST", body), status);
  const both = await Promise.all(
    [1, 2].map(() => f.api(`${f.path}/${first.id}/uebernehmen`, "POST", adopted)),
  );
  expect(both.map((response) => response.status).sort()).toEqual([201, 409]);
  const changed = await adopt(second.id, { ...adopted, title: "Anderer Titel", due: null });
  expect(changed.match.decision).toBe("geaendert");
  expect(changed.obligation.entryId).toBeNull();
  await read(f.api(`${f.path}/${third.id}/verwerfen`, "POST", { reason: " ", version: 1 }), 400);
  await read(
    f.api(`${f.path}/${third.id}/verwerfen`, "POST", { reason: "Nicht im Bescheid", version: 1 }),
  );
  await adopt(third.id, { ...adopted, title: "Plakette" }, 409);
  const { rows } = await read(f.api(f.path));
  expect(
    Object.fromEntries(
      rows.map((row: { title: string; match: { decision: string } }) => [
        row.title,
        row.match.decision,
      ]),
    ),
  ).toEqual({
    "Nachweis einreichen": "uebernommen",
    Zwischenbericht: "geaendert",
    Plakette: "verworfen",
  });
  expect(f.sqlite.query("SELECT count(*) AS count FROM obligation").get()).toEqual({ count: 2 });
  await read(f.api(`${f.path}/${first.id}/oeffnen`, "POST"), 409);
  await read(f.api(`${f.path}/${third.id}/oeffnen`, "POST"));
  await adopt(third.id, { ...adopted, title: "Plakette" });
  const gone = `/treffer/${f.lead}/programmpflichten/${first.id}`;
  await read(f.api(gone, "DELETE", { version: first.version }), 409);
  const obligation = rows.find((row: { id: string }) => row.id === first.id).match.obligationId;
  await read(f.api(`/akten/${f.akteId}/pflichten/${obligation}`, "DELETE", { version: 1 }));
  await adopt(first.id, adopted);
});

it("matches only confirmed duties of a granted case and shows the fit of the case", async () => {
  const f = await granted();
  const [first] = f.duties;
  f.sqlite.run("UPDATE program_obligation SET state = 'vorschlag', access_name = 'Test'");
  expect((await read(f.api(f.path))).rows).toHaveLength(3);
  await read(f.api(`${f.path}/${first.id}/uebernehmen`, "POST", adopted), 409);
  await read(f.api(`${f.path}/unknown/uebernehmen`, "POST", adopted), 404);
  f.sqlite.run("UPDATE akte SET status = 'entwurf'");
  await read(f.api(f.path), 409);
  await f.condition(f.lead, "verein");
  const document = { name: "Freistellung", source: "Richtlinie 2", fileId: null };
  await read(f.api(`/treffer/${f.lead}/unterlagen`, "POST", document), 201);
  const fit = await read(f.api(`/akten/${f.akteId}/passung`));
  expect(fit).toMatchObject({
    today: "2027-01-01",
    idea: null,
    counts: { unklar: 1 },
    documents: [{ name: "Freistellung", status: "fehlt" }],
  });
  await read(f.api("/akten/unknown/passung"), 404);
});

it("decides only on the duty as it was read and shows later changes", async () => {
  const f = await granted();
  const [first, second] = f.duties;
  const edit = (id: string, version: number) =>
    read(
      f.api(`/treffer/${f.lead}/programmpflichten/${id}`, "PUT", {
        ...duty,
        requirements: "Sachbericht und Fotos",
        version,
      }),
    );
  await edit(first.id, 1);
  await edit(second.id, 1);
  const before = f.snapshot();
  const late = await read(f.api(`${f.path}/${first.id}/uebernehmen`, "POST", adopted), 409);
  expect(late).toMatchObject({ error: "stale_version" });
  const discard = { reason: "Nicht im Bescheid", version: 1 };
  await read(f.api(`${f.path}/${second.id}/verwerfen`, "POST", discard), 409);
  await read(f.api(`${f.path}/${second.id}/verwerfen`, "POST", { reason: "Test" }), 400);
  expect(f.snapshot()).toEqual(before);
  await read(f.api(`${f.path}/${first.id}/uebernehmen`, "POST", { ...adopted, version: 2 }), 201);
  await read(f.api(`${f.path}/${second.id}/verwerfen`, "POST", { ...discard, version: 2 }));
  const flags = async () =>
    (await read(f.api(f.path))).rows.map(
      (row: { match: { changedSince: boolean } | null }) => row.match?.changedSince ?? null,
    );
  expect(await flags()).not.toContain(true);
  await edit(first.id, 2);
  const { rows } = await read(f.api(f.path));
  const match = (id: string) => rows.find((row: { id: string }) => row.id === id).match;
  expect(match(first.id)).toMatchObject({ dutyVersion: 2, changedSince: true });
  expect(match(second.id)).toMatchObject({ dutyVersion: 2, changedSince: false });
});

it("adopts a duty only with a source from the notice", async () => {
  const f = await granted();
  const [first] = f.duties;
  const before = f.snapshot();
  for (const source of ["", "   "]) {
    const body = { ...adopted, source };
    await read(f.api(`${f.path}/${first.id}/uebernehmen`, "POST", body), 400);
  }
  expect(f.snapshot()).toEqual(before);
});
