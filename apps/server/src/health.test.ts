import { expect, it } from "vitest";
import { fixture } from "./app-test-fixture.ts";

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
