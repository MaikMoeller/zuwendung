import { expect, it } from "vitest";
import {
  byUrgency,
  type Detail,
  daysUntil,
  filterRows,
  isOverdue,
  nobody,
  noticeBody,
  originOf,
  sameAmount,
  tickOf,
} from "./model.ts";
import type { Entry, Row } from "./types.ts";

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

/** The entry as its case knows it, unchanged since the list was loaded */
const detail = (of: Row, changes: Partial<Entry> = {}): Detail => ({
  title: of.title ?? "",
  due: of.due,
  assignee: of.assignee,
  doneAt: null,
  version: 3,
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

it("puts overdue entries first and those without a date last", () => {
  const rows = [
    row("undated", { kind: "aufgabe", due: null }),
    row("application", { kind: "antragsfrist", title: null, due: "2027-02-01" }),
    row("task", { kind: "aufgabe", due: "2027-01-15" }),
    row("today", { due: "2027-01-01" }),
    row("past", { due: "2026-12-01" }),
    row("far", { due: "9999-12-31" }),
  ];
  expect(byUrgency(rows).map(({ id }) => id)).toEqual([
    "past",
    "today",
    "task",
    "application",
    "far",
    "undated",
  ]);
  expect(rows[0]?.id).toBe("undated");
});

it("counts whole days, also over the change to summer time", () => {
  expect(daysUntil("2027-01-08", "2027-01-01")).toBe(7);
  expect(daysUntil("2026-12-29", "2027-01-01")).toBe(-3);
  expect(daysUntil("2027-03-29", "2027-03-27")).toBe(2);
});

it("names whose date it is and never guesses", () => {
  const application = row("application", { kind: "antragsfrist", title: null });
  expect(originOf(application, undefined)).toBe("giver");
  expect(originOf(row("own"), detail(row("own")))).toBe("own");
  expect(originOf(row("duty"), detail(row("duty"), { obligationId: "o" }))).toBe("giver");
  expect(originOf(row("lost"), undefined)).toBe("unknown");
});

it("offers to tick off only what the existing call completes", () => {
  expect(tickOf(row("own"), detail(row("own")))).toEqual({ version: 3 });
  expect(tickOf(row("duty"), detail(row("duty"), { obligationId: "o" }))).toBeNull();
  expect(tickOf(row("lost"), undefined)).toBeNull();
  const application = row("application", { kind: "antragsfrist" });
  expect(tickOf(application, detail(application))).toBeNull();
});

// List and case are two requests, so someone else may have changed the entry in between.
it("does not tick off an entry that no longer is what the list shows", () => {
  const alpha = { id: "p1", name: "Alpha" };
  const shown = row("own", { assignee: alpha });
  expect(tickOf(shown, detail(shown, { assignee: { ...alpha, name: "Neu" } }))).not.toBeNull();
  for (const changes of [
    { title: "Anders" },
    { due: null },
    { assignee: null },
    { assignee: { id: "p2", name: "Alpha" } },
    { doneAt: 1 },
  ])
    expect(tickOf(shown, detail(shown, changes)), JSON.stringify(changes)).toBeNull();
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
