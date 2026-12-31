import { expect, it } from "vitest";
import { maxMcpBodyBytes } from "../mcp/routes.ts";
import { funding } from "../mcp-test-fixture.ts";
import { limits } from "./input.ts";
import { createLead } from "./intake-input.ts";
import { fitFixture, read } from "./test-fixture.ts";

/** Three bytes per counted character, the most a text from a form can take. */
const full = (length: number) => "€".repeat(length);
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
  const subjectStamp = await f.stamp(token, null);
  const text = { source: full(500) };
  const rating = { ideaId: null, subjectStamp, rating: "unklar", reason: full(1000) };
  const conditions = numbered(limits.conditions, () => ({
    ...text,
    kind: "verein",
    text: full(1000),
    assessments: Array.from({ length: limits.ratings / limits.conditions }, () => rating),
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
  expect(new TextEncoder().encode(JSON.stringify(lead)).byteLength).toBeLessThan(maxMcpBodyBytes);
  const result = await f.tool(token, "treffer_anlegen", lead);
  expect(result.structuredContent.row.duties).toHaveLength(limits.duties);
  // One rating more than a single call may carry.
  const [first, ...rest] = conditions;
  const more = { ...first, assessments: [...(first?.assessments ?? []), rating] };
  expect(createLead.safeParse({ ...lead, conditions: [more, ...rest] }).success).toBe(false);
});
