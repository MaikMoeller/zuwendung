import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { packageNotice, productionPackages } from "./licenses.ts";

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "zuwendung-licenses-"));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const addPackage = (path: string, manifest: object, files: Record<string, string> = {}) => {
  const dir = join(root, path);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "package.json"), JSON.stringify({ version: "1.0.0", ...manifest }));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
  return dir;
};

it("follows production dependencies, but not development ones", () => {
  const app = addPackage("app", {
    name: "app",
    dependencies: { direct: "1" },
    optionalDependencies: { absent: "1" },
    devDependencies: { tool: "1" },
  });
  addPackage("node_modules/direct", { name: "direct", dependencies: { nested: "1" } });
  addPackage("node_modules/direct/node_modules/nested", { name: "nested" });
  addPackage("node_modules/tool", { name: "tool" });

  expect(productionPackages([app]).map((dir) => basename(dir))).toEqual(["direct", "nested"]);
});

it("fails on a dependency that is not installed", () => {
  const app = addPackage("app", { name: "app", dependencies: { missing: "1" } });
  expect(() => productionPackages([app])).toThrow("app needs missing");
});

it("keeps license and notice texts", () => {
  const dir = addPackage(
    "lib",
    { name: "lib", license: "MIT", author: { name: "Testperson Alpha" } },
    { "LICENSE.md": "Copyright Testperson Alpha", NOTICE: "Based on Beispiel", "index.js": "code" },
  );
  const notice = packageNotice(dir);
  expect(notice).toContain("lib 1.0.0 (MIT)");
  expect(notice).toContain("Copyright Testperson Alpha");
  expect(notice).toContain("Based on Beispiel");
  expect(notice).not.toContain("code");
});

it("says so when a package ships no license file and fails without a license", () => {
  expect(packageNotice(addPackage("bare", { name: "bare", license: "MIT" }))).toContain(
    "ships no license file",
  );
  expect(() => packageNotice(addPackage("unknown", { name: "unknown" }))).toThrow(
    "unknown does not name a license",
  );
});
