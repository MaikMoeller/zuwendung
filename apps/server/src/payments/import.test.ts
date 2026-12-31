import { expect, it, vi } from "vitest";
import { match, png } from "../application/test-fixture.ts";
import { sha256 } from "./receipts.ts";
import { booking, csv, fixture, receiptList } from "./test-fixture.ts";

it("requires the same files and state, preserves protected changes and marks renumbered rows missing", async () => {
  const f = await fixture();
  await f.ingest(
    csv(
      booking(1, "-100,00"),
      booking(2, "-100,00"),
      booking(3, "-20,00"),
      booking(4, "-30,00"),
      booking(5, "-40,00"),
    ),
  );
  const original = await f.expenses();
  const item = await f.plan("a");
  for (const number of ["1", "3", "5"]) {
    const id = original.find((row: { number: string }) => row.number === number).id;
    const url = await f.propose("a", id, item, 1_000, 1_000);
    await match(await f.api(`${url}/bestaetigung`, "PUT", { version: 1 }));
  }

  const next = csv(
    booking(1, "-5,00"),
    booking(2, "-120,00"),
    booking(6, "-20,00"),
    booking(5, "-39,00"),
  );
  const preview = await match(await f.upload(next));
  expect(preview.rows).toMatchObject([
    { number: "1", state: "changed", requiresConfirmation: true, blocked: "exceeds_payment" },
    { number: "2", state: "changed", requiresConfirmation: false },
    { number: "6", state: "new" },
    { number: "5", state: "changed", requiresConfirmation: true },
  ]);
  expect(preview.missing).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ number: "3", kept: true }),
      expect.objectContaining({ number: "4", kept: false }),
    ]),
  );
  const options = { checksum: preview.checksum, confirmed: ["1"] };
  expect(await match(await f.upload(`${next}\r\n`, options), 409)).toEqual({
    error: "stale_preview",
  });
  expect(await match(await f.upload(next, options))).toMatchObject({
    blocked: [
      { number: "5", reason: "confirmation_required" },
      { number: "1", reason: "exceeds_payment" },
    ],
  });
  expect(await match(await f.upload(next, options), 409)).toEqual({ error: "stale_preview" });
  expect(await f.expenses()).toMatchObject([
    { number: "1", amountCents: 10_000, missing: false },
    { number: "2", amountCents: 12_000 },
    { number: "3", id: original[2].id, missing: true },
    { number: "5", amountCents: 4_000 },
    { number: "6", amountCents: 2_000, allocated: false },
  ]);
  await f.ingest(next, { confirmed: ["5"] });
  expect((await f.expenses())[3]).toMatchObject({ number: "5", amountCents: 3900 });
});

it("keeps donor names and receipts out of storage, the audit trail and logs", async () => {
  const f = await fixture();
  const logger = vi.spyOn(console, "error").mockImplementation(() => {});
  const output = vi.spyOn(console, "log").mockImplementation(() => {});
  const donor = "Invented Donor Fixture Only";
  const list = receiptList(
    [
      `${donor}.pdf`,
      "2026-03-01",
      "Test",
      donor,
      "",
      "10,00",
      "2",
      "",
      donor,
      "",
      "ab".repeat(32),
    ].join(";"),
  );
  try {
    const rows = csv(
      booking(1, "-40,00"),
      booking(2, "10,00", donor),
      booking(3, "5,00", donor),
      booking(4, "1,50", donor),
    );
    const { checksum, rows: preview } = await match(await f.upload(rows, undefined, list));
    expect(preview[1].name).toBe(donor);
    const committed = await match(
      await f.upload(
        rows,
        {
          checksum,
          income: [
            { number: "3", role: "foerderung", akteId: "a" },
            { number: "4", role: "erstattung", expenseNumber: "1" },
          ],
        },
        list,
      ),
    );
    expect(JSON.stringify(committed)).not.toContain(donor);
    expect(f.sqlite.query("SELECT role, name FROM payment ORDER BY number").all()).toEqual([
      { role: "ausgabe", name: "Testladen" },
      { role: "foerderung", name: "" },
      { role: "erstattung", name: "" },
    ]);
    expect(f.sqlite.query("SELECT * FROM receipt").all()).toEqual([]);
    const stored = JSON.stringify([
      f.sqlite.query("SELECT * FROM payment").all(),
      f.sqlite.query("SELECT * FROM protokoll").all(),
      logger.mock.calls,
      output.mock.calls,
    ]);
    expect(stored).not.toContain(donor);
    const invalid = await match(await f.upload(csv(booking(2, "bad", donor))), 400);
    expect(invalid).toEqual({ error: "invalid_csv", file: "bookings", line: 2, column: 5 });
  } finally {
    logger.mockRestore();
    output.mockRestore();
  }
});

