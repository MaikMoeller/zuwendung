import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { createApp } from "./app.ts";
import { openDatabase } from "./db/open.ts";
import { readEnv } from "./env.ts";
import { serve } from "./serve.ts";
import { loadSkin } from "./skin.ts";

const url = "http://localhost:8210";
const secret = Buffer.alloc(32, 7).toString("base64");
const css = ":root { --primary: #0f766e; }";

/** The smallest header that describes a complete WOFF2 file */
const woff2 = (length = 64) => {
  const font = Buffer.alloc(length);
  font.write("wOF2", 0, "ascii");
  font.writeUInt32BE(length, 8);
  font.writeUInt16BE(1, 12);
  return font;
};

let root = "";
let folder = "";

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "zuwendung-skin-"));
  folder = join(root, "skin");
  mkdirSync(folder);
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const withApp = async (
  skinDir: string | undefined,
  check: (get: (path: string, init?: RequestInit) => Promise<Response>) => Promise<void>,
) => {
  const { db, sqlite } = openDatabase(":memory:");
  try {
    const app = createApp({ db, url, secret, webDir: "", skin: loadSkin(skinDir) });
    await check(async (path, init) => app.fetch(new Request(`${url}${path}`, init)));
  } finally {
    sqlite.close();
  }
};

it("answers with an empty stylesheet when no skin is set", () =>
  withApp(undefined, async (get) => {
    const response = await get("/skin/skin.css");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/css; charset=utf-8");
    expect(response.headers.get("cache-control")).toBe("no-cache");
    expect(await response.text()).toBe("");
    expect((await get("/skin/other.woff2")).status).toBe(404);
  }));

it("serves the stylesheet and the fonts of the folder without a session", async () => {
  writeFileSync(join(folder, "skin.css"), css);
  writeFileSync(join(folder, "body.woff2"), woff2());
  await withApp(folder, async (get) => {
    const sheet = await get("/skin/skin.css");
    expect(await sheet.text()).toBe(css);
    expect(sheet.headers.get("x-content-type-options")).toBe("nosniff");
    const font = await get("/skin/body.woff2");
    expect(font.status).toBe(200);
    expect(font.headers.get("content-type")).toBe("font/woff2");
    expect(font.headers.get("cache-control")).toBe("no-cache");
    expect(font.headers.get("x-content-type-options")).toBe("nosniff");
    expect(Buffer.from(await font.arrayBuffer())).toEqual(woff2());
    const head = await get("/skin/skin.css", { method: "HEAD" });
    expect(head.status).toBe(200);
    expect(await head.text()).toBe("");
    expect(head.headers.get("content-length")).toBe(String(css.length));
    expect((await get("/skin/skin.css", { method: "POST" })).status).toBe(404);
  });
});

it("finds fonts whatever the case of their ending", async () => {
  writeFileSync(join(folder, "skin.css"), css);
  writeFileSync(join(folder, "Body.WOFF2"), woff2());
  await withApp(folder, async (get) => {
    expect((await get("/skin/Body.WOFF2")).status).toBe(200);
  });
});

it("serves neither other file types nor paths outside the folder", async () => {
  writeFileSync(join(folder, "skin.css"), css);
  writeFileSync(join(folder, "script.js"), "alert(1)");
  writeFileSync(join(folder, "page.html"), "<p>no</p>");
  writeFileSync(join(folder, ".env"), "EXAMPLE=1");
  writeFileSync(join(root, "outside.css"), "outside");
  mkdirSync(join(folder, "nested"));
  writeFileSync(join(folder, "nested", "deep.woff2"), woff2());
  await withApp(folder, async (get) => {
    for (const path of [
      "/skin/script.js",
      "/skin/page.html",
      "/skin/.env",
      "/skin/nested/deep.woff2",
      "/skin/nested%2Fdeep.woff2",
      "/skin/..%2Foutside.css",
      "/skin/%2e%2e%2foutside.css",
      "/skin/..%5Coutside.css",
      "/skin/__proto__",
      "/skin/%00",
      "/skin/%E0%A4%A",
      "/skin/",
      "/skin",
    ])
      expect((await get(path)).status, path).toBe(404);
  });
});

it("reads the files once at the start", async () => {
  writeFileSync(join(folder, "skin.css"), css);
  await withApp(folder, async (get) => {
    writeFileSync(join(folder, "skin.css"), "changed");
    writeFileSync(join(folder, "late.woff2"), woff2());
    expect(await (await get("/skin/skin.css")).text()).toBe(css);
    expect((await get("/skin/late.woff2")).status).toBe(404);
  });
});

it("refuses a folder that is missing, a file or has no stylesheet", () => {
  expect(() => loadSkin(join(root, "missing"))).toThrow("ZUWENDUNG_SKIN_DIR");
  const file = join(root, "file");
  writeFileSync(file, "");
  expect(() => loadSkin(file)).toThrow("ZUWENDUNG_SKIN_DIR");
  expect(() => loadSkin(folder)).toThrow("skin.css");
  mkdirSync(join(folder, "skin.css"));
  expect(() => loadSkin(folder)).toThrow("skin.css");
});

it.each(["outside", "skin/nested"])("refuses a link to %s", (place) => {
  const target = join(root, place);
  mkdirSync(target);
  writeFileSync(join(folder, "skin.css"), css);
  // A junction needs no extra rights on Windows; elsewhere it is an ordinary symbolic link.
  symlinkSync(target, join(folder, "font.woff2"), "junction");
  expect(() => loadSkin(folder)).toThrow("font.woff2 is a link");
});

it("limits size and number of files and checks fonts", () => {
  writeFileSync(join(folder, "skin.css"), Buffer.alloc(256 * 1024 + 1, 32));
  expect(() => loadSkin(folder)).toThrow("skin.css");
  writeFileSync(join(folder, "skin.css"), css);
  writeFileSync(join(folder, "big.woff2"), woff2(1024 * 1024 + 1));
  expect(() => loadSkin(folder)).toThrow("big.woff2");
  rmSync(join(folder, "big.woff2"));
  writeFileSync(join(folder, "fake.woff2"), "<script>alert(1)</script>".repeat(4));
  expect(() => loadSkin(folder)).toThrow("fake.woff2");
  rmSync(join(folder, "fake.woff2"));
  for (const index of Array.from({ length: 13 }, (_, index) => index))
    writeFileSync(join(folder, `font-${index}.woff2`), woff2());
  expect(() => loadSkin(folder)).toThrow("12");
});

it("does not start with a broken skin and leaves no database behind", () => {
  const dataDir = join(root, "data");
  const settings = {
    ZUWENDUNG_URL: url,
    ZUWENDUNG_SECRET_KEY: secret,
    ZUWENDUNG_DATA_DIR: dataDir,
  };
  expect(readEnv({ ...settings, ZUWENDUNG_SKIN_DIR: "" }).skinDir).toBeUndefined();
  const env = readEnv({ ...settings, ZUWENDUNG_SKIN_DIR: folder });
  expect(() => serve({ ...env, port: 0 })).toThrow("skin.css");
  expect(() => rmSync(dataDir, { recursive: true })).toThrow("ENOENT");
});
