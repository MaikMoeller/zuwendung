/**
 * Prints the license texts of all production dependencies. The image contains them only as bundled
 * code, so their notices have to travel along as a file (Containerfile).
 */
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";

type Manifest = {
  name: string;
  version: string;
  license?: string;
  author?: string | { name?: string };
  repository?: string | { url?: string };
  dependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
};

const licenseFile = /^(licen[cs]e|copying|notice)/i;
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

const source = ({ author, repository }: Manifest) =>
  [
    typeof author === "string" ? author : author?.name,
    typeof repository === "string" ? repository : repository?.url,
  ].filter(Boolean);

export const packageNotice = (dir: string): string => {
  const manifest = readManifest(dir);
  if (!manifest.license) throw new Error(`${manifest.name} does not name a license`);
  const texts = readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && licenseFile.test(entry.name))
    .map((entry) => readFileSync(join(dir, entry.name), "utf8").trim());
  return [
    `${manifest.name} ${manifest.version} (${manifest.license})`,
    ...source(manifest),
    ...(texts.length
      ? texts
      : [`The package ships no license file: https://spdx.org/licenses/${manifest.license}.html`]),
  ].join("\n\n");
};

const runtimeNotice = (version: string) =>
  `Bun ${version} (MIT, with parts under LGPL-2.0, LGPL-2.1 and other licenses)

The server binary contains the Bun runtime. Its notices, the licenses of the libraries linked into
it and the steps to relink it are listed at
https://github.com/oven-sh/bun/blob/bun-v${version}/LICENSE.md`;

if (import.meta.main) {
  const notices = productionPackages(["apps/server", "apps/web"]).map(packageNotice).sort();
  console.log([runtimeNotice(Bun.version), ...notices].join(`\n\n${"=".repeat(80)}\n\n`));
}