it("rolls a whole import back if a newly selected refund exceeds the paid amount", async () => {
  const f = await fixture();
  const rows = csv(booking(1, "-40,00"), booking(2, "40,01"));
  const { checksum } = await match(await f.upload(rows));
  const result = await match(
    await f.upload(rows, {
      checksum,
      income: [{ number: "2", role: "erstattung", expenseNumber: "1" }],
    }),
    409,
  );
  expect(result).toEqual({ error: "exceeds_payment" });
  expect(await f.expenses()).toEqual([]);
});

const receiptRow = (bookings: string, issuer: string, hash: string) =>
  ["beleg.png", "2026-03-01", "Bon", issuer, "", "10,00", bookings, "", "", "", hash].join(";");

it("keeps receipts and files of a blocked booking and stores nobody from its new list", async () => {
  const f = await fixture();
  const hash = sha256(png);
  const income = [{ number: "2", role: "foerderung", akteId: "a" }];
  await f.ingest(
    csv(booking(1, "-100,00"), booking(2, "10,00")),
    { income },
    receiptList(receiptRow("1", "Testladen", hash)),
  );
  const [expense] = await f.expenses();
  const url = await f.propose("a", expense.id, await f.plan("a"), 9000, 9000);
  await match(await f.api(`${url}/bestaetigung`, "PUT", { version: 1 }));
  await match(
    await f.form("/zahlungen/belege", { file: new File([new Uint8Array(png)], "beleg.png") }),
    201,
  );
  const stored = () =>
    f.sqlite.query("SELECT issuer, content IS NOT NULL AS file FROM receipt").all();
  const before = stored();
  expect(before).toEqual([{ issuer: "Testladen", file: 1 }]);
  const donor = "Invented Donor Fixture Only";
  const next = csv(booking(1, "-95,00"), booking(2, "11,00", donor));
  const list = receiptList(
    receiptRow("1", donor, hash),
    receiptRow("1 2", donor, "ab".repeat(32)),
    receiptRow("2", donor, "cd".repeat(32)),
  );
  const { blocked } = await f.ingest(next, {}, list);
  expect(blocked).toHaveLength(2);
  expect(stored()).toEqual(before);
  await f.ingest(next, {}, receiptList());
  expect(stored()).toEqual(before);
  expect((await f.expenses())[0].documented).toBe(true);
});

it("previews exactly what the import accepts when a refund moves and an expense shrinks", async () => {
  const f = await fixture();
  await f.ingest(csv(booking(1, "-100,00"), booking(2, "-50,00"), booking(3, "10,00")), {
    income: [{ number: "3", role: "erstattung", expenseNumber: "1" }],
  });
  const [expense] = await f.expenses();
  const url = await f.propose("a", expense.id, await f.plan("a"), 9000, 9000);
  await match(await f.api(`${url}/bestaetigung`, "PUT", { version: 1 }));

  const both = csv(booking(1, "-95,00"), booking(2, "-50,00"), booking(3, "5,00"));
  const preview = await match(await f.upload(both));
  expect(preview.rows.map((row: { blocked: string | null }) => row.blocked)).toEqual([
    null,
    null,
    null,
  ]);
  expect((await f.expenses())[0]).toMatchObject({ amountCents: 10_000, paidCents: 9000 });

  const moved = csv(booking(1, "-90,00"), booking(2, "-50,00"), booking(3, "10,00"));
  const result = await f.ingest(moved, {
    income: [{ number: "3", role: "erstattung", expenseNumber: "2" }],
    confirmed: ["1", "3"],
  });
  expect(result.blocked).toEqual([]);
  expect(await f.expenses()).toMatchObject([
    { number: "1", paidCents: 9000 },
    { number: "2", paidCents: 4000 },
  ]);
});

