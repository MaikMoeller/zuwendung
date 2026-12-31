import { expect, it } from "vitest";
import { match, png } from "../application/test-fixture.ts";
import { sha256 } from "./receipts.ts";
import { booking, csv, fixture, receiptList } from "./test-fixture.ts";

it("enforces funding across cases and project costs per case to the cent, after refunds", async () => {
  const f = await fixture();
  await f.ingest(csv(booking(1, "-100,00"), booking(2, "10,00")), {
    income: [{ number: "2", role: "erstattung", expenseNumber: "1" }],
  });
  const a = await f.plan("a");
  const b = await f.plan("b");
  const [expense] = await f.expenses();
  expect(expense).toMatchObject({ paidCents: 9000, availableCents: 9000, allocated: false });
  const first = await f.propose("a", expense.id, a, 9000, 6000);
  const second = await f.propose("b", expense.id, b, 9000, 3001);
  const third = await f.propose("a", expense.id, a, 1, 0);
  const confirm = (path: string, value: object = { version: 1 }) =>
    f.api(`${path}/bestaetigung`, "PUT", value);
  await match(await confirm(first));
  expect(await match(await confirm(second), 409)).toEqual({ error: "exceeds_payment" });
  await match(
    await confirm(second, {
      version: 1,
      correction: {
        itemId: b,
        projectCents: 9000,
        fundedCents: 3000,
      },
    }),
  );
  expect(await match(await confirm(third), 409)).toEqual({ error: "exceeds_payment" });
  expect((await f.expenses())[0]).toMatchObject({ availableCents: 0 });
  const details = await match(await f.api(`/zahlungen/ausgaben/${expense.id}`));
  expect(details.refunds).toMatchObject([{ amountCents: 1000, role: "erstattung" }]);
  expect(details.usage).toEqual({ paidCents: 9000, projectCents: 9000, fundedCents: 9000 });
  const result = await f.ingest(csv(booking(1, "-100,00"), booking(2, "10,01")), {
    confirmed: ["2"],
  });
  expect(result.blocked).toEqual([{ number: "2", reason: "exceeds_payment" }]);
});

it("serializes concurrent confirmation requests and leaves the losing proposal editable", async () => {
  const f = await fixture();
  await f.ingest(csv(booking(1, "-100,00")));
  const [expense] = await f.expenses();
  const a = await f.plan("a");
  const b = await f.plan("b");
  const paths = await Promise.all([
    f.propose("a", expense.id, a, 6000, 6000),
    f.propose("b", expense.id, b, 6000, 6000),
  ]);
  const responses = await Promise.all(
    paths.map((path) => f.api(`${path}/bestaetigung`, "PUT", { version: 1 })),
  );
  expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
  const loser = responses.findIndex((response) => response.status === 409);
  expect(await responses[loser]?.json()).toEqual({ error: "exceeds_payment" });
  await match(
    await f.api(`${paths[loser]}/bestaetigung`, "PUT", {
      version: 1,
      correction: { itemId: loser ? b : a, projectCents: 4000, fundedCents: 4000 },
    }),
  );
  expect((await f.expenses())[0].availableCents).toBe(0);
});

it("preserves manual links, validates downloads and filters expenses by evidence", async () => {
  const f = await fixture();
  const rows = csv(booking(1, "-10,00"), booking(2, "-9,00"));
  const hash = sha256(png);
  await f.ingest(
    rows,
    {},
    receiptList(
      ["liste.png", "2026-03-01", "Rechnung", "Testladen", "", "10,00", "1", "", "", "", hash].join(
        ";",
      ),
    ),
  );
  const [expense, other] = await f.expenses();
  expect(expense.documented).toBe(false);
  const file = new File([new Uint8Array(png)], "test.png");
  const unknown = new File(["%PDF-1.7\nstartxref\n0\n%%EOF\n"], "probe.pdf");
  const request = () => f.form("/zahlungen/belege", { file: [file, unknown] });
  const uploaded = await match(await request(), 201);
  expect(uploaded.unknown).toHaveLength(1);
  expect(uploaded.receipts).toHaveLength(1);
  const [receipt] = uploaded.receipts;
  expect((await match(await request(), 201)).receipts[0].id).toBe(receipt.id);
  const download = await f.api(`/zahlungen/belege/${receipt.id}/datei`);
  expect(download.status).toBe(200);
  expect(Buffer.from(await download.arrayBuffer())).toEqual(png);
  expect(download.headers.get("content-disposition")).toContain("test.png");
  const amendment = receiptList(
    [
      "liste.png",
      "2026-03-01",
      "Rechnung",
      "Testladen",
      "",
      "10,00",
      "1",
      "Beilage",
      "",
      "",
      hash,
    ].join(";"),
  );
  expect((await f.expenses())[0].documented).toBe(true);
  const prior = await match(await f.upload(rows, undefined, receiptList()));
  await f.ingest(rows, {}, amendment);
  expect((await f.expenses())[0].documented).toBe(false);
  expect(
    await match(await f.upload(rows, { checksum: prior.checksum }, receiptList()), 409),
  ).toEqual({ error: "stale_preview" });

  await f.ingest(rows, {}, amendment.replace("Beilage", ""));
  const link = `/zahlungen/buchungen/${other.id}/belege/${receipt.id}`;
  await match(await f.api(link, "PUT", { version: other.version }));
  await f.ingest(rows, {}, receiptList());
  const undoc = await match(await f.api("/zahlungen/ausgaben?withoutReceipt=true"));
  expect(undoc.expenses.map((row: { id: string }) => row.id)).toEqual([expense.id]);
  expect(await match(await f.api(link, "DELETE", { version: other.version }), 409)).toEqual({
    error: "stale_version",
  });
  await match(await f.api(link, "DELETE", { version: other.version + 1 }));
  expect((await f.api(`/zahlungen/belege/${receipt.id}/datei`)).status).toBe(404);
  await match(
    await f.api(`/zahlungen/ausgaben/${expense.id}/begruendung`, "PUT", {
      version: expense.version,
      reason: "Interner Umbuchungsbeleg liegt nicht vor.",
    }),
  );
  expect((await f.expenses())[0].documented).toBe(true);
});

