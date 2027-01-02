import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { apiPort } from "./ports.ts";

// Vite orders its stylesheets itself, so only the built page shows whether an operator's look wins.
const root = join(import.meta.dirname, "..");
const ports = { plain: Number(apiPort) + 1000, skin: Number(apiPort) + 1100 };
const origin = (port: number) => `http://localhost:${port}`;
const skinCss = `:root { --primary: #0f766e; --font-heading: "Testschrift", serif; }
@media (prefers-color-scheme: dark) { :root { --primary: #5eead4; } }`;

let folder = "";
const servers: ChildProcess[] = [];

const start = async (port: number, skinDir: string) => {
  const server = spawn("bun", ["apps/server/src/main.ts"], {
    cwd: root,
    stdio: "ignore",
    env: {
      PATH: process.env.PATH,
      SystemRoot: process.env.SystemRoot,
      ZUWENDUNG_URL: origin(port),
      ZUWENDUNG_PORT: String(port),
      ZUWENDUNG_SECRET_KEY: randomBytes(32).toString("base64"),
      ZUWENDUNG_SETUP_CODE: process.env.ZUWENDUNG_E2E_SETUP,
      ZUWENDUNG_DATA_DIR: join(folder, `data-${port}`),
      ZUWENDUNG_WEB_DIR: join(folder, "web"),
      ZUWENDUNG_SKIN_DIR: skinDir,
    },
  });
  servers.push(server);
  // A busy computer needs longer than the five seconds meant for a page.
  await expect
    .poll(
      () =>
        fetch(`http://127.0.0.1:${port}/health`).then(
          ({ ok }) => ok,
          () => false,
        ),
      { timeout: 30_000 },
    )
    .toBe(true);
};

test.beforeAll(async () => {
  folder = mkdtempSync(join(tmpdir(), "zuwendung-look-"));
  const skin = join(folder, "skin");
  mkdirSync(skin);
  writeFileSync(join(skin, "skin.css"), skinCss);
  execFileSync("bun", ["run", "--cwd", "apps/web", "build", "--outDir", join(folder, "web")], {
    cwd: root,
    stdio: "ignore",
  });
  await Promise.all([start(ports.plain, ""), start(ports.skin, skin)]);
});

test.afterAll(async () => {
  await Promise.all(
    servers.map((server) => {
      const gone = new Promise((resolve) => server.once("exit", resolve));
      server.kill();
      return gone;
    }),
  );
  rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

const look = async (page: Page, port: number, colorScheme: "light" | "dark") => {
  await page.emulateMedia({ colorScheme });
  await page.goto(`${origin(port)}/rechtliches`);
  const brand = page.getByRole("banner").getByRole("link");
  await expect(brand).toBeVisible();
  return brand.evaluate((link) => {
    const [mark, name] = link.querySelectorAll("span");
    if (!mark || !name) throw new Error("Missing mark or name");
    const title = document.querySelector("h1");
    if (!title) throw new Error("Missing title");
    return [
      getComputedStyle(mark).backgroundColor,
      getComputedStyle(name).fontFamily,
      getComputedStyle(title).fontFamily,
    ];
  });
};

test("Das eigene Aussehen gewinnt in der gebauten App, hell und dunkel", async ({ page }) => {
  const geist = expect.stringMatching(/^"Geist Variable"/);
  expect(await look(page, ports.plain, "light")).toEqual(["rgb(24, 24, 27)", geist, geist]);
  expect(await look(page, ports.plain, "dark")).toEqual(["rgb(250, 250, 250)", geist, geist]);
  const own = "Testschrift, serif";
  expect(await look(page, ports.skin, "light")).toEqual(["rgb(15, 118, 110)", own, own]);
  expect(await look(page, ports.skin, "dark")).toEqual(["rgb(94, 234, 212)", own, own]);
});
