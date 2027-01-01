import { Database } from "bun:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { fixture } from "./app-test-fixture.ts";
import { checkReadable, openDatabase } from "./db/open.ts";

it("reports live and ready while the database can be read", async () => {
  const { api, sqlite } = fixture();
  try {
    expect((await api("/livez")).status).toBe(200);
    for (const path of ["/readyz", "/health"]) {
      const response = await api(path);
      expect(response.status, path).toBe(200);
      expect(await response.json()).toEqual({ status: "ok", checks: { database: "ok" } });
      expect(response.headers.get("cache-control")).toBe("no-store");
    }
  } finally {
    sqlite.close();
  }
});

it("stays live but is not ready when the database cannot be read, without error details", async () => {
  const { api, sqlite } = fixture();
  sqlite.close();
  expect((await api("/livez")).status).toBe(200);
  for (const path of ["/readyz", "/health"]) {
    const response = await api(path);
    expect(response.status, path).toBe(503);
    expect(await response.json()).toEqual({
      status: "unavailable",
      checks: { database: "failed" },
    });
  }
});

it("gives up quickly on a locked database and keeps the normal waiting time", () => {
  const directory = mkdtempSync(join(tmpdir(), "zuwendung-health-"));
  const path = join(directory, "test.sqlite");
  const { db, sqlite } = openDatabase(path);
  // Without WAL a writer can lock out readers.
  sqlite.exec("PRAGMA journal_mode = DELETE");
  const other = new Database(path);
  try {
    other.exec("BEGIN EXCLUSIVE");
    const start = performance.now();
    expect(() => checkReadable(db)).toThrow();
    expect(performance.now() - start).toBeLessThan(2000);
    other.exec("ROLLBACK");
    checkReadable(db);
    expect(sqlite.query("PRAGMA busy_timeout").get()).toEqual({ timeout: 5000 });
  } finally {
    other.close();
    sqlite.close();
    Bun.gc(true);
    rmSync(directory, { recursive: true, force: true, maxRetries: 5 });
  }
});
