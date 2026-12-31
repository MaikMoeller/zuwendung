import { expect, it } from "vitest";
import { parseBookings, parseReceiptList } from "./payment-import.ts";

const bytes = (text: string) => new TextEncoder().encode(text);
const bookings = "Nr;Datum;Name;Zweck;Betrag;Konto;Status;Hinweis;Kontostand";
const receipts =
  "Datei;Belegdatum;Art;Aussteller;Nummer;Betrag;Buchungen;Abgleich;Hinweis;Originalname;SHA-256";
const hash = "ab".repeat(32);

it("reads BOM, CRLF, escaped quotes, semicolons and line breaks in quoted fields", () => {
  const csv = [
    bookings,
    '01;2028-02-29;"Test ""A""; intern";"A\r\nB";-1234,56;TEST;prüfen;;567,89',
    "02;2028-03-01;;;0,00;TEST;;;567,89",
    "03;2028-03-02;;;123,45;FEHL;;;691,34",
    "",
  ].join("\r\n");
  expect(parseBookings(bytes(`\uFEFF${csv}`))).toEqual({
    year: 2028,
    numbers: new Set(["01", "02", "03"]),
    skipped: 2,
    bookings: [
      {
        number: "01",
        date: "2028-02-29",
        name: 'Test "A"; intern',
        purpose: "A\nB",
        amountCents: -123456,
        account: "TEST",
        checked: false,
        hint: "",
      },
    ],
  });
});

it.each([
  ["1;2027-02-29;Private Test Cell;;-0,01;TEST;;;0,00", 2, 2],
  ["1;2028-01-01;Private Test Cell;;-90071992547409,92;TEST;;;0,00", 2, 5],
  ['1;2028-01-01;"Private Test Cell"x;;-0,01;TEST;;;0,00', 2, 3],
  ["1;2028-01-01;;;-0,01;TEST;;;0,00\n1;2028-01-02;;;-0,01;TEST;;;0,00", 3, 1],
  ["1;2028-01-01;;;-0,01;TEST;;;0,00\n2;2027-01-02;;;0,00;FEHL;;;0,00", 3, 2],
  ["1;2028-01-01;;;-0,01;TEST;;;0,00;other", 2, 10],
])("rejects malformed or inconsistent input with a cell location", (row, line, column) => {
  expect(parseBookings(bytes(`${bookings}\n${row}`))).toEqual({
    error: "invalid_csv",
    line,
    column,
  });
});

it("points to invalid UTF-8 even after a valid replacement character", () => {
  const csv = bytes(`${bookings}\n1;2028-01-01;\uFFFD;a;-0,01;TEST;;;0,00`);
  csv[bookings.length + bytes("\n1;2028-01-01;\uFFFD;").length] = 0xff;
  expect(parseBookings(csv)).toEqual({ error: "invalid_csv", line: 2, column: 4 });
});

it("accepts the largest exact cent value", () => {
  expect(
    parseBookings(bytes(`${bookings}\n1;2028-01-01;;;90071992547409,91;TEST;;;0,00`)),
  ).toMatchObject({ bookings: [{ amountCents: Number.MAX_SAFE_INTEGER }] });
});

it("parses receipt amounts and references, and identifies a bad reference by column", () => {
  const prefix = `${receipts}\nTest.pdf;2028-05-01;Rechnung;Teststelle;A-1;50,01;`;
  const suffix = `;Beilage;;Test.pdf;${hash.toUpperCase()}`;
  expect(parseReceiptList(bytes(`${prefix}01, 02${suffix}`), new Set(["01", "02"]))).toMatchObject({
    receipts: [{ amountCents: 5001, bookings: ["01", "02"], sha256: hash }],
  });
  expect(parseReceiptList(bytes(`${prefix}03${suffix}`), new Set(["01"]))).toEqual({
    error: "invalid_csv",
    line: 2,
    column: 7,
  });
});

it("reads lettered numbers, space separated references and a receipt from the year before", () => {
  const rows = ["B001;2028-01-02;;;-0,01;TEST;ok;;0,00", "B002;2028-01-03;;;-0,01;TEST;ok;;0,00"];
  const parsed = parseBookings(bytes([bookings, ...rows].join("\n")));
  if ("error" in parsed) throw new Error("Expected bookings");
  expect([...parsed.numbers]).toEqual(["B001", "B002"]);
  const line = `Test.pdf;2027-12-30;Rechnung;Teststelle;A-1;0,02;B001 B002;;;Test.pdf;${hash}`;
  expect(parseReceiptList(bytes(`${receipts}\n${line}`), parsed.numbers)).toMatchObject({
    receipts: [{ date: "2027-12-30", bookings: ["B001", "B002"] }],
  });
});
