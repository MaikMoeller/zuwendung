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

const list = (...rows: object[]) => ({ rows, today: "2027-01-01", people: [], status: {} });

it("loads the list again if someone completed an entry in between", async () => {
  const asked = serve({
    "/api/fristen": [list(listed), list()],
    "/api/akten/a": [{ entries: [{ ...entry, doneAt: 123 }] }],
  });
  const { open, problem } = await loadOpen((rows) => rows);
  expect(open).toEqual([]);
  expect(problem).toBeNull();
  expect(asked).toEqual(["/api/fristen", "/api/akten/a", "/api/fristen"]);
});

it("says so if list and case still differ, also if the entry is gone", async () => {
  for (const entries of [[{ ...entry, title: "Anders" }], []]) {
    const asked = serve({ "/api/fristen": [list(listed)], "/api/akten/a": [{ entries }] });
    expect((await loadOpen((rows) => rows)).problem).toBe("outdated");
    expect(asked).toHaveLength(4);
  }
});

it("names a case that fails to load and does not ask twice", async () => {
  const asked = serve({ "/api/fristen": [list(listed)] });
  const { open, problem } = await loadOpen((rows) => rows);
  expect(open).toHaveLength(1);
  expect(problem).toBe("incomplete");
  expect(asked).toHaveLength(2);
});

it("accepts an unchanged entry", async () => {
  serve({ "/api/fristen": [list(listed)], "/api/akten/a": [{ entries: [entry] }] });
  const { details, problem } = await loadOpen((rows) => rows);
  expect(problem).toBeNull();
  expect(details.get("e")?.version).toBe(1);
});