it("does not confirm a proposal for an expense that left the import", async () => {
  const f = await fixture();
  await f.ingest(csv(booking(1, "-100,00")));
  const [expense] = await f.expenses();
  const url = await f.propose("a", expense.id, await f.plan("a"), 9000, 9000);
  await f.ingest(csv(booking(2, "-1,00")));
  expect(await match(await f.api(`${url}/bestaetigung`, "PUT", { version: 1 }), 409)).toEqual({
    error: "payment_missing",
  });
});

const listed = (bookings: string, hash: string, match = "") =>
  ["beleg.png", "2026-03-01", "Bon", "Testladen", "", "10,00", bookings, match, "", "", hash].join(
    ";",
  );
const allocated = async (f: Awaited<ReturnType<typeof fixture>>) => {
  const [expense] = await f.expenses();
  const url = await f.propose("a", expense.id, await f.plan("a"), 9000, 9000);
  await match(await f.api(`${url}/bestaetigung`, "PUT", { version: 1 }));
  await match(
    await f.form("/zahlungen/belege", { file: new File([new Uint8Array(png)], "beleg.png") }),
    201,
  );
};

it.each([
  ["blocked", [booking(1, "-95,00"), booking(2, "-50,00")]],
  ["missing", [booking(2, "-50,00")]],
])("keeps the evidence of a %s booking when the list moves its receipt", async (_, rows) => {
  const f = await fixture();
  const hash = sha256(png);
  await f.ingest(
    csv(booking(1, "-100,00"), booking(2, "-50,00")),
    {},
    receiptList(listed("1", hash)),
  );
  await allocated(f);
  await f.ingest(csv(...rows), {}, receiptList(listed("2", hash, "Beilage")));
  // The receipt has one set of details, so it cannot be a mere enclosure for the second booking
  expect(await f.expenses()).toMatchObject([
    { number: "1", documented: true },
    { number: "2", documented: false },
  ]);
  await f.ingest(csv(...rows), {}, receiptList(listed("2", hash)));
  expect(await f.expenses()).toMatchObject([
    { number: "1", documented: true },
    { number: "2", documented: true },
  ]);
});

it("keeps an uploaded receipt when the list moves it to a blocked booking", async () => {
  const f = await fixture();
  const hash = sha256(png);
  await f.ingest(
    csv(booking(1, "-100,00"), booking(2, "-50,00")),
    {},
    receiptList(listed("2", hash)),
  );
  await allocated(f);
  const rows = csv(booking(1, "-95,00"), booking(2, "-50,00"));
  const { blocked } = await f.ingest(rows, {}, receiptList(listed("1", hash)));
  expect(blocked).toEqual([{ number: "1", reason: "confirmation_required" }]);
  expect(await f.expenses()).toMatchObject([
    { number: "1", documented: false },
    { number: "2", documented: true },
  ]);

  await f.ingest(rows, { confirmed: ["1"] }, receiptList(listed("1", hash)));
  expect(await f.expenses()).toMatchObject([
    { number: "1", documented: true },
    { number: "2", documented: false },
  ]);
});

