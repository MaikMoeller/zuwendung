import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "sqlite",
  schema: [
    "./src/db/schema.ts",
    "./src/db/auth-schema.ts",
    "./src/db/application-schema.ts",
    "./src/db/deadline-schema.ts",
    "./src/db/payment-schema.ts",
    "./src/db/report-schema.ts",
    "./src/db/catalog-schema.ts",
    "./src/db/fit-schema.ts",
    "./src/db/search-schema.ts",
  ],
  out: "./drizzle",
});
