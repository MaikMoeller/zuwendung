import { expect, it } from "vitest";
import { email, match } from "../application/test-fixture.ts";
import { booking, csv } from "../payments/test-fixture.ts";
import { duty, reportFixture } from "./test-fixture.ts";

const setup = async () => {
  const f = await reportFixture();
  const r = await f.prepare(email);
  const { token } = await match(
    await f.api("/zugaenge", "POST", { name: "Testzugang", right: "schreiben" }),
    201,
  );
  const tool = async (name: string, args: object = {}) => {
    const response = await f.app.request("/mcp", {
      method: "POST",
      headers: {
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
        "mcp-protocol-version": "2025-11-25",
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name, arguments: args },
      }),
    });
    const { result } = await match(response);
    return result.structuredContent;
  };
  const log = () =>
    f.sqlite.query("SELECT * FROM protokoll ORDER BY rowid DESC LIMIT 1").get() as object;
  return { f, r, tool, log };
};

it("reads obligations, expenses and the report without income names, files or people", async () => {
  const { f, r, tool } = await setup();
  await r.approve();
  const obligations = await tool("pflichten_lesen", { akteId: "a" });
  expect(obligations).toMatchObject({
    obligations: [{ id: r.id, source: duty.source }],
    plan: [{ id: r.itemId, label: "Material" }],
    allocations: [{ paymentId: r.expenseId, projectCents: 8000, state: "bestaetigt" }],
    receivedCents: 9000,
  });
  const expenses = await tool("ausgaben_lesen", { year: 2026 });
  expect(expenses.expenses).toMatchObject([
    { id: r.expenseId, paidCents: 8000, availableCents: 2000, documented: true },
  ]);
  expect((await tool("ausgaben_lesen", { withoutReceipt: true })).expenses).toEqual([]);
  const report = await tool("bericht_lesen", { pflichtId: r.id });
  expect(report).toMatchObject({ version: 3, openPoints: [], receiptList: [{ position: 1 }] });
  const files = f.sqlite.query("SELECT id, sha256, file_name FROM receipt").all() as Record<
    string,
    string
  >[];
  expect(files).toHaveLength(1);
  const read = JSON.stringify([obligations, expenses, report]);
  for (const secret of ["Geheime Geberin", ...files.flatMap((file) => Object.values(file))])
    expect(read).not.toContain(secret);
  for (const key of ["approval", "submission", "files", "fulfilledBy", "sha256"])
    expect(read).not.toContain(`"${key}"`);
});

it("writes drafts under the access name and lets the approval lapse in the same write", async () => {
  const { r, tool, log } = await setup();
  const { texts } = await r.view();
  const writes: [string, object][] = [
    [
      "bericht_text_schreiben",
      { textId: texts[0].id, heading: "Sachbericht", instruction: "", text: "Neu", limit: null },
    ],
    ["bericht_anschreiben_aendern", { subject: email.subject, body: "Neu" }],
    ["bericht_frage_stellen", { question: "Was fehlt?" }],
  ];
  for (const [name, fields] of writes) {
    const { version } = await r.read();
    await r.approve();
    const result = await tool(name, { pflichtId: r.id, version, ...fields });
    expect(result, name).toMatchObject({ version: version + 1, approvalRevoked: true });
    expect((await r.read()).approval).toBeNull();
    expect(JSON.stringify(log())).toContain("Testzugang");
    expect(await tool(name, { pflichtId: r.id, version, ...fields })).toMatchObject({
      error: "stale_version",
    });
  }
});

it("adds an obligation and only proposes an allocation", async () => {
  const { f, r, tool, log } = await setup();
  const { obligation } = await tool("pflicht_anlegen", { ...duty, akteId: "a", title: "Zweite" });
  expect(obligation).toMatchObject({ title: "Zweite" });
  expect(JSON.stringify(log())).toContain("Testzugang");
  await f.ingest(
    csv(
      booking(1, "-80,00"),
      booking(2, "90,00", "Geheime Geberin"),
      booking(3, "-20,00", "Testmarkt"),
    ),
    { income: [{ number: "2", role: "foerderung", akteId: "a" }] },
  );
  const [open] = (await tool("ausgaben_lesen", { unallocated: true })).expenses;
  const fields = { akteId: "a", itemId: r.itemId, projectCents: 2000, fundedCents: 1000 };
  const proposal = await tool("zuordnung_vorschlagen", { ...fields, paymentId: open.id });
  expect(proposal).toMatchObject({ allocation: { state: "vorschlag" } });
  expect(JSON.stringify(log())).toContain("Testzugang");
  const income = f.sqlite.query("SELECT id FROM payment WHERE role = 'foerderung'").get() as {
    id: string;
  };
  expect(await tool("zuordnung_vorschlagen", { ...fields, paymentId: income.id })).toMatchObject({
    error: "expense_required",
  });
});