it("copies only expense positions, versions the plan and protects allocated positions", async () => {
  const f = await fixture();
  const source = await f.makeCase();
  await source.prepare();
  f.sqlite.run("UPDATE akte SET status = 'bewilligt' WHERE id = ?", [source.id]);
  const planPath = `/akten/${source.id}/kostenplan`;
  const copied = await match(
    await f.api(`${planPath}/aus-antrag`, "POST", { version: 0, applicationVersion: 4 }),
  );
  expect(copied).toMatchObject({ version: 1, items: [{ label: "Material", plannedCents: 100 }] });
  await f.ingest(csv(booking(1, "-100,00")));
  const [expense] = await f.expenses();
  const allocation = await f.propose(source.id, expense.id, copied.items[0].id, 100, 100);
  expect(await match(await f.api(planPath, "PUT", { version: 1, items: [] }), 409)).toEqual({
    error: "position_in_use",
  });
  await match(
    await f.api(allocation, "PUT", {
      version: 1,
      itemId: copied.items[0].id,
      projectCents: 95,
      fundedCents: 95,
    }),
  );
  expect(await match(await f.api(allocation, "DELETE", { version: 1 }), 409)).toEqual({
    error: "stale_version",
  });
  await match(await f.api(allocation, "DELETE", { version: 2 }));
  expect(await match(await f.api(planPath, "PUT", { version: 1, items: [] }))).toMatchObject({
    version: 2,
    items: [],
  });
});

it("rejects a valid writing token on every new API route", async () => {
  const f = await fixture();
  const { token } = await match(
    await f.api("/zugaenge", "POST", { name: "Testzugang", right: "schreiben" }),
    201,
  );
  const routes = [
    ["POST", "/zahlungen/import/vorschau"],
    ["POST", "/zahlungen/import"],
    ["GET", "/zahlungen/ausgaben"],
    ["GET", "/zahlungen/ausgaben/x"],
    ["PUT", "/zahlungen/ausgaben/x/begruendung"],
    ["POST", "/zahlungen/belege"],
    ["GET", "/zahlungen/belege/x/datei"],
    ["PUT", "/zahlungen/buchungen/x/belege/y"],
    ["DELETE", "/zahlungen/buchungen/x/belege/y"],
    ["GET", "/akten/a/kostenplan"],
    ["PUT", "/akten/a/kostenplan"],
    ["POST", "/akten/a/kostenplan/aus-antrag"],
    ["GET", "/akten/a/zuordnungen"],
    ["POST", "/akten/a/zuordnungen"],
    ["PUT", "/akten/a/zuordnungen/x"],
    ["PUT", "/akten/a/zuordnungen/x/bestaetigung"],
    ["DELETE", "/akten/a/zuordnungen/x"],
  ] as const;
  for (const [method, path] of routes) {
    await match(
      await f.app.request(`/api${path}`, {
        method,
        headers: {
          origin: "http://localhost:8210",
          authorization: `Bearer ${token}`,
          cookie: f.cookie,
        },
      }),
      401,
    );
  }
});

it("records allocations in the history of their case, without the payee", async () => {
  const f = await fixture();
  await f.ingest(csv(booking(1, "-100,00")));
  const [expense] = await f.expenses();
  const url = await f.propose("a", expense.id, await f.plan("a"), 9000, 9000);
  await match(await f.api(`${url}/bestaetigung`, "PUT", { version: 1 }));
  await match(await f.api(url, "DELETE", { version: 2 }));
  const { history } = await match(await f.api("/akten/a"));
  const entries = history.filter((entry: { action: string }) =>
    entry.action.startsWith("allocation_"),
  );
  expect(entries).toMatchObject([
    { action: "allocation_removed", details: { title: "1 (2026)" } },
    { action: "allocation_confirmed", details: { title: "1 (2026)" } },
    { action: "allocation_proposed", details: { title: "1 (2026)" } },
  ]);
});
