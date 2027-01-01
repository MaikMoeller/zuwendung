import { expect, it, vi } from "vitest";
import { maxMcpBodyBytes } from "./mcp/routes.ts";
import { configured, funding, list } from "./mcp-test-fixture.ts";

const { sourceUrl, checkedAt } = funding;

it("requires both source and check date and validates the merged record", async () => {
  const f = await configured();
  const id = await f.makeCase();
  const { token } = await f.issue("schreiben");
  const before = f.snapshot();
  const evidence = { sourceUrl, checkedAt };
  for (const [change, error] of [
    [{ deadline: "2027-02-01", sourceUrl }, "evidence_required"],
    [{ deadline: "2027-02-01", checkedAt }, "evidence_required"],
    [{ amountFromCents: 1, sourceUrl }, "evidence_required"],
    [{ amountFromCents: 1, checkedAt }, "evidence_required"],
    [{ deadline: null, ...evidence }, "invalid_input"],
    [{ amountState: "unklar", ...evidence }, "invalid_input"],
    [{ amountToCents: 1, ...evidence }, "invalid_input"],
  ] as const) {
    expect(
      await f.tool(token, "akte_angaben_aendern", { id, version: 1, ...change }),
      JSON.stringify(change),
    ).toMatchObject({ isError: true, structuredContent: { error } });
  }
  expect(f.snapshot()).toEqual(before);
});

it("keeps the source and check date of a case that came from a lead", async () => {
  const f = await configured();
  const { token } = await f.issue("schreiben");
  const lead = (await f.tool(token, "treffer_anlegen", funding)).structuredContent.row;
  const followed = await f.api(`/treffer/${lead.id}/akten`, "POST", {
    version: 1,
    ideaId: null,
    deadlineState: "bekannt",
    deadline: funding.deadline,
  });
  const { akteId: id } = await followed.json();
  const { version } = (await f.tool(token, "akte_lesen", { id })).structuredContent.row;
  const before = f.snapshot();
  for (const change of [{ sourceUrl: null }, { checkedAt: null }]) {
    expect(await f.tool(token, "akte_angaben_aendern", { id, version, ...change })).toMatchObject({
      isError: true,
      structuredContent: { error: "invalid_input" },
    });
  }
  expect(f.snapshot()).toEqual(before);
});

it("lists cases without notes and rejects a status alongside a note", async () => {
  const f = await configured();
  const id = await f.makeCase("Nur in der Akte");
  const { token } = await f.issue("schreiben");
  const before = f.snapshot();
  const { rows } = (await f.tool(token, "akten_lesen")).structuredContent;
  expect(rows).toMatchObject([{ id }]);
  expect(rows[0]).not.toHaveProperty("notes");
  expect(
    await f.tool(token, "akte_notiz_anhaengen", { id, note: "Zusatz", status: "bewilligt" }),
  ).toMatchObject({ isError: true });
  expect(f.snapshot()).toEqual(before);
});

it("forbids caching of every answer and builds the endpoint only once", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const f = await configured();
  const { token } = await f.issue("suche");
  warn.mockClear();
  const answers = [
    [200, await f.rpc(token)(list)],
    [200, await f.call(token, "treffer_lesen")],
    [400, await f.rpc(token)([list])],
    [400, await f.rpc(token)("{")],
    [401, await f.rpc()(list)],
    [403, await f.rpc(token, undefined, { origin: "https://foreign.invalid" })(list)],
    [405, await f.app.request("/mcp", { headers: { authorization: `Bearer ${token}` } })],
    [413, await f.rpc(token)(" ".repeat(maxMcpBodyBytes + 1))],
  ] as const;
  for (const [status, response] of answers) {
    expect(response.status).toBe(status);
    expect(response.headers.get("cache-control"), String(status)).toBe("no-store");
  }
  expect(warn).not.toHaveBeenCalled();
});

it("keeps rights apart when both kinds of access call at the same time", async () => {
  const f = await configured();
  const search = await f.issue("suche");
  const write = await f.issue("schreiben");
  const count = async (token: string) =>
    (await (await f.rpc(token)(list)).json()).result.tools.length;
  const calls = Array.from({ length: 20 }, (_, index) => (index % 2 ? write : search).token);
  expect(await Promise.all(calls.map(count))).toEqual(
    calls.map((_, index) => (index % 2 ? 37 : 9)),
  );
});
