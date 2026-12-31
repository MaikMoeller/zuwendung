import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { migrationSource, target } from "./migrations.ts";

it("embeds every Drizzle migration in order", () => {
  expect(readFileSync(target, "utf8").replaceAll("\r\n", "\n")).toBe(migrationSource());
});