it("keeps the evidence of another year when its list names the same receipt", async () => {
  const f = await fixture();
  const hash = sha256(png);
  const first = csv(booking(1, "-100,00"));
  await f.ingest(first, {}, receiptList(listed("1", hash)));
  await allocated(f);
  const later = csv(booking(1, "-20,00").replace("2026", "2027"));
  await f.ingest(later, {}, receiptList(listed("1", hash, "Beilage")));
  const documented = async () =>
    (await f.expenses()).map((row: { year: number; documented: boolean }) => [
      row.year,
      row.documented,
    ]);
  expect((await documented()).sort()).toEqual([
    [2026, true],
    [2027, false],
  ]);
  await f.ingest(first, {}, receiptList(listed("1", hash, "Beilage")));
  expect((await documented()).sort()).toEqual([
    [2026, false],
    [2027, false],
  ]);
});

it("takes a receipt from an imported booking when the list only names a blocked one", async () => {
  const f = await fixture();
  const hash = sha256(png);
  await f.ingest(
    csv(booking(1, "-100,00"), booking(2, "-50,00")),
    {},
    receiptList(listed("1 2", hash)),
  );
  await allocated(f);
  await f.ingest(
    csv(booking(1, "-95,00"), booking(2, "-50,00")),
    {},
    receiptList(listed("1", hash)),
  );
  expect(await f.expenses()).toMatchObject([
    { number: "1", documented: true },
    { number: "2", documented: false },
  ]);
});

it("leaves an allocated expense alone when it turns into an income nobody has chosen", async () => {
  const f = await fixture();
  await f.ingest(csv(booking(1, "-100,00")));
  await allocated(f);
  const before = await f.expenses();
  const { blocked } = await f.ingest(csv(booking(1, "100,00")));
  expect(blocked).toEqual([{ number: "1", reason: "income_selection_required" }]);
  expect(await f.expenses()).toEqual(before);
});

it("names the person who explained a missing receipt", async () => {
  const f = await fixture();
  await f.ingest(csv(booking(1, "-100,00")));
  const [{ id, version }] = await f.expenses();
  const { payment } = await match(
    await f.api(`/zahlungen/ausgaben/${id}/begruendung`, "PUT", { version, reason: "Verloren" }),
  );
  expect(f.sqlite.query("SELECT name FROM user").all()).toContainEqual({
    name: payment.noReceiptBy,
  });
});

it("keeps old evidence until the blocked booking takes over, even if a missing one holds it", async () => {
  const f = await fixture();
  const hash = sha256(png);
  const rows = [booking(1, "-100,00"), booking(2, "-50,00"), booking(3, "-30,00")];
  await f.ingest(csv(...rows), {}, receiptList(listed("2 3", hash)));
  await allocated(f);
  const third = (await f.expenses()).find((row: { number: string }) => row.number === "3");
  const { items } = await match(await f.api("/akten/a/kostenplan"));
  await f.propose("a", third.id, items[0].id, 1000, 1000);
  await f.ingest(
    csv(booking(1, "-95,00"), booking(2, "-50,00")),
    {},
    receiptList(listed("1", hash)),
  );
  expect(await f.expenses()).toMatchObject([
    { number: "1", documented: false },
    { number: "2", documented: true },
    { number: "3", documented: true },
  ]);
});

it("keeps the details of a receipt uploaded by hand when another year lists it", async () => {
  const f = await fixture();
  const hash = sha256(png);
  await f.ingest(csv(booking(1, "-100,00")));
  const [expense] = await f.expenses();
  await match(
    await f.form("/zahlungen/belege", {
      file: new File([new Uint8Array(png)], "beleg.png"),
      links: JSON.stringify([{ sha256: hash, paymentId: expense.id }]),
    }),
    201,
  );
  expect((await f.expenses())[0].documented).toBe(true);
  const later = csv(booking(1, "-20,00").replace("2026", "2027"));
  await f.ingest(later, {}, receiptList(listed("1", hash, "Beilage")));
  const old = (await f.expenses()).find((row: { year: number }) => row.year === 2026);
  expect(old.documented).toBe(true);
});
