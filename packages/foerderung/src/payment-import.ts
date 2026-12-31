import { type CsvError, csvError, csvRows } from "./csv.ts";

export { maxCsvBytes } from "./csv.ts";

const bookingHeader = [
  "Nr",
  "Datum",
  "Name",
  "Zweck",
  "Betrag",
  "Konto",
  "Status",
  "Hinweis",
  "Kontostand",
];
const receiptHeader = [
  "Datei",
  "Belegdatum",
  "Art",
  "Aussteller",
  "Nummer",
  "Betrag",
  "Buchungen",
  "Abgleich",
  "Hinweis",
  "Originalname",
  "SHA-256",
];

const day = (input: string) => {
  if (!/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(input)) return false;
  const parsed = new Date(input);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === input;
};

const cents = (input: string) => {
  if (!/^-?\d+,\d{2}$/.test(input)) return null;
  const digits = input.replace(",", "");
  // Avoid constructing a large integer from malformed or out-of-range input.
  const value = Number(digits.replace(/^(-?)0+(?=\d)/, "$1"));
  return Number.isSafeInteger(value) ? value : null;
};

const bookingNumber = /^\d{1,100}$/;

export type Booking = {
  number: string;
  date: string;
  name: string;
  purpose: string;
  amountCents: number;
  account: string;
  checked: boolean;
  hint: string;
};

export const parseBookings = (
  bytes: Uint8Array,
): { year: number; bookings: Booking[]; numbers: Set<string>; skipped: number } | CsvError => {
  const rows = csvRows(bytes, bookingHeader);
  if ("error" in rows) return rows;
  const first = rows[0]?.cells[1] ?? "";
  if (!day(first)) return csvError(2, 2);
  const year = first.slice(0, 4);
  const numbers = new Set<string>();
  const bookings: Booking[] = [];
  for (const { line, cells } of rows) {
    const [
      number = "",
      date = "",
      name = "",
      purpose = "",
      amount = "",
      account = "",
      status = "",
      hint = "",
      balance = "",
    ] = cells;
    if (!bookingNumber.test(number) || numbers.has(number)) return csvError(line, 1);
    if (!day(date) || !date.startsWith(year)) return csvError(line, 2);
    const amountCents = cents(amount);
    if (amountCents === null) return csvError(line, 5);
    if (!account.trim()) return csvError(line, 6);
    if (cents(balance) === null) return csvError(line, 9);
    numbers.add(number);
    if (account !== "FEHL" && amountCents !== 0)
      bookings.push({
        number,
        date,
        name,
        purpose,
        amountCents,
        account,
        checked: status !== "prüfen",
        hint,
      });
  }
  return { year: Number(year), bookings, numbers, skipped: rows.length - bookings.length };
};

export type ListedReceipt = {
  sha256: string;
  listName: string;
  date: string | null;
  kind: string | null;
  issuer: string | null;
  number: string | null;
  amountCents: number | null;
  match: string | null;
  hint: string;
  bookings: string[];
};

export const parseReceiptList = (
  bytes: Uint8Array,
  year: number,
  numbers: ReadonlySet<string>,
): { receipts: ListedReceipt[] } | CsvError => {
  const rows = csvRows(bytes, receiptHeader);
  if ("error" in rows) return rows;
  const hashes = new Set<string>();
  const receipts: ListedReceipt[] = [];
  for (const { line, cells } of rows) {
    const [
      listName = "",
      date = "",
      kind = "",
      issuer = "",
      number = "",
      amount = "",
      links = "",
      match = "",
      hint = "",
      ,
      hash = "",
    ] = cells;
    if (!listName.trim()) return csvError(line, 1);
    if (date && (!day(date) || Number(date.slice(0, 4)) !== year)) return csvError(line, 2);
    const amountCents = amount ? cents(amount) : null;
    if (amount && amountCents === null) return csvError(line, 6);
    const bookings = links.trim() ? links.split(",").map((link) => link.trim()) : [];
    if (bookings.some((link) => !numbers.has(link)) || new Set(bookings).size !== bookings.length)
      return csvError(line, 7);
    const sha256 = hash.toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(sha256) || hashes.has(sha256)) return csvError(line, 11);
    hashes.add(sha256);
    receipts.push({
      sha256,
      listName,
      date: date || null,
      kind: kind || null,
      issuer: issuer || null,
      number: number || null,
      amountCents,
      match: match || null,
      hint,
      bookings,
    });
  }
  return { receipts };
};
