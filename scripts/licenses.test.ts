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

it("finds texts in subfolders and in comments of copied code", () => {
  const dir = addPackage("lib", { name: "lib", license: "MIT" }, { LICENSE: "Main terms" });
  addPackage(
    "lib/vendor",
    {},
    {
      "CopyrightNotice.txt": "Vendor terms",
      "a.js": "/* Copyright Testperson Beta */\ncode();\n/* plain comment */",
      "b.mjs": "// (C) 2014 Testperson Gamma\n// Provided as is\ncode();",
    },
  );
  addPackage("lib/node_modules/other", { name: "other" }, { LICENSE: "Other terms" });
  const notice = packageNotice(dir);
  for (const text of ["Main terms", "Vendor terms", "Testperson Beta", "Testperson Gamma"]) {
    expect(notice).toContain(text);
  }
  expect(notice).toContain("Provided as is");
  expect(notice).not.toContain("plain comment");
  expect(notice).not.toContain("Other terms");
  expect(packageNotice(dir, { embedded: false })).not.toContain("Testperson Beta");
});

it("keeps the license chapter of a readme when it names a copyright holder", () => {
  const notice = (readme: string) =>
    packageNotice(
      addPackage("fork", { name: "fork", license: "MIT" }, { LICENSE: "x", "README.md": readme }),
    );
  const credited = notice(
    "# Fork\nUsage\n## License\nMIT\n## Original\nCopyright Testperson Delta",
  );
  expect(credited).toContain("Copyright Testperson Delta");
  expect(credited).not.toContain("Usage");
  expect(notice("# Fork\n## License\nsee file")).not.toContain("see file");
});

it("prints the standard terms when a package ships none", () => {
  const notice = (license?: string) =>
    packageNotice(addPackage("bare", { name: "bare", ...(license ? { license } : {}) }));
  expect(notice("MIT")).toContain("Permission is hereby granted");
  expect(notice("Apache-2.0")).toContain("TERMS AND CONDITIONS FOR USE");
  expect(() => notice("BSD-3-Clause")).toThrow("has no standard text here");
  expect(() => notice()).toThrow("bare does not name a license");
});
