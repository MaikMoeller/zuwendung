import { afterEach, expect, it, vi } from "vitest";
import { loadOpen } from "./load-open.ts";

const listed = {
  id: "e",
  akteId: "a",
  akteName: "Testwiese",
  kind: "aufgabe",
  title: "Bericht",
  due: null,
  assignee: null,
};
const entry = { ...listed, doneAt: null, version: 1 };

/** Answers each path with its next answer, and the last one from then on */
const serve = (answers: Record<string, unknown[]>) => {
  const asked: string[] = [];
  vi.stubGlobal("fetch", async (path: string) => {
    asked.push(path);
    const queue = answers[path] ?? [];
    const body = queue.length > 1 ? queue.shift() : queue[0];
    return body ? Response.json(body) : Response.json({ error: "internal" }, { status: 500 });
  });
  return asked;
};
afterEach(() => vi.unstubAllGlobals());

const akte = (...entries: object[]) => ({ row: { status: "entwurf" }, entries });
const list = (...rows: object[]) => ({ rows, today: "2027-01-01", people: [], status: {} });

it("loads the list again if someone completed an entry in between", async () => {
  const asked = serve({
    "/api/fristen": [list(listed), list()],
    "/api/akten/a": [akte({ ...entry, doneAt: 123 })],
  });
  const { open, problems } = await loadOpen((rows) => rows);
  expect(open).toEqual([]);
  expect(problems).toEqual([]);
  expect(asked).toEqual(["/api/fristen", "/api/akten/a", "/api/fristen"]);
});

it("says so if list and case still differ, also if the entry is gone", async () => {
  for (const entries of [[{ ...entry, title: "Anders" }], []]) {
    const asked = serve({ "/api/fristen": [list(listed)], "/api/akten/a": [akte(...entries)] });
    expect((await loadOpen((rows) => rows)).problems).toEqual(["outdated"]);
    expect(asked).toHaveLength(4);
  }
});

it("names a case that fails to load and does not ask twice", async () => {
  const asked = serve({ "/api/fristen": [list(listed)] });
  const { open, problems } = await loadOpen((rows) => rows);
  expect(open).toHaveLength(1);
  expect(problems).toEqual(["incomplete"]);
  expect(asked).toHaveLength(2);
});

it("accepts an unchanged entry", async () => {
  serve({ "/api/fristen": [list(listed)], "/api/akten/a": [akte(entry)] });
  const { details, problems } = await loadOpen((rows) => rows);
  expect(problems).toEqual([]);
  expect(details.get("e")?.version).toBe(1);
});

it("offers no entry of a case that was discarded in between", async () => {
  const discarded = { row: { status: "verworfen" }, entries: [entry] };
  serve({ "/api/fristen": [list(listed)], "/api/akten/a": [discarded] });
  const { details, problems } = await loadOpen((rows) => rows);
  expect(problems).toEqual(["outdated"]);
  expect(details.has("e")).toBe(false);
});

it("names both if one case differs and another fails to load", async () => {
  const other = { ...listed, id: "f", akteId: "b" };
  serve({ "/api/fristen": [list(listed, other)], "/api/akten/a": [akte()] });
  expect((await loadOpen((rows) => rows)).problems).toEqual(["outdated", "incomplete"]);
});
