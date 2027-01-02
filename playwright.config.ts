import { randomBytes } from "node:crypto";
import { defineConfig, devices } from "@playwright/test";
import { apiOrigin, apiPort, webOrigin, webPort } from "./e2e/ports.ts";

const block = () =>
  Array.from(randomBytes(4), (byte) => String.fromCharCode(50 + (byte % 8))).join("");
process.env.ZUWENDUNG_E2E_SETUP ??= Array.from({ length: 3 }, block).join("-");

// Vite refuses a second dev server for the same project unless told that it is meant.
const parallel = Boolean(process.env.ZUWENDUNG_E2E_WEB_PORT);

export default defineConfig({
  testDir: "e2e",
  forbidOnly: Boolean(process.env.CI),
  workers: 1,
  timeout: 120_000,
  use: {
    ...devices["Desktop Chrome"],
    baseURL: webOrigin,
    locale: "de",
    actionTimeout: 10000,
    navigationTimeout: 15000,
    trace: "off",
    ...(process.env.PLAYWRIGHT_CHROMIUM_PATH && {
      launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH },
    }),
  },
  webServer: [
    { command: "bun scripts/e2e-server.ts", url: `${apiOrigin}/health` },
    {
      // Runs at the same time share the generated files, so only the default one writes them.
      command: `${parallel ? "" : "bun run generate && "}bun run --cwd apps/web dev --port ${webPort} --host localhost${parallel ? " --bypass-lock" : ""}`,
      env: { ZUWENDUNG_API_PORT: apiPort },
      url: webOrigin,
    },
  ],
});
