import { expect, it, vi } from "vitest";
import { match } from "../application/test-fixture.ts";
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
