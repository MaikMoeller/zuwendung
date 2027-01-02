import solid from "@solidjs/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [tailwindcss(), solid()],
  // The content security policy allows no data: URLs.
  build: { assetsInlineLimit: 0 },
  server: {
    port: 5187,
    strictPort: true,
    proxy: {
      "/api": `http://127.0.0.1:${process.env.ZUWENDUNG_API_PORT ?? "18210"}`,
      "/skin": `http://127.0.0.1:${process.env.ZUWENDUNG_API_PORT ?? "18210"}`,
      "/mcp": `http://127.0.0.1:${process.env.ZUWENDUNG_API_PORT ?? "18210"}`,
    },
  },
});
