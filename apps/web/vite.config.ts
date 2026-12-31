import solid from "@solidjs/vite-plugin";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [solid()],
  server: {
    port: 5187,
    strictPort: true,
    proxy: {
      "/api": `http://127.0.0.1:${process.env.ZUWENDUNG_API_PORT ?? "18210"}`,
      "/mcp": `http://127.0.0.1:${process.env.ZUWENDUNG_API_PORT ?? "18210"}`,
    },
  },
});
