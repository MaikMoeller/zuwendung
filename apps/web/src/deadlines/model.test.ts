import { expect, it } from "vitest";
import { filterRows, isOverdue, nobody, noticeBody, sameAmount, upcoming } from "./model.ts";
import type { Row } from "./types.ts";

const row = (id: string, changes: Partial<Row> = {}): Row => ({
  id,
  akteId: "a",
  akteName: "Testwiese",
  kind: "frist",
  title: id,
  due: "2027-02-01",
  assignee: null,
  ...changes,
});

it("treats only past dates as overdue", () => {
  expect(isOverdue("2027-01-01", "2027-01-02")).toBe(true);
  expect(isOverdue("2027-01-02", "2027-01-02")).toBe(false);
  expect(isOverdue(null, "2027-01-02")).toBe(false);
});

it("filters by person, also by nobody", () => {
  const rows = [row("one", { assignee: { id: "p1", name: "Alpha" } }), row("two")];
  const ids = (person?: string) => filterRows(rows, person).map(({ id }) => id);
  expect(ids()).toEqual(["one", "two"]);
  expect(ids("p1")).toEqual(["one"]);
  expect(ids(nobody)).toEqual(["two"]);
  expect(ids("gone")).toEqual([]);
});

it("takes application dates only from the open rows", () => {
  const leads = [{ id: "l", name: "Treffer", deadline: "2027-03-01" }];
  const rows = [
    row("application", { kind: "antragsfrist", title: null, due: "2027-02-01" }),
    row("task", { kind: "aufgabe", due: "2027-01-15" }),
    row("past", { due: "2026-12-01" }),
    row("undated", { kind: "aufgabe", due: null }),
  ];
  expect(upcoming(leads, rows, "2027-01-01").map(({ day, title }) => [day, title])).toEqual([
    ["2027-01-15", "task"],
    ["2027-02-01", null],
    ["2027-03-01", null],
  ]);
  expect(upcoming(leads, rows, "2027-01-01", 1)).toHaveLength(1);
});

it("leaves out a submitted case, which has no open application date", () => {
  const rows = [row("report", { akteId: "submitted", title: "Bericht" })];
  expect(upcoming([], rows, "2027-01-01").map(({ id, title }) => [id, title])).toEqual([
    ["submitted", "Bericht"],
  ]);
  expect(upcoming([], [], "2027-01-01")).toEqual([]);
});

const empty = { granted: "", date: "", reference: "  ", periodFrom: "", periodTo: "" };

it("sends missing notice details as unknown and amounts in cents", () => {
  expect(noticeBody(empty)).toEqual({
    body: { grantedCents: null, date: null, reference: null, periodFrom: null, periodTo: null },
  });
  expect(noticeBody({ ...empty, granted: "1.234,56" })).toMatchObject({
    body: { grantedCents: 123456 },
  });
});

it("rejects unreadable amounts and a period that ends before it starts", () => {
  expect(noticeBody({ ...empty, granted: "12.3" })).toEqual({ error: "amount" });
  expect(noticeBody({ ...empty, periodFrom: "2027-02-01", periodTo: "2027-01-01" })).toEqual({
    error: "period",
  });
});

it("compares amounts by value", () => {
  expect(sameAmount("1234,5", "1.234,50")).toBe(true);
  expect(sameAmount("", "0")).toBe(false);
  expect(sameAmount("abc", "abc ")).toBe(true);
});
