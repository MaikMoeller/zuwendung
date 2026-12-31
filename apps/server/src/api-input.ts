import type { Context } from "hono";
import type { z } from "zod";

export type ApiEnv = { Variables: { actor: string } };

export const data = async <T>(c: Context, schema: z.ZodType<T>) => {
  const result = schema.safeParse(await c.req.json().catch(() => undefined));
  return result.success ? result.data : null;
};
