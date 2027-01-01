import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const portProbe = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response() });
const { port } = portProbe;
await portProbe.stop(true);

const parent = process.env.ZUWENDUNG_SMOKE_TMP ?? tmpdir();
const directory = mkdtempSync(join(parent, "zuwendung-smoke-"));
const binary = resolve(
  "apps/server/dist",
  process.platform === "win32" ? "zuwendung.exe" : "zuwendung",
);
const origin = `http://127.0.0.1:${port}`;
const block = () =>
  Array.from(randomBytes(4), (byte) => String.fromCharCode(50 + (byte % 8))).join("");
const env = {
  ...process.env,
  ZUWENDUNG_URL: origin,
  ZUWENDUNG_SECRET_KEY: randomBytes(32).toString("base64"),
  ZUWENDUNG_SETUP_CODE: Array.from({ length: 3 }, block).join("-"),
  ZUWENDUNG_PORT: String(port),
  ZUWENDUNG_HOST: "127.0.0.1",
  ZUWENDUNG_TRUSTED_PROXIES: "",
  ZUWENDUNG_WEB_DIR: resolve("apps/web/dist"),
  ZUWENDUNG_DATA_DIR: directory,
};
/** The SPA answers unknown paths with 200 as well, so only the JSON proves the route. */
const isHealthy = async (path: string) => {
  const response = await fetch(`${origin}${path}`, { signal: AbortSignal.timeout(1000) });
  return response.status === 200 && (await response.json()).status === "ok";
};
const child = Bun.spawn([binary], { env, stdout: "inherit", stderr: "inherit" });
try {
  const waitForHealth = async (remaining: number): Promise<void> => {
    if (await isHealthy("/health").catch(() => false)) return;
    if (remaining === 0 || child.exitCode !== null)
      throw new Error("Binary did not respond on /health");
    await Bun.sleep(200);
    await waitForHealth(remaining - 1);
  };
  await waitForHealth(25);
  const check = await Bun.spawn([binary, "health"], { env }).exited;
  if (check !== 0) throw new Error("Binary health command failed");
  for (const path of ["/livez", "/readyz"]) {
    if (!(await isHealthy(path))) throw new Error(`Binary is not healthy on ${path}`);
  }
  const [page, protectedApi] = await Promise.all([
    fetch(`${origin}/rechtliches`),
    fetch(`${origin}/api/members`),
  ]);
  const html = await page.text();
  if (!page.ok || !html.includes("<title>Zuwendung</title>") || protectedApi.status !== 401) {
    throw new Error("Binary did not serve the SPA and protect the API");
  }
  const asset = html.match(/src="(\/assets\/[^"]+)"/)?.[1];
  if (!asset || !(await fetch(`${origin}${asset}`)).ok) throw new Error("Web asset unavailable");
  console.log("Compiled binary: health, SPA, asset and protected API passed");
} finally {
  child.kill();
  await child.exited;
  rmSync(directory, { recursive: true, force: true });
}
