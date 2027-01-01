import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const solid = fileURLToPath(
  new URL("apps/web/node_modules/solid-js/dist/solid.js", import.meta.url),
);

const exclude = ["**/node_modules/**", "**/dist/**"];
// Measures time, so it runs after all other tests instead of next to them.
const timed = ["apps/server/src/application/pdf.test.ts"];

// One run over the whole monorepo; packages keep their tests next to the code.
export default defineConfig({
  // Under Bun solid-js resolves to its server build, where signals do not react.
  resolve: { alias: { "solid-js": solid } },
  test: {
    // The tests run under Bun (`bun --bun vitest`), so database tests use bun:sqlite as the server
    // does; Bun has no IPC channel for vitest's forks, threads work
    pool: "threads",
    projects: [
      {
        extends: true,
        test: {
          name: "tests",
          include: ["{apps,packages,scripts,skills}/**/*.test.ts"],
          exclude: [...exclude, ...timed],
          sequence: { groupOrder: 0 },
        },
      },
      {
        extends: true,
        test: { name: "timed", include: timed, exclude, sequence: { groupOrder: 1 } },
      },
    ],
  },
});
