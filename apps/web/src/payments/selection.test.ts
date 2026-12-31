import { expect, it } from "vitest";
import { noChoices, selection } from "./selection.ts";
import type { Preview, Row } from "./types.ts";

const row = (number: string, more: Partial<Row>): Row => ({
  number,
  date: "2026-03-01",
  name: "",
  purpose: "",
  amountCents: 1000,
  id: null,
  role: null,
  state: "new",
  requiresConfirmation: false,
  blocked: null,
  ...more,
});
const preview = (...rows: Row[]): Preview => ({
  checksum: "c",
  year: 2026,
  skipped: 0,
  rows,
  missing: [],
});

it("confirms a stored income by giving it a new target, but a changed one only by its box", () => {
  const rows = preview(
    row("1", { id: "a", state: "unchanged" }),
    row("2", { id: "b", state: "changed", requiresConfirmation: true }),
    row("3", {}),
    row("4", { id: "d", state: "unchanged" }),
  );
  const role = { 1: "foerderung", 2: "foerderung", 3: "foerderung" };
  const target = { 1: "x", 2: "x", 3: "x" };
  expect(selection(rows, { confirmed: {}, role, target })?.confirmed).toEqual(["1"]);
  expect(selection(rows, { confirmed: { 2: true }, role, target })?.confirmed).toEqual(["1", "2"]);
});

it("needs a target for every chosen income", () => {
  expect(selection(preview(row("1", {})), { ...noChoices, role: { 1: "erstattung" } })).toBeNull();
});
