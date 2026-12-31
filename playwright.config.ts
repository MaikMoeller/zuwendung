import { randomBytes } from "node:crypto";
import { defineConfig, devices } from "@playwright/test";

const block = () =>
  Array.from(randomBytes(4), (byte) => String.fromCharCode(50 + (byte % 8))).join("");
process.env.ZUWENDUNG_E2E_SETUP ??= Array.from({ length: 3 }, block).join("-");

export default defineConfig({
  testDir: "e2e",
  forbidOnly: Boolean(process.env.CI),
  workers: 1,
  timeout: 120_000,
  use: {
    ...devices["Desktop Chrome"],
    baseURL: "http://localhost:5188",
    locale: "de",
    actionTimeout: 10000,
    navigationTimeout: 15000,
    trace: "off",
    ...(process.env.PLAYWRIGHT_CHROMIUM_PATH && {
      launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH },
    }),
  },
  webServer: [
    { command: "bun scripts/e2e-server.ts", url: "http://127.0.0.1:28210/health" },
    {
      command: "bun run generate && bun run --cwd apps/web dev --port 5188 --host localhost",
      env: { ZUWENDUNG_API_PORT: "28210" },
      url: "http://localhost:5188",
    },
  ],
});
