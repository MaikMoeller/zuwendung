import { lstat, mkdir, open, realpath, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { failure, hash, type Result, success, validHash } from "./result.ts";

async function fileExists(path: string) {
  try {
    await lstat(path);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

async function inCheckout(path: string): Promise<boolean> {
  const parent = dirname(path);
  if (
    (await fileExists(join(path, ".git"))) ||
    path.split(/[\\/]/).some((part) => part.toLowerCase() === ".git")
  ) {
    return true;
  }
  if (
    (await fileExists(join(path, "HEAD"))) &&
    (await fileExists(join(path, "objects"))) &&
    (await fileExists(join(path, "refs")))
  )
    return true;
  return path !== parent && (await inCheckout(parent));
}

async function physicalPath(path: string): Promise<string> {
  if (await fileExists(path)) return realpath(path);
  const parent = dirname(path);
  return join(await physicalPath(parent), path.slice(parent.length));
}

export async function stateDirectory(raw: string | undefined): Promise<Result<string>> {
  if (!raw?.trim())
    return failure("Setze ZUWENDUNG_SUCHE_DIR auf einen Ordner außerhalb eines Git-Checkouts.");
  try {
    const path = resolve(raw);
    const physical = await physicalPath(path);
    if ((await inCheckout(path)) || (await inCheckout(physical))) {
      return failure("ZUWENDUNG_SUCHE_DIR liegt in einem Git-Checkout.");
    }
    await mkdir(physical, { recursive: true, mode: 0o700 });
    return success(physical);
  } catch {
    return failure("ZUWENDUNG_SUCHE_DIR konnte nicht geöffnet werden.");
  }
}

const statePath = (folder: string, id: string) => join(folder, `export-${hash(id)}.sha256`);

export async function recordedHash(folder: string, id: string): Promise<Result<string | null>> {
  try {
    const path = statePath(folder, id);
    if (!(await fileExists(path))) return success(null);
    const stat = await lstat(path);
    if (!stat.isFile()) return failure("Gespeicherter Exportstand ist ungültig.");
    // A damaged state only means the entry is shown again.
    if (stat.size !== 64) return success(null);
    const file = await open(path, "r");
    try {
      const buffer = Buffer.alloc(64);
      const { bytesRead } = await file.read(buffer);
      const value = buffer.toString("utf8");
      return success(bytesRead === buffer.length && validHash(value) ? value : null);
    } finally {
      await file.close();
    }
  } catch {
    return failure("Gespeicherter Exportstand konnte nicht gelesen werden.");
  }
}

export async function recordHash(folder: string, id: string, value: string): Promise<Result<void>> {
  const temp = join(folder, `.export-${crypto.randomUUID()}`);
  try {
    await writeFile(temp, value, { flag: "wx", mode: 0o600 });
    await rename(temp, statePath(folder, id));
    return success(undefined);
  } catch {
    await rm(temp, { force: true }).catch(() => undefined);
    return failure("Exportstand konnte nicht gespeichert werden.");
  }
}

export async function savePage(folder: string, data: string | Buffer): Promise<Result<string>> {
  const path = join(
    folder,
    `seite-${crypto.randomUUID()}${typeof data === "string" ? ".txt" : ".pdf"}`,
  );
  const file = await open(path, "wx", 0o600).catch(() => null);
  if (!file) return failure("Die Seitendatei konnte nicht angelegt werden.");
  try {
    try {
      await file.writeFile(data);
    } finally {
      await file.close();
    }
    return success(path);
  } catch {
    await rm(path, { force: true }).catch(() => undefined);
    return failure("Die Seite konnte nicht gespeichert werden.");
  }
}
