import { extname, resolve, sep } from "node:path";
import type { Context } from "hono";

export const serveWeb = (directory: string) => {
  const root = resolve(directory);
  return async (c: Context) => {
    const path = c.req.path;
    if (path === "/api" || path.startsWith("/api/") || !["GET", "HEAD"].includes(c.req.method)) {
      return c.notFound();
    }
    const asset = path.startsWith("/assets/");
    const filename = resolve(root, asset ? `.${path}` : "index.html");
    if (asset && !filename.startsWith(resolve(root, "assets") + sep)) return c.notFound();
    if (!asset && extname(path)) return c.notFound();
    const file = Bun.file(filename);
    if (!(await file.exists())) return c.notFound();
    return new Response(c.req.method === "HEAD" ? null : file, {
      headers: {
        "content-type": file.type,
        "cache-control": asset ? "public, max-age=31536000, immutable" : "no-cache",
      },
    });
  };
};
