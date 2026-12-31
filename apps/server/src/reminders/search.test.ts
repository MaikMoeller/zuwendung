import { expect, it } from "vitest";
import { reminderMail } from "../db/deadline-schema.ts";
import { treffer } from "../db/schema.ts";
import { changeProposal, searchRun, searchSetting, source } from "../db/search-schema.ts";
import { fixture, url } from "./test-fixture.ts";

const prepare = () => {
  const f = fixture();
  f.db
    .insert(treffer)
    .values({
      id: "t",
      name: "Testfonds\nFalsche Zeile",
      giver: "Stiftung",
      kind: "Stiftung",
      sourceUrl: "https://example.invalid/fonds",
      checkedAt: "2026-12-31",
      rationale: "Test",
      status: "verfolgt",
      deadlineState: "bekannt",
      deadline: "2027-09-01",
    })
    .run();
  const old = {
    deadlineState: "bekannt",
    deadline: "2027-09-01",
    deadlineRule: null,
    deadlineFrom: null,
    deadlineFixed: false,
  };
  const propose = (id: string, group: "frist" | "foerderquote", day = "2027-08-01") =>
    f.db
      .insert(changeProposal)
      .values({
        id,
        trefferId: "t",
        group,
        target: group,
        oldValue: group === "frist" ? old : { fundingRate: null },
        newValue: group === "frist" ? { ...old, deadline: day } : { fundingRate: 80 },
        passage: "https://boese.example.invalid",
        sourceUrl: "https://example.invalid/fonds",
        checkedAt: "2027-01-05",
        accessName: "Testzugang",
        createdAt: 1,
      })
      .run();
  const decide = (state: "verworfen" | "ersetzt") =>
    f.db.update(changeProposal).set({ state }).run();
  const ran = (day: string) =>
    f.db
      .insert(searchRun)
      .values({
        day,
        finishedAt: 1,
        accessName: "Testzugang",
        parts: [],
        numbers: { newPrograms: 0, changes: 0, sources: 0, ratings: 0 },
        remark: "",
      })
      .run();
  const mails = async (day: string) => {
    f.day(day);
    const known = new Set(
      f.db
        .select()
        .from(reminderMail)
        .all()
        .map(({ id }) => id),
    );
    await f.queue()();
    return f.db
      .select()
      .from(reminderMail)
      .all()
      .filter(({ id }) => !known.has(id));
  };
  return { ...f, propose, decide, ran, mails };
};

it("reports a changed deadline once in the morning and other changes once a week", async () => {
  const f = prepare();
  await f.mails("2027-01-05");
  f.propose("1", "frist");
  f.propose("2", "foerderquote");
  const [morning, ...more] = await f.mails("2027-01-06");
  expect(more).toEqual([]);
  expect(morning).toMatchObject({ kind: "morgen", subject: "Suche: 1 geänderte Frist" });
  expect(morning?.body).toBe(
    `Testfonds Falsche Zeile · Vorschlag für die Frist: 01.09.2027 → 01.08.2027 · ${url}/treffer/t`,
  );
  expect(await f.mails("2027-01-07")).toEqual([]);
  const [week, ...rest] = await f.mails("2027-01-11");
  expect(rest).toEqual([]);
  expect(week?.body).toBe(
    `Änderungsvorschläge\nTestfonds Falsche Zeile · Förderquote · ${url}/treffer/t`,
  );
  expect(await f.mails("2027-01-18")).toEqual([]);
});

it("stays silent about proposals decided or replaced before the mail", async () => {
  const f = prepare();
  await f.mails("2027-01-05");
  f.propose("1", "frist");
  f.decide("ersetzt");
  f.propose("2", "frist", "2027-07-01");
  const [morning] = await f.mails("2027-01-06");
  expect(morning?.body).toContain("01.07.2027");
  expect(morning?.body).not.toContain("01.08.2027");
  f.decide("verworfen");
  f.propose("3", "frist");
  f.decide("verworfen");
  expect(await f.mails("2027-01-07")).toEqual([]);
});

it("misses a run once in the morning and then once in every weekly mail", async () => {
  const f = prepare();
  expect(await f.mails("2027-01-05")).toEqual([]);
  f.ran("2027-01-05");
  expect(await f.mails("2027-01-15")).toEqual([]);
  const missing = "Der letzte Suchlauf war am 05.01.2027.";
  const [morning, ...more] = await f.mails("2027-01-16");
  expect(more).toEqual([]);
  expect(morning?.body.split(missing)).toHaveLength(2);
  expect(await f.mails("2027-01-17")).toEqual([]);
  for (const day of ["2027-01-18", "2027-01-25"]) {
    const [week, ...rest] = await f.mails(day);
    expect(rest).toEqual([]);
    expect(week?.kind).toBe("woche");
    expect(week?.body.split(missing)).toHaveLength(2);
  }
  f.db.insert(searchSetting).values({ id: 1, paused: true }).run();
  expect(await f.mails("2027-02-01")).toEqual([]);
});

it("counts unreadable sources and lists the ones to check by hand without their address", async () => {
  const f = prepare();
  const row = { giverId: null, rhythm: "aus" as const };
  f.db
    .insert(source)
    .values([
      { ...row, id: "1", url: "https://reflecta.org/a", nextCheckOn: "2027-01-11" },
      { ...row, id: "2", url: "https://reflecta.org/b", nextCheckOn: "2027-01-12" },
      {
        id: "3",
        url: "https://example.invalid/c",
        rhythm: "monatlich",
        lastResult: "nicht_pruefbar",
        nextCheckOn: "2027-01-20",
        failures: 1,
      },
    ])
    .run();
  const [week] = await f.mails("2027-01-11");
  expect(week?.body).toBe(
    `Quellen von Hand prüfen\nOhne Fördergeber · geplant für 11.01.2027 · ${url}/suche\n\nNicht prüfbare Quellen: 1 · ${url}/suche`,
  );
});
