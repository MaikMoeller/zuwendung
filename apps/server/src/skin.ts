import { type Dirent, lstatSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { join } from "node:path";
import type { Context } from "hono";

const stylesheet = "skin.css";
const maxStylesheet = 256 * 1024;
const maxFont = 1024 * 1024;
const maxFonts = 12;

type SkinFile = { type: string; body: Uint8Array<ArrayBuffer> };
export type Skin = ReadonlyMap<string, SkinFile>;

const neutral: Skin = new Map([
  [stylesheet, { type: "text/css; charset=utf-8", body: new Uint8Array() }],
]);

const fail = (reason: string): never => {
  throw new Error(`ZUWENDUNG_SKIN_DIR: ${reason}`);
};

const openFolder = (directory: string): { folder: string; entries: Dirent[] } => {
  try {
    const folder = realpathSync(directory);
    if (statSync(folder).isDirectory())
      return { folder, entries: readdirSync(folder, { withFileTypes: true }) };
  } catch {
    return fail("the folder cannot be read");
  }
  return fail("this is not a folder");
};

/** Only the header; the browser checks the rest before it uses a font. */
const isWoff2 = (data: Buffer) =>
  data.length >= 48 &&
  data.toString("latin1", 0, 4) === "wOF2" &&
  data.readUInt32BE(8) === data.length &&
  data.readUInt16BE(12) > 0;

/** Links are refused, even inside of the folder: only what really is there counts. */
const readInside = (folder: string, name: string, limit: number): Buffer => {
  const path = join(folder, name);
  try {
    const stats = lstatSync(path);
    if (stats.isSymbolicLink()) return fail(`${name} is a link`);
    if (!stats.isFile()) return fail(`${name} is not a file`);
    const data = stats.size > limit ? null : readFileSync(path);
    // The file may have grown since its size was read.
    if (!data || data.length > limit) return fail(`${name} is larger than ${limit / 1024} KiB`);
    return data;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("ZUWENDUNG_SKIN_DIR")) throw error;
    return fail(`${name} is missing or cannot be read`);
  }
};

/**
 * Reads the operator's look once at the start. Everything else in the folder stays unread, and the
 * server later answers from memory only, so no request can reach the file system through it.
 */
export const loadSkin = (directory: string | undefined): Skin => {
  if (!directory) return neutral;
  const { folder, entries } = openFolder(directory);
  const css = readInside(folder, stylesheet, maxStylesheet);
  const names = entries
    .map((entry) => entry.name)
    .filter((name) => name.toLowerCase().endsWith(".woff2"));
  if (names.length > maxFonts) fail(`more than ${maxFonts} fonts`);
  const fonts = names.map((name): [string, SkinFile] => {
    const data = readInside(folder, name, maxFont);
    if (!isWoff2(data)) fail(`${name} is not a WOFF2 font`);
    return [name, { type: "font/woff2", body: new Uint8Array(data) }];
  });
  return new Map([
    [stylesheet, { type: "text/css; charset=utf-8", body: new Uint8Array(css) }],
    ...fonts,
  ]);
};

export const serveSkin = (skin: Skin) => (c: Context) => {
  const file = skin.get(c.req.param("name") ?? "");
  if (!file || !["GET", "HEAD"].includes(c.req.method)) return c.notFound();
  return new Response(c.req.method === "HEAD" ? null : file.body, {
    headers: {
      "content-type": file.type,
      "content-length": String(file.body.byteLength),
      "cache-control": "no-cache",
    },
  });
};
