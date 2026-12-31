import { expect, it } from "vitest";
import { funding } from "../mcp-test-fixture.ts";
import { limits } from "./input.ts";
import { createLead } from "./intake-input.ts";
import { fitFixture, read } from "./test-fixture.ts";

/** Three bytes per counted character, the most a text from a form can take. */
const full = (length: number) => "€".repeat(length);
/** Six bytes per counted character, the most a client can send by escaping them. */
const escaped = (body: object) =>
  JSON.stringify(body).replace(
    /[\u0080-\uffff]/g,
    (unit) => `\\u${unit.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );
/** Two counted characters and four bytes each. */
const emoji = (length: number) => "🌳".repeat(length / 2);
const numbered = <T>(count: number, row: (index: string) => T) =>
  Array.from({ length: count }, (_, index) => row(String(index).padStart(3, "0")));

it("accepts an idea and profile texts filled to their limits", async () => {
  const f = await fitFixture();
  const texts = {
    title: emoji(200),
    problem: full(5000),
    goal: emoji(5000),
    audience: full(2000),
    measures: full(5000),
    location: full(500),
    period: full(500),
    purposes: full(2000),
    totalCostCents: null,
    fundingNeedCents: null,
  };
  const { idea } = await read(f.api("/ideen", "POST", texts), 201);
  await read(f.api(`/ideen/${idea.id}`, "PUT", { ...texts, version: idea.version }));
  const profile = await read(f.api("/profil"));
  const field = profile.fields[0];
  const text = { version: field.version, text: full(5000) };
  await read(f.api(`/profil/felder/${field.field}`, "PUT", text));
  const pending = { version: profile.pendingPurposes.version, text: full(5000) };
  await read(f.api("/profil/satzung-beschlossen", "PUT", pending));
});

it("accepts a giver page filled to its limits", async () => {
  const f = await fitFixture();
  await f.lead();
  const [giver] = (await read(f.api("/foerdergeber"))).rows;
  const url = "https://example.invalid/";
  const body = {
    version: giver.version,
    name: full(200),
    newAliases: numbered(limits.aliases - 2, (n) => n + full(197)),
    focus: full(5000),
    region: full(1000),
    sources: numbered(limits.sources, (n) => ({
      url: `${url}${n}${"a".repeat(2048 - url.length - 3)}`,
      checkedOn: "2026-12-31",
      nextCheckOn: "2027-12-31",
    })),
    persons: numbered(limits.persons, () => ({
      name: full(200),
      role: full(200),
      email: full(254),
      phone: full(100),
    })),
    contacts: numbered(limits.contacts, () => ({
      date: "2026-12-31",
      who: full(200),
      what: full(2000),
    })),
  };
  await read(f.api(`/foerdergeber/${giver.id}`, "PUT", body));
});

it("accepts programme details filled to their limits and still refuses huge bodies", async () => {
  const f = await fitFixture();
  const lead = await f.lead();
  await read(
    f.api(`/treffer/${lead}/eckdaten`, "PUT", {
      version: 1,
      fundingType: full(500),
      fundingRate: 100,
      ownShare: full(1000),
      eligibleCosts: full(2000),
      earlyStart: null,
      reportingDuties: full(2000),
      effort: 5,
      deadlineRule: null,
      deadlineFrom: null,
      deadlineState: "unklar",
      deadline: null,
    }),
  );
  const duty = {
    kind: "sonstiges",
    title: full(200),
    timing: full(500),
    source: full(500),
    requirements: full(5000),
    includeReceipts: false,
  };
  const path = `/treffer/${lead}/programmpflichten`;
  const { obligation } = await read(f.api(path, "POST", duty), 201);
  await read(f.api(`${path}/${obligation.id}`, "PUT", { ...duty, version: 1 }));
  const pursuit = { version: 2, ideaId: null, deadlineState: "unklar", deadline: null };
  const { akteId } = await read(f.api(`/treffer/${lead}/akten`, "POST", pursuit), 201);
  f.sqlite.run("UPDATE akte SET status = 'bewilligt' WHERE id = ?", [akteId]);
  const { timing: _timing, ...notice } = duty;
  const adopt = `/akten/${akteId}/erwartete-pflichten/${obligation.id}/uebernehmen`;
  const body = { ...notice, source: full(1000), due: null, version: 2 };
  await read(f.api(adopt, "POST", body), 201);
  const huge = await f.api("/ideen", "POST", { title: "Test", problem: full(100_000) });
  expect(huge.status).toBe(413);
});

it("accepts a programme an assistant fills to its limits", async () => {
  const f = await fitFixture();
  const { token } = await f.issue("suche");
  const text = { source: full(500) };
  // Different ideas, because a second rating of the same one would replace the first.
  const assessments: object[] = [];
  for (const n of Array(limits.ratings / limits.conditions).keys()) {
    const { id, version } = await f.idea(`Idee ${n}`);
    const release = { version, field: "title", released: true };
    await read(f.api(`/ideen/${id}/freigabe`, "PUT", release));
    const subjectStamp = await f.stamp(token, id);
    assessments.push({ ideaId: id, subjectStamp, rating: "unklar", reason: full(1000) });
  }
  const conditions = numbered(limits.conditions, () => ({
    ...text,
    kind: "projekt",
    text: full(1000),
    assessments,
  }));
  const lead = {
    ...funding,
    name: full(200),
    giver: full(200),
    rationale: full(1000),
    eligibleCosts: full(2000),
    reportingDuties: full(2000),
    ownShare: full(1000),
    fundingType: full(500),
    conditions,
    documents: numbered(limits.documents, () => ({ ...text, name: full(200) })),
    duties: numbered(limits.duties, () => ({
      ...text,
      kind: "zwischenbericht",
      title: full(200),
      timing: full(500),
      requirements: full(5000),
      includeReceipts: false,
    })),
  };
  const params = { name: "treffer_anlegen", arguments: lead };
  const call = escaped({ jsonrpc: "2.0", id: 1, method: "tools/call", params });
  const { result } = await read(f.rpc(token)(call));
  expect(result.structuredContent.row.duties).toHaveLength(limits.duties);
  const stored = f.sqlite.query("SELECT count(*) AS count FROM assessment").get();
  expect(stored).toEqual({ count: limits.ratings });
  // One rating more than a single call may carry.
  const [first, ...rest] = conditions;
  const extra = { ...assessments[0], ideaId: crypto.randomUUID() };
  const more = { ...first, assessments: [...assessments, extra] };
  expect(createLead.safeParse({ ...lead, conditions: [more, ...rest] }).success).toBe(false);
});
