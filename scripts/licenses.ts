/**
 * Prints the license texts of all production dependencies. The image contains them only as bundled
 * code, so their notices have to travel along as a file (Containerfile).
 * A package that is only installed as a peer dependency is not found, list it in the workspace.
 */
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { basename, dirname, join } from "node:path";

type Manifest = {
  name: string;
  version: string;
  license?: string;
  author?: string | { name?: string };
  repository?: string | { url?: string };
  dependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
};

const licenseFile = /^(licen[cs]e|copying|notice|copyright)/i;
const comment = /\/\*[\s\S]*?\*\/|(?:^[ \t]*\/\/.*(?:\r?\n|$))+/gm;
const embeddedLicense = /copyright|@licen[cs]e|licensed under|MIT licen[cs]e|\(c\) \d{4}/i;
const mitTerms = `Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
associated documentation files (the "Software"), to deal in the Software without restriction,
including without limitation the rights to use, copy, modify, merge, publish, distribute,
sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial
portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT
NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES
OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;

const readManifest = (dir: string): Manifest =>
  JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));

const resolvePackage = (name: string, from: string): string | null => {
  const candidate = join(from, "node_modules", name);
  if (existsSync(join(candidate, "package.json"))) return realpathSync(candidate);
  const parent = dirname(from);
  return parent === from ? null : resolvePackage(name, parent);
};

/** Directories of all packages the workspaces need at run time, without the workspaces themselves */
export const productionPackages = (workspaces: readonly string[]): string[] => {
  const seen = new Set<string>();
  const visit = (dir: string) => {
    const { name, dependencies = {}, optionalDependencies = {} } = readManifest(dir);
    for (const dependency of Object.keys({ ...dependencies, ...optionalDependencies })) {
      const found = resolvePackage(dependency, dir);
      if (!found && dependency in optionalDependencies) continue;
      if (!found) throw new Error(`${name} needs ${dependency}, which is not installed`);
      if (seen.has(found)) continue;
      seen.add(found);
      visit(found);
    }
  };
  for (const workspace of workspaces) visit(realpathSync(workspace));
  return [...seen].filter((dir) => !readManifest(dir).name.startsWith("@zuwendung/"));
};

const packageFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "node_modules" ? [] : packageFiles(path);
    return entry.isFile() ? [path] : [];
  });

/** License comments of code a package copied from elsewhere, which its license file leaves out */
const embeddedNotices = (files: readonly string[]) =>
  files
    .filter((path) => /\.[cm]?js$/.test(path))
    .flatMap((path) => readFileSync(path, "utf8").match(comment) ?? [])
    .filter((text) => embeddedLicense.test(text))
    .map((text) => text.trim());

/** License chapters of readme files, where forks tend to credit the original */
const readmeNotices = (files: readonly string[]) =>
  files
    .filter((path) => /^readme(\.|$)/i.test(basename(path)))
    .map((path) => readFileSync(path, "utf8"))
    .map((text) => text.slice(text.match(/^#+ .*licen[cs]e/im)?.index ?? text.length).trim())
    .filter((text) => /copyright|©/i.test(text));

const standardTerms = (name: string, license: string): string => {
  if (license === "MIT") return mitTerms;
  if (license === "Apache-2.0") return readFileSync("scripts/apache-2.0.txt", "utf8");
  throw new Error(`${name} ships no license file and ${license} has no standard text here`);
};

const origin = ({ author, repository }: Manifest) =>
  [
    typeof author === "string" ? author : author?.name,
    typeof repository === "string" ? repository : repository?.url,
  ].filter((text) => text !== undefined);

export const packageNotice = (dir: string, { embedded = true } = {}): string => {
  const manifest = readManifest(dir);
  const { name, version, license } = manifest;
  if (!license) throw new Error(`${name} does not name a license`);
  const files = packageFiles(dir);
  const texts = files
    .filter((path) => licenseFile.test(basename(path)) && !/\.[cm]?[jt]s(\.map)?$/.test(path))
    .map((path) => readFileSync(path, "utf8").trim());
  return [
    `${name} ${version} (${license})`,
    ...origin(manifest),
    ...(texts.length
      ? texts
      : ["The package ships no license file.", standardTerms(name, license).trim()]),
    ...readmeNotices(files),
    ...new Set(embedded ? embeddedNotices(files) : []),
  ].join("\n\n");
};

// Build tools that write code of their own into the web bundle, Tailwind its reset styles
const generators = [
  "apps/web/node_modules/vite",
  "apps/web/node_modules/tailwindcss",
  "node_modules/@inlang/paraglide-js",
];

const runtimeNotice = (version: string) =>
  `Bun ${version} (MIT, with parts under LGPL-2.0, LGPL-2.1 and other licenses)

The server binary contains the Bun runtime. Its notices, the licenses of the libraries linked into
it and the steps to relink it are listed at
https://github.com/oven-sh/bun/blob/bun-v${version}/LICENSE.md`;

if (import.meta.main) {
  const notices = [
    ...productionPackages(["apps/server", "apps/web"]).map((dir) => packageNotice(dir)),
    ...generators.map((dir) => packageNotice(realpathSync(dir), { embedded: false })),
  ].sort();
  console.log([runtimeNotice(Bun.version), ...notices].join(`\n\n${"=".repeat(80)}\n\n`));
}
