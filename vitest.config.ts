import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const solid = fileURLToPath(
  new URL("apps/web/node_modules/solid-js/dist/solid.js", import.meta.url),
);

// One run over the whole monorepo; packages keep their tests next to the code.
export default defineConfig({
  // Under Bun solid-js resolves to its server build, where signals do not react.
  resolve: { alias: { "solid-js": solid } },
  test: {
    include: ["{apps,packages,scripts}/**/*.test.ts"],
    exclude: ["**/node_modules/**", "**/dist/**"],
    // The tests run under Bun (`bun --bun vitest`), so database tests use bun:sqlite as the server
    // does; Bun has no IPC channel for vitest's forks, threads work
    pool: "threads",
  },
});
