import { type Context, Hono, type MiddlewareHandler } from "hono";
import { z } from "zod";
import type { ApiEnv } from "../api-input.ts";
import { uploadForm } from "../application/api.ts";
import type { Db } from "../db/open.ts";
import { actor, handle, respond } from "../dispatch/routes.ts";
import { logoService } from "./service.ts";
import { checkSvg, maxLogoBytes, type Problem } from "./svg.ts";

const path = "/profil/logo";
const removal = z.object({ version: z.string() });
export const logoAddress = `/api${path}`;

/**
 * Has to wrap the headers of the app, which would otherwise allow the file more. Styles inside the
 * file are checked on upload and give many logos their colours.
 */
export const logoHeaders: MiddlewareHandler = async (c, next) => {
  await next();
  c.header("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; sandbox");
  c.header("X-Content-Type-Options", "nosniff");
};

const refuse = (c: Context<ApiEnv>, { reason, detail }: Problem) =>
  c.json({ error: `logo_${reason}`, ...(detail && { detail }) }, 400);

/** Only a signed-in person reaches these, never a token. */
export const logoApi = (db: Db, now: () => number) => {
  const api = new Hono<ApiEnv>();
  const service = logoService(db, now);
  api.get(path, (c) => {
    const logo = service.read();
    if (!logo) return c.json({ error: "not_found" }, 404);
    return c.body(new Uint8Array(logo.content), 200, {
      "Content-Type": "image/svg+xml",
      "Cache-Control":
        c.req.query("v") === logo.version ? "private, max-age=31536000, immutable" : "no-store",
    });
  });
  api.put(path, async (c) => {
    const file = (await uploadForm(c))?.get("file");
    if (!(file instanceof File)) return c.json({ error: "invalid_input" }, 400);
    if (file.size > maxLogoBytes) return refuse(c, { reason: "too_large" });
    const content = Buffer.from(await file.arrayBuffer());
    const problem = checkSvg(content);
    return problem ? refuse(c, problem) : respond(c, service.store(actor(c), content));
  });
  api.delete(
    path,
    handle(removal, (c, { version }) => service.remove(actor(c), version)),
  );
  return api;
};
