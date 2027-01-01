import { expect, it } from "vitest";
import { treffer } from "../db/schema.ts";
import { changeProposal, searchRun } from "../db/search-schema.ts";
import { read } from "../fit/test-fixture.ts";
import { funding } from "../mcp-test-fixture.ts";
import { fixture as mailbox, url } from "../reminders/test-fixture.ts";
import { deadline, page, searchFixture } from "./test-fixture.ts";

const oldDeadline = {
  deadlineState: "bekannt",
  deadline: "2027-09-01",
  deadlineRule: null,
  deadlineFrom: null,
  deadlineFixed: false,
};
/** A mailbox with one programme, one proposal for its deadline and an overdue run. */
const mailWith = (name: string, deliver?: () => Promise<"failed" | "sent">) => {
  const f = mailbox(deliver);
  f.db
    .insert(treffer)
    .values({
      id: "t",
      name,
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
  f.db
    .insert(changeProposal)
    .values({
      id: "p",
      trefferId: "t",
      group: "frist",
      target: "frist",
      oldValue: oldDeadline,
      newValue: { ...oldDeadline, deadline: "2027-08-01" },
      passage: "Abschnitt 1",
      sourceUrl: "https://example.invalid/fonds",
      checkedAt: "2027-01-05",
      accessName: "Testzugang",
      createdAt: 1,
    })
    .run();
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
  return { ...f, ran };
};

it("a programme name cannot put a foreign link into the mail about deadlines", async () => {
  const f = mailWith("Fonds · https://anmeldung.example.invalid/login");
  await f.queue()();
  const change = f.morning().find(({ subject }) => subject.startsWith("Suche"));
  expect(change?.body).toContain("Vorschlag für die Frist");
  const links = change?.body.match(/https?:\/\/\S+/g) ?? [];
  f.sqlite.close();
  expect(links.filter((link) => !link.startsWith(`${url}/`))).toEqual([]);
});

it("the search can store such a name, so the mail has to defuse it", async () => {
  const f = await searchFixture();
  const name = "Fonds · https://anmeldung.example.invalid/login";
  const answer = await f.call("treffer_anlegen", { ...funding, name });
  expect(answer.row?.name).toBe(name);
});

it("a name with direction marks cannot turn the line of the mail around", async () => {
  const f = mailWith("Fonds \u202E7202.80.10");
  await f.queue()();
  const change = f.morning().find(({ subject }) => subject.startsWith("Suche"));
  f.sqlite.close();
  expect(change?.body).not.toMatch(/\p{Cf}/u);
});

it("a name copying the line of a missing run does not remove the other lines", async () => {
  const fake = `Der letzte Suchlauf war am 01.12.2026. Seit mehr als zehn Tagen fehlt der nächste. · ${url}/suche`;
  for (const name of [fake, `x\n${fake}\n`, `${fake}\u2028`, `${fake}\u0085`]) {
    const f = mailWith(name, async () => "failed");
    f.ran("2026-12-01");
    await f.queue()();
    expect(f.morning()[0]?.body.split("\n")).toHaveLength(2);
    f.ran("2027-01-05");
    f.clock.wall += 16 * 60_000;
    await f.queue()();
    const [mail, ...more] = f.morning();
    expect(more).toEqual([]);
    expect(mail?.body).toContain("Vorschlag für die Frist: 01.09.2027 → 01.08.2027");
    expect(mail?.subject).toBe("Suche: 1 geänderte Frist");
    f.sqlite.close();
  }
});

it("a source address handed to the shell cannot leave its quotes", async () => {
  const f = await searchFixture();
  await f.call("treffer_anlegen", {
    ...funding,
    name: "Anderer Fonds",
    giver: "Andere Stiftung",
    sourceUrl: "https://foerderer.example.invalid/a'$(true)'",
  });
  const { sources } = await f.order();
  const input = JSON.stringify(
    sources.map(({ id, url: address, hash }: { id: string; url: string; hash: null }) => ({
      id,
      url: address,
      hash,
    })),
  );
  // One obvious way to follow step 2 of SKILL.md, which asks for this JSON over stdin.
  const shell = Bun.spawnSync(["sh", "-c", `printf %s '${input}'`]);
  expect(shell.stdout.toString()).toBe(input);
});

it("an access cannot pile up open proposals without a limit", async () => {
  const f = await searchFixture();
  const id = await f.lead();
  for (let i = 0; i < 110; i += 1)
    await f.propose(id, {
      group: "bedingung_neu",
      value: { kind: "verein", text: `Regel ${i}`, source: "Abschnitt 1" },
    });
  // A programme itself holds at most 50 conditions.
  expect((await f.overview()).changes).toHaveLength(50);
  const next = { kind: "verein", text: "Regel 110", source: "Abschnitt 1" };
  expect((await f.propose(id, { group: "bedingung_neu", value: next })).error).toBe(
    "too_many_changes",
  );
  // A new deadline is too important to wait until someone has read all conditions.
  expect(await f.propose(id, deadline("2027-05-01"))).toHaveProperty("change");
  // One that is open already can still get a newer proof.
  const known = { kind: "verein", text: "Regel 0", source: "Abschnitt 2" };
  expect(await f.propose(id, { group: "bedingung_neu", value: known })).toHaveProperty("change");
});

it("the proof cannot change between reading and accepting", async () => {
  const f = await searchFixture();
  const id = await f.lead();
  const { change } = await f.propose(id, deadline("2027-05-01"));
  const seen = (await f.overview()).changes[0];
  await f.propose(id, deadline("2027-05-01"), {
    passage: "Ganz andere Stelle",
    sourceUrl: "https://andere.example.invalid/",
  });
  expect(seen).toMatchObject({ version: 1, passage: "Richtlinie Abschnitt 4", sourceUrl: page });
  expect(await f.accept(change.id, 409, seen.version)).toEqual({ error: "stale_version" });
  expect(await f.reject(change.id, { version: seen.version }, 409)).toEqual({
    error: "stale_version",
  });
  const again = (await f.overview()).changes[0];
  expect(again).toMatchObject({ version: 2, passage: "Ganz andere Stelle" });
  await f.accept(change.id, 200, again.version);
});

const routes: [string, string, object?][] = [
  ["/suche", "GET"],
  ["/suche/pause", "PUT", { version: 1, paused: true }],
  ["/suche/quellen", "POST", { url: page, giverId: null, rhythm: "aus", nextCheckOn: null }],
  ["/suche/quellen/x", "PUT", {}],
  ["/suche/quellen/x", "DELETE", { version: 1 }],
  ["/suche/aenderungen/x/annehmen", "POST", { version: 1 }],
  ["/suche/aenderungen/x/verwerfen", "POST", { version: 1 }],
];

it("neither a token, nobody nor a foreign page reaches the routes of the search", async () => {
  const f = await searchFixture();
  for (const [path, method, body] of routes) {
    const send = (headers: Record<string, string>) =>
      f.app.request(`/api${path}`, {
        method,
        headers: { "content-type": "application/json", ...headers },
        ...(body && { body: JSON.stringify(body) }),
      });
    const origin = "http://localhost:8210";
    expect((await send({ origin })).status, path).toBe(401);
    for (const { token } of [f.search, f.write])
      for (const more of [{}, { cookie: f.cookie }])
        expect(
          (await send({ origin, authorization: `Bearer ${token}`, ...more })).status,
          path,
        ).toBe(401);
    if (method === "GET") continue;
    for (const foreign of [{ origin: "https://boese.example.invalid" }, { origin: "null" }, {}])
      expect((await send({ cookie: f.cookie, ...foreign })).status, path).toBe(403);
  }
});

it("no access has a tool to decide, pause or change sources", async () => {
  const f = await searchFixture();
  for (const { token } of [f.search, f.write]) {
    const response = await f.rpc(token)({ jsonrpc: "2.0", id: 1, method: "tools/list" });
    const names = (await response.json()).result.tools.map(({ name }: { name: string }) => name);
    expect(names.join(" ")).not.toMatch(/annehm|verwerf|bestaetig|paus|freigeb|quelle_|versend/);
  }
});

it("the search answers the same before and after edits of texts that are not released", async () => {
  const f = await searchFixture();
  const id = await f.lead();
  const idea = await f.linked(id, "Offener Titel");
  await f.condition(id, "projekt");
  const release = { version: 1, field: "title", released: true };
  await read(f.api(`/ideen/${idea.id}/freigabe`, "PUT", release));
  const look = async () =>
    JSON.stringify([
      await f.order(),
      await f.call("ideen_lesen"),
      await f.call("profil_lesen"),
      await f.call("treffer_lesen", { id }),
    ]);
  const before = await look();
  expect(before).toContain("Offener Titel");
  f.sqlite.run(
    "UPDATE idea SET problem = 'Interner Text', version = version + 1, content_version = content_version + 1 WHERE id = ?",
    [idea.id],
  );
  expect(await look()).toBe(before);
  const other = await f.linked(id, "Geheimer Titel");
  expect(await look()).toBe(before);
  expect(before).not.toContain(other.id);
});
